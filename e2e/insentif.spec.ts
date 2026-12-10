import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import * as ExcelJS from "exceljs";
import * as fs from "node:fs";
import * as path from "node:path";
import { readFile } from "node:fs/promises";
import { ACCOUNTS, assertNoHorizontalOverflow, login } from "./helpers";

const API_URL = process.env.E2E_API_URL || "http://localhost:4000";

/**
 * Muat DATABASE_URL dari .env proyek agar PrismaClient bisa terhubung langsung
 * ke DB untuk membuat/membersihkan data uji, tanpa bergantung pada lingkungan
 * shell.
 */
(function muatEnv() {
  if (process.env.DATABASE_URL) return;
  try {
    const envPath = path.join(__dirname, "..", ".env");
    if (fs.existsSync(envPath)) {
      for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
      }
    }
  } catch {
    /* abaikan */
  }
})();
const MARKER = "E2E insentif";
const TIF_PRODI_ID = "cmwsxavle0000hbfct0o7fm0f";
const SIS_PRODI_ID = "cmwsxavml0001hbfc7m4efzwa";
const INSTRUKTUR_ID = "cmwsxb32t0009ys3x90x3euco";
const ASISTEN_ID = "cmwsxb3vd000rys3xzndz86z9";
const GILANG_ID = "cmwsxb2qy0001ys3xz93fnomy";

const prisma = new PrismaClient();

/**
 * Uji memakai periode milik jadwal yang tersedia. Database demo dapat memiliki
 * periode berjalan tanpa mata kuliah, sehingga pilihan periode dikunci ke
 * periode jadwal agar data uji benar-benar tampil di UI maupun API.
 */
async function pilihPeriode(page: Page, periodeId: string) {
  await page.addInitScript((id) => {
    try {
      localStorage.setItem("labops.selectedPeriodeId", id);
    } catch {
      /* localStorage tidak tersedia */
    }
  }, periodeId);
}

async function hapusDataUji() {
  await prisma.attendance.deleteMany({ where: { materi: { contains: MARKER } } });
  await prisma.incentiveRate.deleteMany({});
  await prisma.auditLog.deleteMany({ where: { objectType: "IncentiveRate" } });
}

async function sesiTif() {
  const schedule = await prisma.schedule.findFirst({
    where: { deletedAt: null, status: "AKTIF", prodiId: TIF_PRODI_ID, mataKuliahId: { not: null } },
    include: { course: { select: { id: true, kode: true } } },
  });
  expect(schedule, "harus ada jadwal praktikum TIF untuk pengujian").toBeTruthy();
  return schedule!;
}

/** ExcelJS menyimpan formula bersama hasil cache-nya sebagai objek. */
function nilaiSel(value: ExcelJS.CellValue): any {
  if (value && typeof value === "object" && "result" in (value as any)) {
    return (value as any).result;
  }
  return value;
}

async function catatPertemuan(args: {
  sesiId: string;
  labId: string;
  userId: string;
  prodiId: string;
  periodeId: string;
  jumlah: number;
  offset: number;
  status?: "HADIR" | "TIDAK_HADIR";
  divalidasi?: boolean;
  divalidasiKaprodi?: boolean;
  /** Bila diisi, semua pertemuan memakai tanggal yang sama (uji transport harian). */
  tanggalDasar?: Date;
}) {
  const { sesiId, labId, userId, prodiId, periodeId, jumlah, offset } = args;
  const status = args.status ?? "HADIR";
  const divalidasi = args.divalidasi ?? true;
  const divalidasiKaprodi = args.divalidasiKaprodi ?? divalidasi;
  const kaprodi = await prisma.user.findUnique({
    where: { email: ACCOUNTS.kaprodiTif.email },
    select: { id: true },
  });
  expect(kaprodi, "akun kaprodi TIF harus tersedia").toBeTruthy();
  for (let i = 0; i < jumlah; i += 1) {
    await prisma.attendance.create({
      data: {
        sesiId,
        labId,
        userId,
        prodiId,
        periodeId,
        tanggal: args.tanggalDasar ?? new Date(Date.UTC(2026, 10, 2 + offset + i)),
        pertemuanKe: 60 + offset + i,
        materi: `${MARKER} ${offset + i}`,
        status,
        qrTokenScanned: "INSTRUKTUR_SESSION",
        validatedBy: divalidasi ? "cmwsxavxb0005hbfc7mz6rg9p" : null,
        validatedAt: divalidasi ? new Date(Date.UTC(2026, 10, 3 + offset + i)) : null,
        kaprodiValidatedBy: divalidasiKaprodi ? kaprodi!.id : null,
        kaprodiValidatedAt: divalidasiKaprodi ? new Date(Date.UTC(2026, 10, 4 + offset + i)) : null,
      },
    });
  }
}

test.describe("Insentif instruktur dan asisten", () => {
  test.beforeEach(async () => {
    await hapusDataUji();
  });

  test.afterAll(async () => {
    await hapusDataUji();
    await prisma.$disconnect();
  });

  test("kaprodi mengatur tarif dan rekap hanya memakai pertemuan hadir tervalidasi", async ({ page }) => {
    test.setTimeout(120_000);
    const sesi = await sesiTif();
    expect(sesi.periodeId).toBeTruthy();

    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: INSTRUKTUR_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 3,
      offset: 0,
      // Tiga sesi pada hari yang sama: transport tetap dihitung satu hari.
      tanggalDasar: new Date(Date.UTC(2026, 10, 2)),
    });
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: ASISTEN_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 2,
      offset: 10,
    });
    // Dua catatan ini tidak boleh masuk hitungan.
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: INSTRUKTUR_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 1,
      offset: 20,
      status: "TIDAK_HADIR",
    });
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: INSTRUKTUR_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 1,
      offset: 30,
      divalidasi: false,
    });
    // Sudah divalidasi KM, tetapi belum disetujui kaprodi: belum masuk insentif.
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: INSTRUKTUR_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 1,
      offset: 45,
      divalidasi: true,
      divalidasiKaprodi: false,
    });

    await pilihPeriode(page, sesi.periodeId!);
    await login(page, "kaprodiTif");
    await page.goto("/insentif");
    await expect(page.locator("h1.page-title")).toContainText("Insentif Instruktur");
    await expect(page.locator("#insentif-tab-tarif")).toHaveAttribute("aria-selected", "true");

    await page.locator("#rate-default-INSTRUKTUR").fill("50000");
    await page.locator("#rate-save-INSTRUKTUR").click();
    await expect(page.locator(".alert-success")).toContainText(/disimpan/i);
    await page.locator("#rate-default-ASISTEN_DOSEN").fill("35000");
    await page.locator("#rate-save-ASISTEN_DOSEN").click();
    await expect(page.locator("#rate-save-ASISTEN_DOSEN")).toBeEnabled({ timeout: 20_000 });

    // Transport hanya untuk instruktur dan dihitung sekali per hari.
    await page.locator("#rate-transport-INSTRUKTUR").fill("25000");
    await page.locator("#rate-transport-save-INSTRUKTUR").click();
    await expect(page.locator("#rate-transport-save-INSTRUKTUR")).toBeEnabled({ timeout: 20_000 });
    await expect(page.locator(".alert-success")).toContainText(/disimpan/i);

    // Override per mata kuliah mengalahkan tarif default.
    await page.getByRole("button", { name: /atur tarif/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await dialog.locator("#insentif-editor-mk").selectOption(sesi.mataKuliahId!);
    await dialog.locator("#insentif-editor-peran").selectOption("INSTRUKTUR");
    await dialog.locator("#insentif-editor-nominal").fill("60000");
    const simpanTarif = dialog.getByRole("button", { name: /simpan tarif/i });
    await expect(simpanTarif).toBeEnabled({ timeout: 20_000 });
    await simpanTarif.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("table")).toContainText(sesi.course.kode);

    await page.locator("#insentif-tab-rekap").click();
    await expect(page.locator("#insentif-tab-rekap")).toHaveAttribute("aria-selected", "true");
    // Batasi ke mata kuliah uji agar baris tidak tersorong ke halaman berikutnya
    // oleh data demo yang juga berada pada periode berjalan.
    await page.locator("#insentif-mk").selectOption(sesi.mataKuliahId!);
    // Data demo pada mata kuliah yang sama ikut tampil, jadi validasi hitungan
    // dilakukan pada baris pengajar uji, bukan pada angka total seluruh prodi.
    const statValidasi = page.locator(".ops-stat", { hasText: "Pertemuan tervalidasi" });
    await expect(statValidasi).toContainText("Hadir · KM & kaprodi");
    const rekapUji = await (
      await page.request.get(
        `${API_URL}/insentif/rekap?mataKuliahId=${encodeURIComponent(sesi.mataKuliahId!)}&periodeId=${encodeURIComponent(sesi.periodeId!)}`,
      )
    ).json();
    const barisInstruktur = rekapUji.rows.find((r: any) => r.user.id === INSTRUKTUR_ID);
    const barisAsisten = rekapUji.rows.find((r: any) => r.user.id === ASISTEN_ID);
    expect(barisInstruktur?.pertemuanCount).toBe(3);
    expect(barisAsisten?.pertemuanCount).toBe(2);
    // Tiga sesi pada hari yang sama tetap satu hari transport.
    expect(barisInstruktur?.tarifTransportasi).toBe(25000);
    expect(new Set((barisInstruktur?.pertemuan ?? []).map((p: any) => p.tanggal)).size).toBe(1);
    // Asisten dosen tidak menerima transport.
    expect(barisAsisten?.tarifTransportasi).toBe(0);
    const tabel = page.locator("table").first();
    await expect(tabel).toContainText("Siti Saadah");
    await expect(tabel).toContainText("180.000");
    await expect(tabel).not.toContainText("210.000");
    await expect(tabel).toContainText("Transportasi (sekali per hari)");
    await expect(tabel).toContainText("transport 1 hari");
    await expect(tabel).toContainText("25.000");
    await expect(tabel).toContainText("205.000");

    // Bulan hanya tersedia sebagai filter, bukan sebagai baris/grup di tabel.
    await expect(page.locator("#insentif-bulan")).toBeVisible();
    expect(await page.locator("#insentif-bulan").evaluate((el) => el.tagName)).toBe("SELECT");
    await expect(page.locator("#insentif-bulan option").first()).toHaveText("Semua bulan");
    await expect(tabel.locator(".insentif-month-row")).toHaveCount(0);

    // Instruktur dan asisten dosen tersusun dalam tabel terpisah (bila keduanya ada data).
    const jumlahTabel = await page.locator("table").count();
    if (jumlahTabel > 1) {
      const tabelAsdos = page.locator("table").nth(1);
      await expect(tabelAsdos).toContainText("70.000");
      await expect(tabelAsdos).not.toContainText("210.000");
      await expect(tabelAsdos.locator("tbody.insentif-role-asisten_dosen .insentif-role-row")).toHaveCount(1);
      await expect(tabelAsdos).toContainText("Asisten Dosen");
      await expect(tabelAsdos).not.toContainText("Siti Saadah");
      await expect(tabelAsdos).not.toContainText("Transportasi");
    }
    await expect(tabel.locator("tbody.insentif-role-instruktur .insentif-role-row")).toHaveCount(1);
    await expect(tabel).toContainText("Instruktur");
    await expect(tabel).toContainText("Siti Saadah");
    const grupInstruktur = tabel.locator("tbody.insentif-role-instruktur");
    await expect(grupInstruktur).toContainText("Siti Saadah");
    await expect(
      grupInstruktur.locator(".insentif-person-row", { hasText: "Siti Saadah" }),
    ).toContainText("transport 1 hari");

    // Rincian pertemuan hanya berisi catatan hadir yang sudah divalidasi.
    const baris = grupInstruktur
      .locator(".insentif-person-row", { hasText: "Siti Saadah" })
      .locator('xpath=following-sibling::tr[contains(@class,"insentif-course-row")][1]');
    const barisTransport = baris.locator(
      'xpath=following-sibling::tr[contains(@class,"insentif-transport-row")][1]',
    );
    await expect(barisTransport).toContainText("Transportasi (sekali per hari)");
    await expect(barisTransport).toContainText("25.000");
    await baris.getByRole("button", { name: "Detail" }).click();
    const detail = page.getByRole("dialog");
    await expect(detail).toContainText("Rincian pertemuan");
    expect(await detail.locator("tbody tr").count()).toBe(3);
    await detail.locator(".ui-modal-footer").getByRole("button", { name: "Tutup" }).click();

    // Ekspor Excel mengikuti filter aktif dan memuat formula + nilai cache.
    const excelDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: /ekspor excel/i }).click();
    const excel = await excelDownload;
    expect(excel.suggestedFilename()).toMatch(/^Rekap-Insentif-.+\.xlsx$/);
    const excelPath = await excel.path();
    expect(excelPath, "berkas Excel harus tersedia").toBeTruthy();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await readFile(excelPath!));
    expect(wb.worksheets.map((sheet) => sheet.name)).toEqual([
      "Rekap Insentif",
      "Detail Kehadiran",
      "Tarif",
    ]);

    const rekapSheet = wb.getWorksheet("Rekap Insentif")!;
    expect(rekapSheet.getCell("A1").value).toBe("REKAPITULASI INSENTIF PRAKTIKUM");
    expect(String(rekapSheet.getCell("A2").value)).toContain("SEMESTER");
    expect(String(rekapSheet.getCell("A3").value)).toContain("Filter");
    let barisSiti = 0;
    for (let r = 7; r <= rekapSheet.rowCount; r += 1) {
      if (String(rekapSheet.getCell(r, 4).value || "").includes("Siti Saadah")) {
        barisSiti = r;
        break;
      }
    }
    expect(barisSiti, "baris Siti Saadah harus ada pada rekap").toBeGreaterThan(0);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 5).value)).toBe("Instruktur");
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 6).value)).toBe(3);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 7).value)).toBe(60000);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 8).value)).toBe(180000);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 9).value)).toBe(1);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 10).value)).toBe(25000);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 11).value)).toBe(25000);
    expect(nilaiSel(rekapSheet.getCell(barisSiti, 12).value)).toBe(205000);
    expect((rekapSheet.getCell(barisSiti, 8).value as any).formula).toBe(
      `F${barisSiti}*G${barisSiti}`,
    );
    expect((rekapSheet.getCell(barisSiti, 12).value as any).formula).toBe(
      `H${barisSiti}+K${barisSiti}`,
    );

    let barisTotal = 0;
    for (let r = 7; r <= rekapSheet.rowCount; r += 1) {
      if (String(rekapSheet.getCell(r, 1).value || "").includes("TOTAL KESELURUHAN")) {
        barisTotal = r;
        break;
      }
    }
    expect(barisTotal, "baris total keseluruhan harus ada").toBeGreaterThan(0);
    expect(nilaiSel(rekapSheet.getCell(barisTotal, 12).value)).toBeGreaterThanOrEqual(205000);

    const detailSheet = wb.getWorksheet("Detail Kehadiran")!;
    expect(detailSheet.getCell("A1").value).toBe("DETAIL KEHADIRAN PENGAJAR PRAKTIKUM");
    expect(detailSheet.autoFilter).toBeTruthy();
    expect(detailSheet.rowCount).toBeGreaterThanOrEqual(8);
    let barisDetailSiti = 0;
    for (let r = 6; r <= detailSheet.rowCount; r += 1) {
      if (String(detailSheet.getCell(r, 7).value || "").includes("Siti Saadah")) {
        barisDetailSiti = r;
        break;
      }
    }
    expect(barisDetailSiti, "detail kehadiran Siti Saadah harus ada").toBeGreaterThan(0);
    expect(nilaiSel(detailSheet.getCell(barisDetailSiti, 10).value)).toBe(60000);

    const tarifSheet = wb.getWorksheet("Tarif")!;
    expect(tarifSheet).toBeTruthy();
    expect(tarifSheet.getCell("A1").value).toBe("STANDAR TARIF INSENTIF PRAKTIKUM");
    const nilaiTarif = new Set<number>();
    for (let r = 5; r <= tarifSheet.rowCount; r += 1) {
      nilaiTarif.add(Number(nilaiSel(tarifSheet.getCell(r, 6).value) || 0));
      nilaiTarif.add(Number(nilaiSel(tarifSheet.getCell(r, 7).value) || 0));
    }
    expect(nilaiTarif.has(60000), "tarif override MK harus tercatat").toBeTruthy();
    expect(nilaiTarif.has(25000), "tarif transport harus tercatat").toBeTruthy();

    await assertNoHorizontalOverflow(page);

    // Kaprodi tidak boleh mengatur tarif untuk mata kuliah prodi lain.
    const asing = await prisma.mataKuliah.findFirst({
      where: { prodiId: SIS_PRODI_ID, deletedAt: null },
      select: { id: true },
    });
    expect(asing).toBeTruthy();
    const respons = await page.request.put(`${API_URL}/insentif/rates`, {
      data: {
        periodeId: sesi.periodeId,
        mataKuliahId: asing!.id,
        peran: "INSTRUKTUR",
        nominalPerPertemuan: 99000,
      },
    });
    expect(respons.status(), "MK prodi lain harus ditolak").toBe(404);
  });

  test("instruktur melihat nominal insentifnya sendiri", async ({ page }) => {
    test.setTimeout(90_000);
    const sesi = await sesiTif();
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: GILANG_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 2,
      offset: 40,
    });
    await prisma.incentiveRate.create({
      data: {
        prodiId: TIF_PRODI_ID,
        mataKuliahId: null,
        periodeId: sesi.periodeId!,
        peran: "INSTRUKTUR",
        nominalPerPertemuan: 40000,
        scopeKey: `${TIF_PRODI_ID}|*|${sesi.periodeId}|INSTRUKTUR`,
      },
    });

    await pilihPeriode(page, sesi.periodeId!);
    await login(page, "instruktur");
    await page.goto("/insentif");
    await expect(page.locator("h1.page-title")).toContainText("Insentif Instruktur");
    await expect(page.locator("#insentif-tab-tarif")).toHaveCount(0);
    const tabel = page.locator("table").first();
    await expect(tabel).toContainText("Gilang Ramadhan");
    await expect(tabel).toContainText("80.000");

    const rekap = await page.request.get(
      `${API_URL}/insentif/rekap?periodeId=${encodeURIComponent(sesi.periodeId!)}`,
    );
    expect(rekap.ok()).toBeTruthy();
    const isi = await rekap.json();
    expect(isi.rows.length).toBeGreaterThan(0);
    expect(isi.rows.every((r: any) => r.user.id === GILANG_ID)).toBeTruthy();
    await assertNoHorizontalOverflow(page);
  });

  test("validasi kaprodi per pertemuan menentukan masuk tidaknya insentif", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const sesi = await sesiTif();
    expect(sesi.periodeId).toBeTruthy();

    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: GILANG_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 1,
      offset: 50,
      divalidasi: true,
      divalidasiKaprodi: false,
    });
    // Pengajar kedua pada pertemuan yang sama: satu aksi kaprodi harus
    // menyetujui seluruh pengajar eligible, bukan hanya baris pertama.
    await prisma.attendance.create({
      data: {
        sesiId: sesi.id,
        labId: sesi.labId,
        userId: ASISTEN_ID,
        prodiId: TIF_PRODI_ID,
        periodeId: sesi.periodeId!,
        tanggal: new Date(Date.UTC(2026, 10, 52)),
        pertemuanKe: 110,
        materi: `${MARKER} 50`,
        status: "HADIR",
        qrTokenScanned: "INSTRUKTUR_SESSION",
        validatedBy: "cmwsxavxb0005hbfc7mz6rg9p",
        validatedAt: new Date(Date.UTC(2026, 10, 53)),
      },
    });
    await prisma.incentiveRate.create({
      data: {
        prodiId: TIF_PRODI_ID,
        mataKuliahId: null,
        periodeId: sesi.periodeId!,
        peran: "INSTRUKTUR",
        nominalPerPertemuan: 40000,
        scopeKey: `${MARKER}-gate:${TIF_PRODI_ID}:${sesi.periodeId}:INSTRUKTUR`,
      },
    });

    const target = await prisma.attendance.findFirst({
      where: { materi: `${MARKER} 50` },
      select: { id: true },
    });
    expect(target, "pertemuan uji harus dibuat").toBeTruthy();

    const bacaRekap = async () => {
      const res = await page.request.get(
        `${API_URL}/insentif/rekap?mataKuliahId=${encodeURIComponent(sesi.mataKuliahId!)}&periodeId=${encodeURIComponent(sesi.periodeId!)}`,
      );
      expect(res.ok()).toBeTruthy();
      const isi = await res.json();
      return (isi.rows as any[]).filter((row) => row.user.id === GILANG_ID);
    };

    await pilihPeriode(page, sesi.periodeId!);
    await login(page, "kaprodiTif");
    expect(await bacaRekap(), "belum disetujui kaprodi belum boleh masuk insentif").toEqual([]);

    // Kaprodi menyetujui satu pertemuan langsung dari riwayat rekap absensi.
    await page.goto(`/attendance/rekap/${sesi.mataKuliahId}`);
    await expect(page.locator(".krec-class-card").first()).toBeVisible();
    const rekapKelas = await (
      await page.request.get(`${API_URL}/attendance/kaprodi/recap?periodeId=${encodeURIComponent(sesi.periodeId!)}`)
    ).json();
    const kelasUji = rekapKelas.courses
      .find((c: any) => c.id === sesi.mataKuliahId)
      ?.classes.find((k: any) => k.kelas === sesi.kelas);
    expect(kelasUji, "kelas uji harus ada pada rekap kaprodi").toBeTruthy();
    await page.locator(".krec-class-card").filter({ hasText: `Kelas ${sesi.kelas}` }).first().click();
    await expect(page.locator(".ui-modal")).toBeVisible();
    // Modal harus memuat seluruh riwayat pertemuan kelas, bukan hanya yang terakhir.
    await expect(page.locator(".krec-session")).toHaveCount(kelasUji.sessions.length);
    const pertemuan = page.locator(".krec-session").filter({ hasText: `${MARKER} 50` });
    await expect(pertemuan).toBeVisible();
    await pertemuan.getByRole("button", { name: /^Validasi pertemuan/ }).click();
    await expect(pertemuan.getByRole("button", { name: /^Batalkan validasi/ })).toBeVisible();
    await expect(pertemuan).toContainText("Disetujui kaprodi");

    const barisPertemuan = await prisma.attendance.findMany({
      where: { materi: `${MARKER} 50` },
      select: { kaprodiValidatedAt: true },
    });
    expect(barisPertemuan, "pertemuan memiliki dua pengajar").toHaveLength(2);
    expect(
      barisPertemuan.every((r) => !!r.kaprodiValidatedAt),
      "satu klik harus memvalidasi seluruh pengajar pada pertemuan",
    ).toBeTruthy();

    const sesudah = await bacaRekap();
    expect(sesudah.length, "pertemuan yang disetujui masuk insentif").toBe(1);
    expect(sesudah[0].pertemuanCount).toBe(1);
    expect(sesudah[0].total).toBe(40000);

    await page.goto(`/insentif?mataKuliahId=${sesi.mataKuliahId}&tab=rekap`);
    await expect(page.locator("table").first()).toContainText("Gilang Ramadhan");
    await expect(page.locator("table").first()).toContainText("40.000");

    // KAPRODI lain tidak boleh menimpa validasi prodi ini.
    const kaprodiSis = await browser.newContext();
    try {
      const masuk = await kaprodiSis.request.post(`${API_URL}/auth/login`, { data: ACCOUNTS.kaprodiSis });
      expect(masuk.ok()).toBeTruthy();
      const ditolak = await kaprodiSis.request.post(`${API_URL}/attendance/kaprodi/validate`, {
        data: { attendanceId: target!.id, validated: false },
      });
      expect([403, 404], "validasi lintas peran/prodi harus ditolak").toContain(ditolak.status());
    } finally {
      await kaprodiSis.close();
    }

    // Kaprodi dapat membatalkan; insentif kembali tidak menghitung pertemuan ini.
    await page.goto(`/attendance/rekap/${sesi.mataKuliahId}`);
    await expect(page.locator(".krec-class-card").first()).toBeVisible();
    await page.locator(".krec-class-card").filter({ hasText: `Kelas ${sesi.kelas}` }).first().click();
    await expect(page.locator(".ui-modal")).toBeVisible();
    const pertemuanUlang = page.locator(".krec-session").filter({ hasText: `${MARKER} 50` });
    await expect(pertemuanUlang.getByRole("button", { name: /^Batalkan validasi pertemuan/ })).toBeVisible();
    await pertemuanUlang.getByRole("button", { name: /^Batalkan validasi/ }).click();
    await expect(pertemuanUlang.getByRole("button", { name: /^Validasi pertemuan/ })).toBeVisible();
    const setelahBatal = await prisma.attendance.findMany({
      where: { materi: `${MARKER} 50` },
      select: { kaprodiValidatedAt: true },
    });
    expect(
      setelahBatal.every((r) => !r.kaprodiValidatedAt),
      "pembatalan harus mencabut validasi seluruh pengajar pada pertemuan",
    ).toBeTruthy();
    expect(await bacaRekap(), "validasi dibatalkan harus keluar dari insentif").toEqual([]);
  });

  test("rekap insentif ikut pertemuan baru yang divalidasi kaprodi (sinkron otomatis)", async ({ page }) => {
    test.setTimeout(120_000);
    const sesi = await sesiTif();
    expect(sesi.periodeId).toBeTruthy();

    // Satu pertemuan hadir + divalidasi KM, belum disetujui kaprodi.
    await catatPertemuan({
      sesiId: sesi.id,
      labId: sesi.labId,
      userId: GILANG_ID,
      prodiId: TIF_PRODI_ID,
      periodeId: sesi.periodeId!,
      jumlah: 1,
      offset: 60,
      divalidasi: true,
      divalidasiKaprodi: false,
    });
    await prisma.incentiveRate.create({
      data: {
        prodiId: TIF_PRODI_ID,
        mataKuliahId: null,
        periodeId: sesi.periodeId!,
        peran: "INSTRUKTUR",
        nominalPerPertemuan: 40000,
        scopeKey: `${MARKER}-sync:${TIF_PRODI_ID}:${sesi.periodeId}:INSTRUKTUR`,
      },
    });
    const materi = `${MARKER} 60`;

    await pilihPeriode(page, sesi.periodeId!);
    await login(page, "kaprodiTif");

    // Buka halaman insentif SEBELUM validasi: pertemuan ini belum muncul.
    await page.goto(`/insentif?mataKuliahId=${sesi.mataKuliahId}&tab=rekap`);
    await expect(page.locator("table").first()).toBeVisible();
    await expect(page.locator("table").first()).not.toContainText("Gilang Ramadhan");

    // Validasi pertemuan lewat rekap absensi kaprodi (membuang event sinkronisasi).
    await page.goto(`/attendance/rekap/${sesi.mataKuliahId}`);
    await expect(page.locator(".krec-class-card").first()).toBeVisible();
    await page.locator(".krec-class-card").filter({ hasText: `Kelas ${sesi.kelas}` }).first().click();
    await expect(page.locator(".ui-modal")).toBeVisible();
    const pertemuan = page.locator(".krec-session").filter({ hasText: materi });
    await pertemuan.getByRole("button", { name: /^Validasi pertemuan/ }).click();
    await expect(pertemuan).toContainText("Disetujui kaprodi");

    // Data sudah terverifikasi tersinkron di API. Kembali ke halaman insentif
    // lalu "Muat ulang" menampilkan pertemuan yang baru divalidasi kaprodi —
    // inilah alur "insentif sinkron dengan data pertemuan terbaru".
    await page.goto(`/insentif?mataKuliahId=${sesi.mataKuliahId}&tab=rekap`);
    await page.getByRole("button", { name: /muat ulang/i }).click();
    await expect(page.locator("table").first()).toContainText("Gilang Ramadhan", { timeout: 15000 });
    await expect(page.locator("table").first()).toContainText("40.000", { timeout: 15000 });
  });
});
