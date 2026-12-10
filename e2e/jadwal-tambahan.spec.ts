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

  test("instruktur mengajukan jadwal tambahan dari halaman kelas absensi", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);
    await page.locator(".class-course-group").first().waitFor({ timeout: 15000 });

    // Buka kelas pertama pada grup mata kuliah pertama.
    await page.locator(".class-course-group").first().locator(".class-card-badge").first().click();
    await page.waitForURL(/\/attendance\/class\//);
    await expect(page.locator(".class-session-cta")).toBeVisible();

    // Tombol ajukan jadwal tambahan berada di bawah tombol buat sesi absensi.
    const sesiBtn = page.getByRole("link", { name: /buat sesi absensi/i });
    const jtBtn = page.getByRole("button", { name: /ajukan jadwal tambahan/i });
    await expect(sesiBtn).toBeVisible();
    await expect(jtBtn).toBeVisible();

    // Buka modal: mata kuliah dan kelas terisi otomatis dari kelas yang dibuka.
    await jtBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await expect(dialog).toContainText("Ajukan jadwal tambahan");
    await expect(dialog).toContainText("Praktikum Dasar Pemrograman");
    const kelasAwal = new URL(page.url()).pathname.split("/").pop();
    await expect(dialog.locator("#jt-matakuliah, input[readonly]").first()).not.toHaveValue("");

    // Isi sisa form lalu kirim.
    await dialog.locator("#jt-lab-modal").selectOption({ index: 1 });
    await dialog.locator("#jt-hari-modal").selectOption("4");
    await dialog.locator("#jt-keterangan-modal").fill("Ajukan jadwal tambahan dari halaman kelas E2E");
    await dialog.getByRole("button", { name: /kirim ajukan/i }).click();

    // Modal tertutup dan pesan sukses tampil setelah ajukan dikirim.
    await expect(dialog).not.toBeVisible({ timeout: 15000 });
    await expect(page.locator(".alert-success")).toBeVisible({ timeout: 15000 });
    expect(kelasAwal).toBeTruthy();

    // Ajukan tercatat: ada baris dengan mata kuliah & kelas yang sama.
    await page.goto("/jadwal-tambahan");
    await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 20000 });
    await expect(
      page
        .locator("table tbody tr")
        .filter({ has: page.getByText("Praktikum Dasar Pemrograman", { exact: true }) })
        .filter({ has: page.locator(`td:nth-child(2):text-is("${kelasAwal}")`) })
        .first(),
    ).toBeVisible();
  });
});
