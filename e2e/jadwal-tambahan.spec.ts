import { expect, test } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";

/**
 * Muat DATABASE_URL dari .env proyek agar PrismaClient bisa terhubung langsung
 * ke DB saat pembersihan data uji.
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

const prisma = new PrismaClient();
/** Lab bebas jadwal rutin, dipakai agar slot ajukan tidak bentrok. */
const LAB_BEBAS = "D-II-02";
/** Tanggal Minggu mendatang (minimal sepekan lagi) agar validasi tanggal API tidak kedaluwarsa. */
const TANGGAL_UJI = (() => {
  const hariIni = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const tanggal = new Date(`${hariIni}T00:00:00.000Z`);
  let tambahHari = (7 - tanggal.getUTCDay()) % 7;
  if (tambahHari < 7) tambahHari += 7;
  tanggal.setUTCDate(tanggal.getUTCDate() + tambahHari);
  return tanggal.toISOString().slice(0, 10);
})();

/** Bersihkan sisa data uji: ajukan E2E dan jadwal sekali pakai di lab bebas. */
async function bersihkanDataUji() {
  await prisma.jadwalTambahan.deleteMany({
    where: { pertemuanKe: 99, keterangan: { contains: "E2E" } },
  });
  const lab = await prisma.lab.findFirst({ where: { kode: LAB_BEBAS }, select: { id: true } });
  if (lab) {
    // Lab ini tidak memiliki jadwal seed, jadi semua jadwal di dalamnya berasal dari uji.
    await prisma.schedule.deleteMany({
      where: { labId: lab.id, jenis: "KEGIATAN_KHUSUS" },
    });
  }
}

test.describe("Jadwal Tambahan", () => {
  test.beforeEach(async () => {
    await bersihkanDataUji();
  });

  test.afterEach(async () => {
    await bersihkanDataUji();
  });
  test("form ajukan wajib tanggal & pertemuan, tanpa pilihan hari", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);
    await page.locator(".class-course-group").first().waitFor({ timeout: 15000 });

    // Buka kelas pertama pada grup mata kuliah pertama.
    await page.locator(".class-course-group").first().locator(".class-card-badge").first().click();
    await page.waitForURL(/\/attendance\/class\//);
    await expect(page.locator(".class-session-cta")).toBeVisible();

    // Tombol ajukan jadwal tambahan berada di bawah tombol buat sesi absensi.
    await expect(page.getByRole("link", { name: /buat sesi absensi/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /ajukan jadwal tambahan/i })).toBeVisible();

    // Buka modal: mata kuliah & kelas terisi otomatis dan tidak bisa diubah.
    await page.getByRole("button", { name: /ajukan jadwal tambahan/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await expect(dialog).toContainText("Ajukan jadwal tambahan");

    const mk = dialog.locator("input[readonly]").nth(0);
    const kelasField = dialog.locator("input[readonly]").nth(1);
    await expect(mk).toHaveAttribute("readonly", "");
    await expect(kelasField).toHaveAttribute("readonly", "");
    await expect(kelasField).not.toHaveValue("");

    // Tidak ada pilihan hari; hari diturunkan dari tanggal.
    await expect(dialog.locator("select#jt-hari-modal")).toHaveCount(0);

    // Tanggal & pertemuan wajib diisi.
    await expect(dialog.locator("#jt-tanggal-modal")).toHaveAttribute("required", "");
    await expect(dialog.locator("#jt-pertemuan-modal")).toHaveAttribute("required", "");

    // Kirim tanpa tanggal/pertemuan -> form tertahan (validasi native), modal tetap
    // terbuka dan tidak ada permintaan yang dikirim ke server.
    await dialog.locator("#jt-lab-modal").selectOption({ index: 1 });
    let terkirim = false;
    page.on("request", (r) => {
      if (r.url().includes("/jadwal-tambahan") && r.method() === "POST") terkirim = true;
    });
    await dialog.getByRole("button", { name: /kirim ajukan/i }).click();
    await page.waitForTimeout(700);
    await expect(dialog).toBeVisible();
    expect(terkirim).toBe(false);

    // Isi lengkap lalu kirim. Lab D-II-02 dipilih karena tidak memiliki jadwal
    // rutin sehingga slot tidak bentrok.
    const opsiLab = await dialog.locator("#jt-lab-modal option").allTextContents();
    const labBebas = opsiLab.findIndex((t) => t.startsWith("D-II-02"));
    expect(labBebas).toBeGreaterThan(0);
    await dialog.locator("#jt-lab-modal").selectOption({ index: labBebas });
    await dialog.locator("#jt-tanggal-modal").fill(TANGGAL_UJI);
    await dialog.locator("#jt-pertemuan-modal").fill("99");
    await dialog.locator("#jt-keterangan-modal").fill("Ajukan jadwal tambahan E2E");

    const post = page.waitForResponse(
      (r) => r.url().includes("/jadwal-tambahan") && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: /kirim ajukan/i }).click();
    await post;
    await expect(page.locator(".alert-success")).toBeVisible({ timeout: 15000 });
    await expect(dialog).not.toBeVisible({ timeout: 15000 });
  });

  test("koordinator menyetujui ajukan dan jadwal sekali pakai dibuat", async ({ page }) => {
    // 1. Instruktur mengajukan dari halaman kelas absensi.
    await login(page, "instruktur");
    await page.goto("/attendance");
    await page.locator(".class-course-group").first().waitFor({ timeout: 15000 });
    await page.locator(".class-course-group").first().locator(".class-card-badge").first().click();
    await page.waitForURL(/\/attendance\/class\//);

    await page.getByRole("button", { name: /ajukan jadwal tambahan/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 15000 });
    const opsiLab = await dialog.locator("#jt-lab-modal option").allTextContents();
    const labBebas = opsiLab.findIndex((t) => t.startsWith("D-II-02"));
    expect(labBebas).toBeGreaterThan(0);
    await dialog.locator("#jt-lab-modal").selectOption({ index: labBebas });
    await dialog.locator("#jt-tanggal-modal").fill(TANGGAL_UJI);
    await dialog.locator("#jt-pertemuan-modal").fill("99");
    await dialog.locator("#jt-keterangan-modal").fill("Ajukan sekali pakai E2E");

    const post = page.waitForResponse(
      (r) => r.url().includes("/jadwal-tambahan") && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: /kirim ajukan/i }).click();
    await post;
    await expect(page.locator(".alert-success")).toBeVisible({ timeout: 15000 });

    // 2. Koordinator menyetujui ajukan tersebut.
    await login(page, "koordinator");
    await page.goto("/jadwal-tambahan");
    await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 20000 });

    const labelTanggal = await page.evaluate(
      (iso) => new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short" }),
      TANGGAL_UJI,
    );
    const row = page.locator("table tbody tr").filter({ hasText: labelTanggal }).first();
    await expect(row).toBeVisible({ timeout: 15000 });

    const approve = page.waitForResponse((r) =>
      r.url().includes("/jadwal-tambahan/") &&
      r.url().includes("/setujui") &&
      r.request().method() === "PATCH",
    );
    await row.getByRole("button", { name: /setujui/i }).click();
    const confirmDialog = page.getByRole("dialog");
    await confirmDialog.waitFor({ timeout: 10000 });
    await confirmDialog.getByRole("button", { name: /setujui/i }).click();
    const approveRes = await approve;
    expect(approveRes.status()).toBe(200);

    await expect(page.locator(".alert-success")).toBeVisible({ timeout: 15000 });
    await expect(
      page.locator("table tbody tr").filter({ hasText: "Disetujui" }).first(),
    ).toBeVisible({ timeout: 20000 });
  });
});