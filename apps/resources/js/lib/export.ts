import { API_BASE, ApiError, api } from "./api";

/** Nilai yang boleh masuk ke sel Excel. */
export type ExcelValue = string | number | boolean | Date | null | undefined;

export type ExcelColumn = {
  /** Kunci pada objek baris. */
  key: string;
  /** Judul kolom yang tampil di berkas Excel. */
  header: string;
  width?: number;
  /** Format angka Excel, mis. `#,##0` atau `"Rp"#,##0`. */
  numFmt?: string;
  align?: "left" | "center" | "right";
  /** Tampilkan isi sel sebagai tautan yang bisa diklik (nilai = URL). */
  link?: boolean;
};

export type ExcelSheet = {
  name?: string;
  title?: string;
  subtitle?: string;
  columns?: ExcelColumn[];
  rows: Record<string, ExcelValue>[];
};

export type ExcelExportOptions = Omit<ExcelSheet, "rows">;

const BRAND = {
  ink: "FF102A54",
  petrol: "FF071F4D",
  blue: "FF0B63D6",
  soft: "FF405879",
  line: "FFD8E5F5",
  zebra: "FFF4F8FE",
  white: "FFFFFFFF",
};

const CURRENCY = /rupiah|nominal|tarif|total|biaya|insentif|transport|honor|gaji|dana/i;
const PERCENT = /%|persen|kehadiran/i;

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function stamp() {
  return new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function isSheetList(input: unknown): input is ExcelSheet[] {
  return (
    Array.isArray(input) &&
    input.length > 0 &&
    input.every((item) => item && typeof item === "object" && Array.isArray((item as ExcelSheet).rows))
  );
}

/** Susun kolom otomatis dari kunci baris pertama (urutan dipertahankan). */
function deriveColumns(rows: Record<string, ExcelValue>[]): ExcelColumn[] {
  const keys: string[] = [];
  for (const row of rows.slice(0, 50)) {
    for (const key of Object.keys(row)) {
      if (!keys.includes(key)) keys.push(key);
    }
  }
  return keys.map((key) => ({ key, header: key }));
}

/** Perkiraan lebar kolom dari judul + cuplikan isi. */
function measureWidth(header: string, values: ExcelValue[]) {
  const longest = (text: string) =>
    text.split(/\r?\n/).reduce((max, line) => Math.max(max, line.length), 0);
  let width = longest(header);
  for (const value of values.slice(0, 250)) {
    if (value == null) continue;
    const text = value instanceof Date ? "31/12/2026" : String(value);
    width = Math.max(width, longest(text));
  }
  return Math.min(Math.max(width + 2.5, 10), 48);
}

function buildWorksheet(wb: import("exceljs").Workbook, sheet: ExcelSheet, index: number) {
  const rows = (sheet.rows || []).filter((row) => row && typeof row === "object");
  const columns = sheet.columns?.length ? sheet.columns : deriveColumns(rows);
  const ws = wb.addWorksheet(sheet.name || `Sheet${index + 1}`, {
    properties: { defaultRowHeight: 18 },
  });
  const lastColumn = Math.max(columns.length, 1);

  let cursor = 1;

  if (sheet.title) {
    ws.mergeCells(cursor, 1, cursor, lastColumn);
    const cell = ws.getCell(cursor, 1);
    cell.value = sheet.title;
    cell.font = { name: "Calibri", size: 15, bold: true, color: { argb: BRAND.ink } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    ws.getRow(cursor).height = 26;
    cursor += 1;
  }

  if (sheet.subtitle !== "") {
    ws.mergeCells(cursor, 1, cursor, lastColumn);
    const cell = ws.getCell(cursor, 1);
    cell.value = sheet.subtitle || `Diunduh ${stamp()} · SIOLIK LabOps`;
    cell.font = { name: "Calibri", size: 9, color: { argb: BRAND.soft } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = { bottom: { style: "thin", color: { argb: BRAND.blue } } };
    ws.getRow(cursor).height = 20;
    cursor += 1;
  }

  // Baris kosong sebagai pemisah sebelum tabel.
  if (sheet.title || sheet.subtitle !== "") {
    ws.getRow(cursor).height = 8;
    cursor += 1;
  }

  const headerRow = cursor;
  const header = ws.getRow(headerRow);
  header.height = 30;
  columns.forEach((column, i) => {
    const cell = header.getCell(i + 1);
    cell.value = column.header;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: BRAND.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND.petrol } };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: BRAND.petrol } },
      bottom: { style: "thin", color: { argb: BRAND.petrol } },
      left: { style: "thin", color: { argb: BRAND.white } },
      right: { style: "thin", color: { argb: BRAND.white } },
    };
  });

  columns.forEach((column, columnIndex) => {
    const values = rows.map((row) => row[column.key]);
    const numeric = values.filter((v): v is number => typeof v === "number");
    const hasDecimal = numeric.some((v) => !Number.isInteger(v));
    const currency = CURRENCY.test(column.header) || CURRENCY.test(column.key);
    const percent = PERCENT.test(column.header) || PERCENT.test(column.key);

    let numFmt = column.numFmt;
    if (!numFmt && numeric.length > 0) {
      if (percent) numFmt = '0"%"';
      else if (currency) numFmt = '"Rp"#,##0';
      else numFmt = hasDecimal ? "#,##0.##" : "#,##0";
    }

    const align: ExcelColumn["align"] =
      column.align || (numeric.length > 0 || currency || percent ? "right" : "left");

    ws.getColumn(columnIndex + 1).width = column.width || measureWidth(column.header, values);

    rows.forEach((row, rowIndex) => {
      const cell = ws.getRow(headerRow + rowIndex + 1).getCell(columnIndex + 1);
      const value = row[column.key];
      const isLink = !!column.link && typeof value === "string" && value.trim() !== "";
      cell.value =
        value === undefined || value === null
          ? null
          : isLink
            ? { text: value as string, hyperlink: value as string, tooltip: value as string }
            : value instanceof Date
              ? value
              : typeof value === "boolean"
                ? value
                  ? "Ya"
                  : "Tidak"
                : value;
      if (!isLink && value !== undefined && value !== null && typeof value !== "boolean") {
        cell.numFmt = value instanceof Date ? "dd/mm/yyyy" : numFmt;
      }
      cell.font = isLink
        ? { name: "Calibri", size: 10, color: { argb: BRAND.blue }, underline: true }
        : { name: "Calibri", size: 10, color: { argb: BRAND.ink } };
      cell.alignment = {
        vertical: "middle",
        horizontal: isLink ? "left" : align,
        wrapText: !isLink && align === "left",
      };
      cell.border = {
        top: { style: "thin", color: { argb: BRAND.line } },
        bottom: { style: "thin", color: { argb: BRAND.line } },
        left: { style: "thin", color: { argb: BRAND.line } },
        right: { style: "thin", color: { argb: BRAND.line } },
      };
      if (rowIndex % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND.zebra } };
      }
    });
  });

  ws.views = [{ state: "frozen", xSplit: 0, ySplit: headerRow }];

  if (rows.length > 0) {
    ws.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow, column: lastColumn },
    };
  }

  ws.pageSetup = {
    paperSize: 9,
    orientation: columns.length > 6 ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${headerRow}:${headerRow}`,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
  };
  ws.headerFooter = {
    oddFooter: "&L&9SIOLIK LabOps&R&9Halaman &P dari &N",
  };

  return ws;
}

/**
 * Unduh data sebagai berkas Excel (.xlsx) yang sudah ditata: judul, baris
 * pembeku, filter otomatis, garis tabel, dan baris belang.
 *
 * Contoh:
 *   await downloadExcel("dosen-lab.xlsx", rows, { title: "Daftar Dosen" });
 *   await downloadExcel("rekap.xlsx", [
 *     { name: "Ringkasan", title: "Ringkasan", rows: [...] },
 *     { name: "Detail", rows: [...] },
 *   ]);
 */
export async function downloadExcel(
  filename: string,
  rowsOrSheets: Record<string, ExcelValue>[] | ExcelSheet[],
  options: ExcelExportOptions = {},
): Promise<void> {
  const sheets: ExcelSheet[] = isSheetList(rowsOrSheets)
    ? rowsOrSheets
    : [{ ...options, rows: rowsOrSheets as Record<string, ExcelValue>[] }];

  const hasData = sheets.some((sheet) => sheet.rows && sheet.rows.length > 0);
  if (!hasData) return;

  const safeName = /\.xlsx$/i.test(filename) ? filename : `${filename.replace(/\.csv$/i, "")}.xlsx`;

  const ExcelJSModule = await import("exceljs");
  const wb = new ExcelJSModule.Workbook();
  wb.creator = "SIOLIK LabOps";
  wb.created = new Date();

  sheets.forEach((sheet, index) => buildWorksheet(wb, sheet, index));

  const buffer = await wb.xlsx.writeBuffer();
  saveBlob(
    safeName,
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
}

function filenameFromDisposition(header: string | null, fallback: string) {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* gunakan fallback */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : fallback;
}

/**
 * Mengunduh berkas biner dari API (mis. Excel) dengan cookie sesi yang sama.
 * Bila token sudah kedaluwarsa, panggil ulang `/auth/me` agar mekanisme refresh
 * pada `api()` berjalan, lalu coba sekali lagi.
 */
export async function downloadApiFile(path: string, fallbackName: string) {
  const url = `${API_BASE}${path}`;
  let res = await fetch(url, { credentials: "include" });
  if (res.status === 401) {
    await api("/auth/me");
    res = await fetch(url, { credentials: "include" });
  }
  if (!res.ok) {
    let message = "Berkas gagal diunduh.";
    try {
      const data = await res.json();
      message = data?.message || message;
    } catch {
      /* respons bukan JSON */
    }
    throw new ApiError(message, res.status);
  }
  const blob = await res.blob();
  const filename = filenameFromDisposition(res.headers.get("Content-Disposition"), fallbackName);
  saveBlob(filename, blob);
  return filename;
}
