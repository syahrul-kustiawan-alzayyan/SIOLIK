import * as ExcelJS from "exceljs";

/**
 * Penyusun berkas Excel rekap insentif. Dipisahkan dari service agar aturan
 * perhitungan tetap di `InsentifService` dan tata letak berkas mudah diuji.
 */

type Peran = "INSTRUKTUR" | "ASISTEN_DOSEN";

type ProdiRef = { id: string; kode: string; nama: string };

type RekapRow = {
  key: string;
  prodiId: string;
  prodi: ProdiRef | null;
  user: { id: string; nama: string; email: string };
  peran: Peran;
  peranLabel: string;
  mataKuliah: { id: string; kode: string; nama: string };
  pertemuanCount: number;
  tarif: number | null;
  tarifSumber: string | null;
  belumDiatur: boolean;
  tarifTransportasi: number;
  total: number;
  pertemuan: Array<{
    id: string;
    tanggal: string;
    pertemuanKe: number | null;
    kelas: string;
    labKode: string;
    jamMulai: string;
    jamSelesai: string;
    materi: string | null;
  }>;
};

export type InsentifWorkbookData = {
  prodis: ProdiRef[];
  prodiId: string | null;
  periode: { id: string; kode: string; nama: string };
  mataKuliah: Array<{ id: string; kode: string; nama: string; prodiId?: string }>;
  summary: {
    totalPertemuan: number;
    totalNominal: number;
    totalTransportasi: number;
    pengajarCount: number;
    mataKuliahCount: number;
    belumDiaturCount: number;
  };
  rows: RekapRow[];
};

export type InsentifRateRow = {
  prodi: ProdiRef | null;
  mataKuliah: { id: string; kode: string; nama: string } | null;
  peranLabel: string;
  nominalPerPertemuan: number;
  nominalTransportasi: number;
  updatedAt: string | Date;
};

export type InsentifWorkbookOptions = {
  rates: InsentifRateRow[];
  filters: {
    prodiId?: string;
    mataKuliahId?: string;
    bulan?: string;
    pertemuanDari?: number;
    pertemuanSampai?: number;
    search?: string;
  };
  kaprodiByProdi: Map<string, string | null>;
  printedAt?: Date;
};

const FONT = "Arial";
const NAVY = "FF1F3864";
const NAVY_SOFT = "FF2F5597";
const LIGHT_BLUE = "FFD9E2F3";
const PALE_BLUE = "FFEDF2FA";
const PALE_AMBER = "FFFFF2CC";
const LINE = "FFB4C6E7";
const MUTED = "FF595959";

const RP_FORMAT = '"Rp"#,##0;[Red]-"Rp"#,##0;"-"';
const INT_FORMAT = '#,##0;[Red]-#,##0;"-"';
const DATE_FORMAT = "dd/mm/yyyy";

const thin = { style: "thin" as const, color: { argb: LINE } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

const REKAP_COLUMNS = [
  { width: 6 },
  { width: 14 },
  { width: 34 },
  { width: 27 },
  { width: 15 },
  { width: 10 },
  { width: 15 },
  { width: 16 },
  { width: 9 },
  { width: 14 },
  { width: 16 },
  { width: 17 },
];

function rupiah(value: number | null | undefined) {
  return value ?? 0;
}

function bulanLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function tanggalPendek(value: string) {
  const d = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function excelDate(value: string) {
  const d = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? value : d;
}

function sanitizeFilename(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 120);
}

function fillCell(cell: ExcelJS.Cell, argb: string) {
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function styleTitle(ws: ExcelJS.Worksheet, row: number, text: string, size = 15) {
  const cell = ws.getCell(row, 1);
  cell.value = text;
  cell.font = { name: FONT, size, bold: true, color: { argb: NAVY } };
  cell.alignment = { horizontal: "center", vertical: "middle" };
}

function styleMergedCell(
  ws: ExcelJS.Worksheet,
  row: number,
  fromColumn: number,
  toColumn: number,
  text: string,
  opts: {
    fill?: string;
    color?: string;
    bold?: boolean;
    italic?: boolean;
    size?: number;
    align?: ExcelJS.Alignment["horizontal"];
    borderAll?: boolean;
  } = {},
) {
  ws.mergeCells(row, fromColumn, row, toColumn);
  const cell = ws.getCell(row, fromColumn);
  cell.value = text;
  cell.font = {
    name: FONT,
    size: opts.size ?? 10,
    bold: opts.bold ?? false,
    italic: opts.italic ?? false,
    color: { argb: opts.color ?? "FF000000" },
  };
  cell.alignment = { horizontal: opts.align ?? "left", vertical: "middle", wrapText: true };
  if (opts.fill) fillCell(cell, opts.fill);
  if (opts.borderAll) {
    for (let col = fromColumn; col <= toColumn; col += 1) {
      ws.getCell(row, col).border = border;
    }
  }
}

function headerCell(ws: ExcelJS.Worksheet, row: number, column: number, text: string) {
  const cell = ws.getCell(row, column);
  cell.value = text;
  cell.font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  fillCell(cell, NAVY);
  cell.border = border;
}

function bodyCell(
  ws: ExcelJS.Worksheet,
  row: number,
  column: number,
  value: ExcelJS.CellValue,
  opts: {
    align?: ExcelJS.Alignment["horizontal"];
    format?: string;
    bold?: boolean;
    fill?: string;
    wrap?: boolean;
  } = {},
) {
  const cell = ws.getCell(row, column);
  cell.value = value;
  cell.font = { name: FONT, size: 10, bold: opts.bold ?? false };
  cell.alignment = {
    horizontal: opts.align ?? "left",
    vertical: "middle",
    wrapText: opts.wrap ?? false,
  };
  if (opts.format) cell.numFmt = opts.format;
  if (opts.fill) fillCell(cell, opts.fill);
  cell.border = border;
  return cell;
}

function formulaCell(
  ws: ExcelJS.Worksheet,
  row: number,
  column: number,
  formula: string,
  result: number,
  opts: { format?: string; bold?: boolean; fill?: string } = {},
) {
  const cell = bodyCell(ws, row, column, { formula, result } as ExcelJS.CellValue, {
    align: "right",
    format: opts.format ?? RP_FORMAT,
    bold: opts.bold,
    fill: opts.fill,
  });
  return cell;
}

function styleSheetBase(ws: ExcelJS.Worksheet, columnCount: number) {
  ws.properties.defaultRowHeight = 18;
  ws.views = [{ showGridLines: false }];
  ws.columns = Array.from({ length: columnCount }, (_, i) => ({
    width: REKAP_COLUMNS[i]?.width ?? 14,
  }));
}

function setupPrint(ws: ExcelJS.Worksheet, repeatedHeader: string) {
  ws.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.55,
      bottom: 0.55,
      header: 0.25,
      footer: 0.25,
    },
    printTitlesRow: repeatedHeader,
  };
  ws.headerFooter = {
    oddFooter: "&L&8SIOLIK&R&8Halaman &P dari &N",
  };
}

/** Transport per instruktur per hari, dipakai sekali saja agar tidak dobel. */
function transportSummary(rows: RekapRow[]) {
  const map = new Map<string, { hari: number; tarif: number; tanggal: Set<string> }>();
  for (const row of rows) {
    if (row.peran !== "INSTRUKTUR" || row.tarifTransportasi <= 0) continue;
    const key = row.user.id;
    let entry = map.get(key);
    if (!entry) {
      entry = { hari: 0, tarif: 0, tanggal: new Set<string>() };
      map.set(key, entry);
    }
    if (row.tarifTransportasi > entry.tarif) entry.tarif = row.tarifTransportasi;
    for (const pertemuan of row.pertemuan) {
      if (pertemuan.tanggal) entry.tanggal.add(pertemuan.tanggal);
    }
  }
  return new Map(
    Array.from(map.entries()).map(([key, value]) => [
      key,
      {
        hari: value.tanggal.size,
        tarif: value.tarif,
        total: value.tanggal.size * value.tarif,
      },
    ]),
  );
}

function groupRows(rows: RekapRow[]) {
  const groups = new Map<
    string,
    { prodi: ProdiRef | null; mataKuliah: RekapRow["mataKuliah"]; rows: RekapRow[] }
  >();
  for (const row of rows) {
    const key = `${row.prodiId}|${row.mataKuliah.id}`;
    let group = groups.get(key);
    if (!group) {
      group = { prodi: row.prodi, mataKuliah: row.mataKuliah, rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  return Array.from(groups.values());
}

function buildRekapSheet(
  wb: ExcelJS.Workbook,
  data: InsentifWorkbookData,
  options: InsentifWorkbookOptions,
) {
  const ws = wb.addWorksheet("Rekap Insentif", {
    properties: { tabColor: { argb: NAVY } },
  });
  styleSheetBase(ws, 12);

  const prodiNames = Array.from(new Set(data.rows.map((row) => row.prodi?.nama).filter(Boolean)));
  const judulProdi =
    prodiNames.length > 0
      ? prodiNames.join(" · ")
      : data.prodis.map((prodi) => prodi.nama).join(" · ");
  const filterParts: string[] = [];
  if (options.filters.prodiId) {
    const prodi = data.prodis.find((item) => item.id === options.filters.prodiId);
    if (prodi) filterParts.push(`Prodi ${prodi.nama}`);
  }
  if (options.filters.bulan) filterParts.push(`Bulan ${bulanLabel(options.filters.bulan)}`);
  if (options.filters.mataKuliahId) {
    const course = data.mataKuliah.find((item) => item.id === options.filters.mataKuliahId);
    if (course) filterParts.push(`MK ${course.kode} · ${course.nama}`);
  }
  if (options.filters.search) filterParts.push(`Pencarian "${options.filters.search}"`);
  const dari = options.filters.pertemuanDari;
  const sampai = options.filters.pertemuanSampai;
  if (dari != null && sampai != null) {
    filterParts.push(`Pertemuan ${dari}–${sampai}`);
  } else if (dari != null) {
    filterParts.push(`Pertemuan ${dari} ke atas`);
  } else if (sampai != null) {
    filterParts.push(`Pertemuan hingga ${sampai}`);
  }
  const printedAt = options.printedAt ?? new Date();

  styleTitle(ws, 1, "REKAPITULASI INSENTIF PRAKTIKUM", 16);
  ws.mergeCells(1, 1, 1, 12);
  ws.getRow(1).height = 28;

  styleMergedCell(
    ws,
    2,
    1,
    12,
    `PRODI ${judulProdi || "-"}  ·  SEMESTER ${data.periode.nama.toUpperCase()}`,
    { bold: true, size: 11, align: "center", color: NAVY },
  );
  ws.getRow(2).height = 22;

  styleMergedCell(
    ws,
    3,
    1,
    12,
    `${filterParts.length > 0 ? `Filter: ${filterParts.join(" · ")} · ` : ""}Dicetak ${tanggalPendek(
      printedAt.toISOString().slice(0, 10),
    )}`,
    { italic: true, size: 9, align: "center", color: MUTED },
  );
  ws.getRow(3).height = 18;
  ws.getRow(4).height = 6;

  // Header dua tingkat, mengikuti bentuk rekap praktikum.
  const headerRanges: Array<[number, number, number, number]> = [
    [5, 1, 6, 1],
    [5, 2, 6, 2],
    [5, 3, 6, 3],
    [5, 4, 6, 4],
    [5, 5, 6, 5],
    [5, 6, 6, 6],
    [5, 7, 6, 7],
    [5, 8, 6, 8],
    [5, 9, 5, 11],
    [5, 12, 6, 12],
  ];
  for (let row = 5; row <= 6; row += 1) {
    for (let column = 1; column <= 12; column += 1) {
      const cell = ws.getCell(row, column);
      cell.font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      fillCell(cell, NAVY);
      cell.border = border;
    }
  }
  for (const [column, text] of [
    [1, "NO."],
    [2, "KODE MK"],
    [3, "MATA KULIAH"],
    [4, "NAMA"],
    [5, "JABATAN"],
    [6, "JML SESI"],
    [7, "TARIF / SESI"],
    [8, "INSENTIF"],
    [9, "TRANSPORT"],
    [12, "TOTAL"],
  ] as const) {
    ws.getCell(5, column).value = text;
  }
  ws.getCell(6, 9).value = "HARI";
  ws.getCell(6, 10).value = "TARIF / HARI";
  ws.getCell(6, 11).value = "JUMLAH";
  for (const [top, left, bottom, right] of headerRanges) {
    ws.mergeCells(top, left, bottom, right);
  }
  ws.getRow(5).height = 22;
  ws.getRow(6).height = 20;

  const transport = transportSummary(data.rows);
  const transportAssigned = new Set<string>();
  const groups = groupRows(data.rows);
  const distinctProdi = new Set(data.rows.map((row) => row.prodiId));
  const showProdiHeader = distinctProdi.size > 1;
  let lastProdiId: string | null = null;
  let nomor = 0;
  let rowNumber = 7;
  const subtotalRows: number[] = [];
  let totalSesi = 0;
  let totalInsentif = 0;
  let totalTransport = 0;

  for (const group of groups) {
    if (showProdiHeader && group.prodi?.id !== lastProdiId) {
      lastProdiId = group.prodi?.id ?? null;
      styleMergedCell(ws, rowNumber, 1, 12, `PROGRAM STUDI ${group.prodi?.nama || "-"}`, {
        fill: LIGHT_BLUE,
        bold: true,
        size: 10,
        color: NAVY,
        borderAll: true,
      });
      ws.getRow(rowNumber).height = 20;
      rowNumber += 1;
    }

    styleMergedCell(
      ws,
      rowNumber,
      1,
      12,
      `${group.mataKuliah.kode}  ·  ${group.mataKuliah.nama}`,
      { fill: PALE_BLUE, bold: true, size: 10, color: NAVY, borderAll: true },
    );
    ws.getRow(rowNumber).height = 20;
    rowNumber += 1;

    const firstDataRow = rowNumber;
    let groupSesi = 0;
    let groupInsentif = 0;
    let groupTransport = 0;

    for (const row of group.rows) {
      nomor += 1;
      groupSesi += row.pertemuanCount;

      const tarif = row.tarif;
      const insentif = (tarif ?? 0) * row.pertemuanCount;
      groupInsentif += insentif;

      let hari = 0;
      let tarifTransport = 0;
      let jumlahTransport = 0;
      const personKey = row.user.id;
      const personTransport = transport.get(personKey);
      if (
        row.peran === "INSTRUKTUR" &&
        personTransport &&
        personTransport.hari > 0 &&
        !transportAssigned.has(personKey)
      ) {
        transportAssigned.add(personKey);
        hari = personTransport.hari;
        tarifTransport = personTransport.tarif;
        jumlahTransport = personTransport.total;
        groupTransport += jumlahTransport;
      }

      bodyCell(ws, rowNumber, 1, nomor, { align: "center" });
      bodyCell(ws, rowNumber, 2, row.mataKuliah.kode, { align: "center" });
      bodyCell(ws, rowNumber, 3, row.mataKuliah.nama, { wrap: true });
      bodyCell(ws, rowNumber, 4, row.user.nama, { bold: true });
      bodyCell(ws, rowNumber, 5, row.peranLabel);
      bodyCell(ws, rowNumber, 6, row.pertemuanCount, { align: "center", format: INT_FORMAT });

      const tarifCell = bodyCell(ws, rowNumber, 7, tarif ?? 0, {
        align: "right",
        format: RP_FORMAT,
      });
      if (tarif === null) {
        fillCell(tarifCell, PALE_AMBER);
        tarifCell.note = "Tarif belum diatur. Baris ini dihitung Rp0.";
      }

      formulaCell(ws, rowNumber, 8, `F${rowNumber}*G${rowNumber}`, insentif);
      bodyCell(ws, rowNumber, 9, hari, { align: "center", format: INT_FORMAT });
      bodyCell(ws, rowNumber, 10, tarifTransport, { align: "right", format: RP_FORMAT });
      formulaCell(ws, rowNumber, 11, `I${rowNumber}*J${rowNumber}`, jumlahTransport);
      formulaCell(ws, rowNumber, 12, `H${rowNumber}+K${rowNumber}`, insentif + jumlahTransport, {
        bold: true,
      });

      if (tarif === null) {
        for (let col = 1; col <= 12; col += 1) {
          if (col !== 7) fillCell(ws.getCell(rowNumber, col), PALE_AMBER);
        }
      }
      ws.getRow(rowNumber).height = 20;
      rowNumber += 1;
    }

    totalSesi += groupSesi;
    totalInsentif += groupInsentif;
    totalTransport += groupTransport;

    styleMergedCell(ws, rowNumber, 1, 5, `Subtotal ${group.mataKuliah.kode}`, {
      fill: PALE_BLUE,
      bold: true,
      align: "right",
      borderAll: true,
    });
    bodyCell(ws, rowNumber, 6, groupSesi, {
      align: "center",
      format: INT_FORMAT,
      bold: true,
      fill: PALE_BLUE,
    });
    bodyCell(ws, rowNumber, 7, "", { fill: PALE_BLUE });
    formulaCell(ws, rowNumber, 8, `SUM(H${firstDataRow}:H${rowNumber - 1})`, groupInsentif, {
      bold: true,
      fill: PALE_BLUE,
    });
    bodyCell(ws, rowNumber, 9, "", { fill: PALE_BLUE });
    bodyCell(ws, rowNumber, 10, "", { fill: PALE_BLUE });
    formulaCell(ws, rowNumber, 11, `SUM(K${firstDataRow}:K${rowNumber - 1})`, groupTransport, {
      bold: true,
      fill: PALE_BLUE,
    });
    formulaCell(
      ws,
      rowNumber,
      12,
      `SUM(L${firstDataRow}:L${rowNumber - 1})`,
      groupInsentif + groupTransport,
      { bold: true, fill: PALE_BLUE },
    );
    subtotalRows.push(rowNumber);
    ws.getRow(rowNumber).height = 20;
    rowNumber += 1;
  }

  if (!groups.length) {
    styleMergedCell(ws, rowNumber, 1, 12, "Tidak ada pertemuan tervalidasi pada filter ini.", {
      italic: true,
      align: "center",
      borderAll: true,
    });
    rowNumber += 1;
  }

  const sumSubtotal = (column: string) =>
    subtotalRows.length > 0
      ? subtotalRows.map((row) => `${column}${row}`).join("+")
      : "0";

  styleMergedCell(ws, rowNumber, 1, 5, "TOTAL KESELURUHAN", {
    fill: NAVY,
    color: "FFFFFFFF",
    bold: true,
    align: "right",
    borderAll: true,
  });
  bodyCell(ws, rowNumber, 6, totalSesi, {
    align: "center",
    format: INT_FORMAT,
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 6).font = {
    name: FONT,
    size: 10,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  bodyCell(ws, rowNumber, 7, "", { fill: NAVY });
  formulaCell(ws, rowNumber, 8, sumSubtotal("H"), totalInsentif, {
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 8).font = {
    name: FONT,
    size: 10,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  bodyCell(ws, rowNumber, 9, "", { fill: NAVY });
  bodyCell(ws, rowNumber, 10, "", { fill: NAVY });
  formulaCell(ws, rowNumber, 11, sumSubtotal("K"), totalTransport, {
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 11).font = {
    name: FONT,
    size: 10,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  formulaCell(ws, rowNumber, 12, sumSubtotal("L"), totalInsentif + totalTransport, {
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 12).font = {
    name: FONT,
    size: 10,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  ws.getRow(rowNumber).height = 24;
  rowNumber += 2;

  const catatan = [
    "* Hanya pertemuan berstatus HADIR yang divalidasi KM dan disetujui kaprodi yang dihitung.",
    "* Transport instruktur dihitung sekali per hari mengajar; asisten dosen tidak menerima transport.",
  ];
  if (new Set(data.rows.filter((row) => row.peran === "INSTRUKTUR").map((row) => row.user.id)).size <
    data.rows.filter((row) => row.peran === "INSTRUKTUR" && row.tarifTransportasi > 0).length) {
    catatan.push(
      "* Bila instruktur mengajar beberapa mata kuliah, transport dibebankan pada baris mata kuliah pertama.",
    );
  }
  if (data.summary.belumDiaturCount > 0) {
    catatan.push(
      `* ${data.summary.belumDiaturCount} baris belum memiliki tarif dan dihitung Rp0 (ditandai kuning).`,
    );
  }
  for (const note of catatan) {
    styleMergedCell(ws, rowNumber, 1, 12, note, {
      italic: true,
      size: 9,
      color: MUTED,
    });
    rowNumber += 1;
  }

  rowNumber += 1;
  const signatureRow = rowNumber;
  const kaprodiName =
    data.prodis.length === 1
      ? options.kaprodiByProdi.get(data.prodis[0].id) || null
      : null;
  styleMergedCell(ws, signatureRow, 1, 4, "Mengetahui,", { size: 10 });
  styleMergedCell(ws, signatureRow, 9, 12, "Dicetak,", { size: 10 });
  styleMergedCell(ws, signatureRow + 1, 1, 4, "Kepala Program Studi", { size: 10 });
  styleMergedCell(ws, signatureRow + 1, 9, 12, "Sistem Informasi Laboratorium", { size: 10 });
  ws.getRow(signatureRow + 4).height = 10;
  styleMergedCell(ws, signatureRow + 5, 1, 4, kaprodiName || "(...................................)", {
    bold: !!kaprodiName,
    size: 10,
  });
  styleMergedCell(
    ws,
    signatureRow + 5,
    9,
    12,
    tanggalPendek((options.printedAt ?? new Date()).toISOString().slice(0, 10)),
    { size: 10 },
  );

  ws.views = [{ state: "frozen", ySplit: 6, showGridLines: false }];
  setupPrint(ws, "5:6");
  return ws;
}

function buildDetailSheet(
  wb: ExcelJS.Workbook,
  data: InsentifWorkbookData,
  options: InsentifWorkbookOptions,
) {
  const ws = wb.addWorksheet("Detail Kehadiran", {
    properties: { tabColor: { argb: NAVY_SOFT } },
  });
  styleSheetBase(ws, 13);
  ws.views = [{ showGridLines: false }];

  const DETAIL_COLUMNS = [
    { width: 5 },
    { width: 12 },
    { width: 7 },
    { width: 8 },
    { width: 10 },
    { width: 13 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 34 },
  ];
  DETAIL_COLUMNS.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
  });

  const prodiNames = Array.from(new Set(data.rows.map((row) => row.prodi?.nama).filter(Boolean)));
  const judulProdi =
    prodiNames.length > 0 ? prodiNames.join(" · ") : data.prodis.map((p) => p.nama).join(" · ");
  const filterParts: string[] = [];
  if (options.filters.prodiId) {
    const prodi = data.prodis.find((item) => item.id === options.filters.prodiId);
    if (prodi) filterParts.push(`Prodi ${prodi.nama}`);
  }
  if (options.filters.bulan) filterParts.push(`Bulan ${bulanLabel(options.filters.bulan)}`);
  if (options.filters.mataKuliahId) {
    const course = data.mataKuliah.find((item) => item.id === options.filters.mataKuliahId);
    if (course) filterParts.push(`MK ${course.kode} · ${course.nama}`);
  }
  const dari = options.filters.pertemuanDari;
  const sampai = options.filters.pertemuanSampai;
  if (dari != null && sampai != null) {
    filterParts.push(`Pertemuan ${dari}–${sampai}`);
  } else if (dari != null) {
    filterParts.push(`Pertemuan ${dari} ke atas`);
  } else if (sampai != null) {
    filterParts.push(`Pertemuan hingga ${sampai}`);
  }
  if (options.filters.search) filterParts.push(`Pencarian "${options.filters.search}"`);
  const printedAt = options.printedAt ?? new Date();

  styleTitle(ws, 1, "DETAIL KEHADIRAN PENGAJAR PRAKTIKUM", 15);
  ws.mergeCells(1, 1, 1, 13);
  ws.getRow(1).height = 24;

  styleMergedCell(
    ws,
    2,
    1,
    13,
    `PRODI ${judulProdi || "-"}  ·  SEMESTER ${data.periode.nama.toUpperCase()}`,
    { bold: true, size: 11, align: "center", color: NAVY },
  );
  ws.getRow(2).height = 20;

  styleMergedCell(
    ws,
    3,
    1,
    13,
    `${filterParts.length > 0 ? `Filter: ${filterParts.join(" · ")} · ` : ""}Dicetak ${tanggalPendek(
      printedAt.toISOString().slice(0, 10),
    )}`,
    { italic: true, size: 9, align: "center", color: MUTED },
  );
  ws.getRow(3).height = 18;
  ws.getRow(4).height = 6;

  // Header tabel (dua baris).
  const topHeader = [
    "NO.",
    "TANGGAL",
    "PERT.",
    "KELAS",
    "LAB",
    "JAM",
    "NAMA PENGAJAR",
    "JABATAN",
    "TARIF / PERT.",
    "INSENTIF",
    "TRANSPORT / HARI",
    "TOTAL BARIS",
    "MATERI",
  ];
  for (let column = 1; column <= 13; column += 1) {
    const cell = ws.getCell(5, column);
    cell.value = topHeader[column - 1];
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    fillCell(cell, NAVY);
    cell.border = border;
  }
  ws.getRow(5).height = 30;

  // Bangun daftar detail: satu baris = satu pertemuan pengajar.
  const detailRows: Array<{
    row: RekapRow;
    pertemuan: RekapRow["pertemuan"][number];
  }> = data.rows.flatMap((row) =>
    row.pertemuan.map((pertemuan) => ({ row, pertemuan })),
  );
  detailRows.sort(
    (a, b) =>
      a.pertemuan.tanggal.localeCompare(b.pertemuan.tanggal) ||
      a.row.mataKuliah.kode.localeCompare(b.row.mataKuliah.kode) ||
      a.row.user.nama.localeCompare(b.row.user.nama, "id"),
  );

  // Transport per instruktur per hari (tampilkan sekali pada baris pertama per hari).
  const transportMap = transportSummary(data.rows);
  const transportShown = new Set<string>(); // "userId|tanggal"

  let rowNumber = 6;
  let nomor = 0;
  let totalSesi = 0;
  let totalInsentif = 0;
  let totalTransport = 0;
  let totalKeseluruhan = 0;
  const subtotalRows: number[] = [];

  if (detailRows.length === 0) {
    styleMergedCell(ws, rowNumber, 1, 13, "Tidak ada pertemuan tervalidasi pada filter ini.", {
      italic: true,
      align: "center",
      borderAll: true,
    });
    ws.getRow(rowNumber).height = 20;
    rowNumber += 1;
  } else {
    // Kelompokkan per mata kuliah untuk subtotal.
    const mkGroups = new Map<
      string,
      { prodi: ProdiRef | null; mataKuliah: RekapRow["mataKuliah"]; items: typeof detailRows }
    >();
    for (const item of detailRows) {
      const key = `${item.row.prodiId}|${item.row.mataKuliah.id}`;
      let group = mkGroups.get(key);
      if (!group) {
        group = { prodi: item.row.prodi, mataKuliah: item.row.mataKuliah, items: [] };
        mkGroups.set(key, group);
      }
      group.items.push(item);
    }

    const distinctProdi = new Set(data.rows.map((row) => row.prodiId));
    const showProdiHeader = distinctProdi.size > 1;
    let lastProdiId: string | null = null;

    for (const group of mkGroups.values()) {
      if (showProdiHeader && group.prodi?.id !== lastProdiId) {
        lastProdiId = group.prodi?.id ?? null;
        styleMergedCell(ws, rowNumber, 1, 13, `PROGRAM STUDI ${group.prodi?.nama || "-"}`, {
          fill: LIGHT_BLUE,
          bold: true,
          size: 10,
          color: NAVY,
          borderAll: true,
        });
        ws.getRow(rowNumber).height = 18;
        rowNumber += 1;
      }

      // Header mata kuliah.
      styleMergedCell(
        ws,
        rowNumber,
        1,
        13,
        `${group.mataKuliah.kode}  ·  ${group.mataKuliah.nama}`,
        { fill: PALE_BLUE, bold: true, size: 10, color: NAVY, borderAll: true },
      );
      ws.getRow(rowNumber).height = 18;
      rowNumber += 1;

      const firstDataRow = rowNumber;
      let mkSesi = 0;
      let mkInsentif = 0;
      let mkTransport = 0;

      for (const item of group.items) {
        nomor += 1;
        const { row, pertemuan } = item;
        mkSesi += 1;
        totalSesi += 1;

        const tarif = row.tarif ?? 0;
        const insentif = tarif * 1;
        mkInsentif += insentif;
        totalInsentif += insentif;

        let transportHari = 0;
        let transportTarif = 0;
        let transportJumlah = 0;
        if (row.peran === "INSTRUKTUR") {
          const personTransport = transportMap.get(row.user.id);
          if (personTransport && personTransport.hari > 0) {
            const transportKey = `${row.user.id}|${pertemuan.tanggal}`;
            if (!transportShown.has(transportKey)) {
              transportShown.add(transportKey);
              transportHari = 1;
              transportTarif = personTransport.tarif;
              transportJumlah = personTransport.tarif;
              mkTransport += transportJumlah;
              totalTransport += transportJumlah;
              totalKeseluruhan += insentif + transportJumlah;
            } else {
              totalKeseluruhan += insentif;
            }
          } else {
            totalKeseluruhan += insentif;
          }
        } else {
          totalKeseluruhan += insentif;
        }

        bodyCell(ws, rowNumber, 1, nomor, { align: "center" });
        bodyCell(ws, rowNumber, 2, excelDate(pertemuan.tanggal), {
          align: "center",
          format: DATE_FORMAT,
        });
        bodyCell(ws, rowNumber, 3, pertemuan.pertemuanKe ?? "-", { align: "center" });
        bodyCell(ws, rowNumber, 4, pertemuan.kelas, { align: "center" });
        bodyCell(ws, rowNumber, 5, pertemuan.labKode || "-", { align: "center" });
        bodyCell(ws, rowNumber, 6, `${pertemuan.jamMulai}–${pertemuan.jamSelesai}`, {
          align: "center",
        });
        bodyCell(ws, rowNumber, 7, row.user.nama, { bold: true });
        bodyCell(ws, rowNumber, 8, row.peranLabel);
        const tarifCell = bodyCell(ws, rowNumber, 9, tarif, {
          align: "right",
          format: RP_FORMAT,
        });
        if (row.tarif === null) {
          fillCell(tarifCell, PALE_AMBER);
          tarifCell.note = "Tarif belum diatur. Dihitung Rp0.";
        }
        bodyCell(ws, rowNumber, 10, insentif, {
          align: "right",
          format: RP_FORMAT,
        });
        bodyCell(ws, rowNumber, 11, transportJumlah, {
          align: "right",
          format: RP_FORMAT,
        });
        formulaCell(ws, rowNumber, 12, `J${rowNumber}+K${rowNumber}`, insentif + transportJumlah);
        bodyCell(ws, rowNumber, 13, pertemuan.materi || "-", { wrap: true });
        if (row.tarif === null) {
          for (let col = 1; col <= 13; col += 1) {
            if (col !== 9) fillCell(ws.getCell(rowNumber, col), PALE_AMBER);
          }
        }
        ws.getRow(rowNumber).height = 20;
        rowNumber += 1;
      }

      // Subtotal per mata kuliah.
      styleMergedCell(ws, rowNumber, 1, 8, `Subtotal ${group.mataKuliah.kode}`, {
        fill: PALE_BLUE,
        bold: true,
        align: "right",
        borderAll: true,
      });
      bodyCell(ws, rowNumber, 9, "", { fill: PALE_BLUE });
      bodyCell(ws, rowNumber, 10, mkInsentif, {
        align: "right",
        format: RP_FORMAT,
        bold: true,
        fill: PALE_BLUE,
      });
      bodyCell(ws, rowNumber, 11, mkTransport, {
        align: "right",
        format: RP_FORMAT,
        bold: true,
        fill: PALE_BLUE,
      });
      bodyCell(ws, rowNumber, 12, mkInsentif + mkTransport, {
        align: "right",
        format: RP_FORMAT,
        bold: true,
        fill: PALE_BLUE,
      });
      bodyCell(ws, rowNumber, 13, "", { fill: PALE_BLUE });
      ws.getRow(rowNumber).height = 20;
      subtotalRows.push(rowNumber);
      rowNumber += 1;
    }
  }

  // Total keseluruhan.
  const sumSubtotal = (column: string) =>
    subtotalRows.length > 0 ? subtotalRows.map((r) => `${column}${r}`).join("+") : "0";
  totalKeseluruhan = totalInsentif + totalTransport;

  styleMergedCell(ws, rowNumber, 1, 8, "TOTAL KESELURUHAN", {
    fill: NAVY,
    color: "FFFFFFFF",
    bold: true,
    align: "right",
    borderAll: true,
  });
  bodyCell(ws, rowNumber, 9, "", { fill: NAVY });
  formulaCell(ws, rowNumber, 10, sumSubtotal("J"), totalInsentif, {
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 10).font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  bodyCell(ws, rowNumber, 11, totalTransport, {
    align: "right",
    format: RP_FORMAT,
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 11).font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  formulaCell(ws, rowNumber, 12, sumSubtotal("L"), totalKeseluruhan, {
    bold: true,
    fill: NAVY,
  });
  ws.getCell(rowNumber, 12).font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  bodyCell(ws, rowNumber, 13, "", { fill: NAVY });
  ws.getRow(rowNumber).height = 24;
  rowNumber += 2;

  // Catatan.
  const catatan = [
    "* Satu baris = satu pertemuan pengajar yang berstatus HADIR, divalidasi KM, dan disetujui kaprodi.",
    "* Transport instruktur dihitung sekali per hari mengajar (ditampilkan pada baris pertama instruktur pada tanggal tersebut); asisten dosen tidak menerima transport.",
    "* Bila instruktur mengajar beberapa mata kuliah pada hari yang sama, transport hanya dihitung sekali.",
  ];
  if (data.summary.belumDiaturCount > 0) {
    catatan.push(
      `* ${data.summary.belumDiaturCount} baris belum memiliki tarif dan dihitung Rp0 (ditandai kuning).`,
    );
  }
  for (const note of catatan) {
    styleMergedCell(ws, rowNumber, 1, 13, note, {
      italic: true,
      size: 9,
      color: MUTED,
    });
    rowNumber += 1;
  }

  rowNumber += 1;
  const signatureRow = rowNumber;
  const kaprodiName =
    data.prodis.length === 1
      ? options.kaprodiByProdi.get(data.prodis[0].id) || null
      : null;
  styleMergedCell(ws, signatureRow, 1, 5, "Mengetahui,", { size: 10 });
  styleMergedCell(ws, signatureRow, 9, 13, "Dicetak,", { size: 10 });
  styleMergedCell(ws, signatureRow + 1, 1, 5, "Kepala Program Studi", { size: 10 });
  styleMergedCell(ws, signatureRow + 1, 9, 13, "Sistem Informasi Laboratorium", { size: 10 });
  ws.getRow(signatureRow + 4).height = 10;
  styleMergedCell(ws, signatureRow + 5, 1, 5, kaprodiName || "(...................................)", {
    bold: !!kaprodiName,
    size: 10,
  });
  styleMergedCell(
    ws,
    signatureRow + 5,
    9,
    13,
    tanggalPendek((options.printedAt ?? new Date()).toISOString().slice(0, 10)),
    { size: 10 },
  );

  ws.views = [{ state: "frozen", ySplit: 5, showGridLines: false }];
  if (detailRows.length > 0) {
    ws.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5, column: 13 },
    };
  }
  setupPrint(ws, "5:5");
  return ws;
}

function buildRateSheet(
  wb: ExcelJS.Workbook,
  data: InsentifWorkbookData,
  rates: InsentifRateRow[],
) {
  const ws = wb.addWorksheet("Tarif", {
    properties: { tabColor: { argb: "FF7F7F7F" } },
  });
  ws.properties.defaultRowHeight = 18;
  ws.views = [{ showGridLines: false }];
  ws.columns = [
    { width: 26 },
    { width: 16 },
    { width: 14 },
    { width: 34 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  styleTitle(ws, 1, "STANDAR TARIF INSENTIF PRAKTIKUM", 15);
  ws.mergeCells(1, 1, 1, 8);
  styleMergedCell(ws, 2, 1, 8, `Periode ${data.periode.nama}`, {
    bold: true,
    size: 11,
    align: "center",
    color: NAVY,
  });
  ws.getRow(3).height = 6;

  ["PRODI", "CAKUPAN", "KODE MK", "MATA KULIAH", "PERAN", "TARIF / SESI", "TRANSPORT / HARI", "DIPERBARUI"].forEach(
    (text, index) => headerCell(ws, 4, index + 1, text),
  );
  ws.getRow(4).height = 24;

  let rowNumber = 5;
  for (const rate of rates) {
    bodyCell(ws, rowNumber, 1, rate.prodi?.nama || "-");
    bodyCell(ws, rowNumber, 2, rate.mataKuliah ? "Mata kuliah" : "Default prodi");
    bodyCell(ws, rowNumber, 3, rate.mataKuliah?.kode || "*", { align: "center" });
    bodyCell(ws, rowNumber, 4, rate.mataKuliah?.nama || "Semua mata kuliah prodi");
    bodyCell(ws, rowNumber, 5, rate.peranLabel);
    bodyCell(ws, rowNumber, 6, rate.nominalPerPertemuan, {
      align: "right",
      format: RP_FORMAT,
    });
    bodyCell(ws, rowNumber, 7, rate.nominalTransportasi, {
      align: "right",
      format: RP_FORMAT,
    });
    const updatedAt =
      rate.updatedAt instanceof Date
        ? rate.updatedAt.toISOString().slice(0, 10)
        : rate.updatedAt.slice(0, 10);
    bodyCell(ws, rowNumber, 8, excelDate(updatedAt), {
      align: "center",
      format: DATE_FORMAT,
    });
    rowNumber += 1;
  }

  if (rates.length === 0) {
    styleMergedCell(ws, rowNumber, 1, 8, "Belum ada tarif pada periode ini.", {
      italic: true,
      align: "center",
      borderAll: true,
    });
  }
  ws.views = [{ state: "frozen", ySplit: 4, showGridLines: false }];
  setupPrint(ws, "4:4");
  return ws;
}

export async function buildInsentifWorkbook(
  data: InsentifWorkbookData,
  options: InsentifWorkbookOptions,
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIOLIK";
  wb.lastModifiedBy = "SIOLIK";
  wb.created = options.printedAt ?? new Date();
  wb.modified = options.printedAt ?? new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  buildRekapSheet(wb, data, options);
  buildDetailSheet(wb, data, options);
  if (options.rates.length > 0) buildRateSheet(wb, data, options.rates);

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function insentifFilename(data: InsentifWorkbookData, options: InsentifWorkbookOptions) {
  const prodi =
    data.prodis.length === 1
      ? data.prodis[0].kode || data.prodis[0].nama
      : options.filters.prodiId
        ? data.prodis.find((item) => item.id === options.filters.prodiId)?.kode || "Prodi"
        : "Semua-Prodi";
  const bulan = options.filters.bulan ? `-${options.filters.bulan}` : "";
  const course = options.filters.mataKuliahId
    ? `-${data.mataKuliah.find((item) => item.id === options.filters.mataKuliahId)?.kode || "MK"}`
    : "";
  return sanitizeFilename(
    `Rekap-Insentif-${prodi}-${data.periode.kode}${bulan}${course}.xlsx`,
  );
}
