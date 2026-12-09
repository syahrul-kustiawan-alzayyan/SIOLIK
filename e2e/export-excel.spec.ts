import { expect, test } from "@playwright/test";
import * as ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { login } from "./helpers";

type KasusEkspor = {
  nama: string;
  path: string;
  tombol: RegExp;
  berkas: RegExp;
  judul: string;
  kolom: string;
};

/**
 * Setiap halaman yang punya tombol ekspor harus menghasilkan berkas .xlsx yang
 * benar-benar bisa dibuka, lengkap dengan judul dan baris kepala tabel.
 */
const KASUS: KasusEkspor[] = [
  {
    nama: "pengguna",
    path: "/users",
    tombol: /ekspor excel/i,
    berkas: /^pengguna-lab\.xlsx$/,
    judul: "Daftar Pengguna Lab",
    kolom: "Email",
  },
  {
    nama: "dosen",
    path: "/dosen",
    tombol: /export excel/i,
    berkas: /^dosen-lab\.xlsx$/,
    judul: "Daftar Dosen dan Mata Kuliah",
    kolom: "Program Studi",
  },
  {
    nama: "staf pengajar",
    path: "/staff",
    tombol: /export excel/i,
    berkas: /^instruktur-dan-asisten\.xlsx$/,
    judul: "Instruktur, Asisten, dan Jadwal Praktikum",
    kolom: "Mata Kuliah",
  },
  {
    nama: "inventaris",
    path: "/inventory",
    tombol: /ekspor excel/i,
    berkas: /^inventaris.+\.xlsx$/,
    judul: "Inventaris Laboratorium",
    kolom: "Kode Aset",
  },
  {
    nama: "peminjaman",
    path: "/bookings",
    tombol: /ekspor excel/i,
    berkas: /^peminjaman-lab\.xlsx$/,
    judul: "Daftar Peminjaman Laboratorium",
    kolom: "Peminjam",
  },
  {
    nama: "laporan",
    path: "/reports",
    tombol: /ekspor excel/i,
    berkas: /^laporan-mingguan\.xlsx$/,
    judul: "Laporan Mingguan Laboratorium",
    kolom: "Metrik",
  },
];

test.describe("Ekspor Excel", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin");
  });

  for (const kasus of KASUS) {
    test(`${kasus.nama} terunduh sebagai Excel bertabel`, async ({ page }) => {
      await page.goto(kasus.path);
      await expect(page.locator("h1.page-title")).toBeVisible();

      const tombol = page.getByRole("button", { name: kasus.tombol }).first();
      await expect(tombol, "tombol ekspor aktif setelah data termuat").toBeEnabled();

      const unduhan = page.waitForEvent("download");
      await tombol.click();
      const download = await unduhan;

      expect(download.suggestedFilename()).toMatch(kasus.berkas);
      const berkas = await download.path();
      expect(berkas, "berkas Excel harus tersedia").toBeTruthy();

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await readFile(berkas!));
      const ws = wb.worksheets[0];
      const teks = ws
        .getSheetValues()
        .flat()
        .filter(Boolean)
        .map(String)
        .join(" | ");

      expect(teks).toContain(kasus.judul);
      expect(teks).toContain(kasus.kolom);
      expect(ws.rowCount, "tabel harus memuat baris data").toBeGreaterThan(4);

      // Tabel benar-benar ditata: kepala berwarna, tebal, dan baris kepala dibekukan.
      let kepala: ExcelJS.Cell | undefined;
      ws.eachRow((row) => {
        row.eachCell((cell) => {
          if (!kepala && cell.value === kasus.kolom) kepala = cell;
        });
      });
      expect(kepala, `kolom ${kasus.kolom} harus ada di kepala tabel`).toBeTruthy();
      expect(kepala!.font?.bold).toBe(true);
      expect(kepala!.fill).toMatchObject({ type: "pattern", fgColor: { argb: "FF071F4D" } });
      expect(ws.views[0]?.state).toBe("frozen");
    });
  }
});
