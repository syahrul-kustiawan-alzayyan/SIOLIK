import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("Jadwal Tambahan", () => {
  test("instruktur dapat mengajukan jadwal tambahan dan melihat daftarnya", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/jadwal-tambahan");
    await expect(page.locator("h1.page-title")).toContainText(/jadwal tambahan/i);

    // Buat ajukan jadwal tambahan
    await page.locator("#jt-matakuliah").fill("Praktikum Dasar Pemrograman");
    await page.locator("#jt-kelas").fill("E");
    await page.locator("#jt-lab").selectOption({ index: 1 });
    await page.locator("#jt-hari").selectOption("4");
    await page.locator("#jt-mulai").fill("08:00");
    await page.locator("#jt-selesai").fill("10:00");
    await page.locator("#jt-tanggal").fill("2026-12-17");
    await page.locator("#jt-keterangan").fill("Sesi tambahan untuk materi lanjutan E2E");

    await page.getByRole("button", { name: /kirim ajukan/i }).click();
    await expect(page.locator(".alert-success")).toBeVisible({ timeout: 10000 });
    await page.waitForFunction(
      () => document.querySelectorAll("table tbody tr").length > 0 &&
        Array.from(document.querySelectorAll("table tbody tr")).some(r => r.textContent.includes("Praktikum Dasar Pemrograman")),
      { timeout: 30000 }
    );

    // Tab filter status
    await expect(page.getByRole("button", { name: /semua/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /menunggu/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /disetujui/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /ditolak/i })).toBeVisible();

    // Tabel ajukan - kolom utama
    await expect(page.locator("table thead th")).toContainText(["Mata Kuliah", "Kelas", "Lab", "Status"]);
  });
});
