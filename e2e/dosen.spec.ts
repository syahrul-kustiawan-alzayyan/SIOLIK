import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login } from "./helpers";

test.describe("Menu instruktur", () => {
  test("admin dapat menelusuri, mencari, dan mengekspor data instruktur", async ({ page }) => {
    await login(page, "admin");

    // Sidebar admin sengaja ringkas (admin system), jadi halaman instruktur
    // dibuka lewat URL langsung; koordinator/kaprodi yang memakai tautan rail.
    await page.goto("/dosen");
    await expect(page).toHaveURL(/\/dosen$/);
    await expect(page.locator("h1.page-title")).toHaveText("Instruktur");
    await expect(page.locator(".ops-stat-value").first()).not.toHaveText("0");

    // Lingkungan admin tidak dibatasi prodi.
    await expect(page.locator(".alert-info")).toHaveCount(0);
    await expect(page.locator("#dosen-filter-prodi")).toBeVisible();

    const rows = page.locator("table.dosen-table tbody tr");
    const total = await rows.count();
    expect(total, "daftar instruktur harus terisi").toBeGreaterThan(0);
    // Akun kaprodi tidak dihitung sebagai instruktur.
    await expect(page.locator("table.dosen-table tbody")).not.toContainText("Kepala Prodi");
    await assertNoHorizontalOverflow(page);

    // Pencarian menyaring berdasarkan nama/email/prodi/mata kuliah.
    await page.fill("#dosen-search", "Gilang Ramadhan");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Gilang Ramadhan");
    // Nama mata kuliah tampil lengkap; kode hanya menjadi metadata pendukung.
    await expect(rows.first().locator(".dosen-course-name").first()).toHaveText(
      "Praktikum Dasar Pemrograman",
    );
    await expect(rows.first().locator(".dosen-course-code").first()).toHaveText("DP");

    // Detail menampilkan profil dan mata kuliah yang diampu.
    await rows.first().getByRole("button", { name: /lihat detail/i }).click();
    const modal = page.locator(".ui-modal");
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("Profil instruktur");
    await expect(modal).toContainText("Mata kuliah yang diampu");
    await expect(modal.locator(".dosen-detail-course-title").first()).toHaveText(
      "Praktikum Dasar Pemrograman",
    );
    await expect(modal.locator(".dosen-detail-section-note")).toContainText("mata kuliah");
    await assertNoHorizontalOverflow(page);
    await modal.locator(".ui-modal-footer button").click();
    await expect(modal).toHaveCount(0);

    await page.fill("#dosen-search", "");
    await expect(rows).toHaveCount(total);

    // Instruktur lintas prodi hanya menampilkan satu prodi. Saat filter prodi
    // aktif, prodi yang ditampilkan mengikuti filter tersebut.
    const chipCounts = await page
      .locator('table.dosen-table tbody td[data-label="Program studi"]')
      .evaluateAll((cells) => cells.map((cell) => cell.querySelectorAll(".badge").length));
    for (const count of chipCounts) expect(count).toBeLessThanOrEqual(1);

    await page.selectOption("#dosen-filter-prodi", { label: "Sistem Informasi" });
    const filteredProdi = await page
      .locator('table.dosen-table tbody td[data-label="Program studi"]')
      .allInnerTexts();
    expect(filteredProdi.length).toBeGreaterThan(0);
    for (const text of filteredProdi) expect(text).toContain("Sistem Informasi");
    await page.selectOption("#dosen-filter-prodi", "");

    // Ekspor Excel mengikuti hasil filter yang sedang tampil.
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /export excel/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("instruktur-lab.xlsx");

    // Tampilan ponsel tidak melebar keluar viewport dan tabel berubah menjadi kartu.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".dosen-table thead")).toBeHidden();
    await expect(page.locator(".dosen-table tbody tr").first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("kaprodi hanya melihat instruktur pada prodinya", async ({ page }) => {
    await login(page, "kaprodiTif");

    await page.locator('.rail-link[href="/dosen"]').click();
    await expect(page).toHaveURL(/\/dosen$/);
    await expect(page.locator(".alert-info")).toContainText("Teknik Informatika");

    // Filter prodi disembunyikan karena lingkup sudah terkunci.
    await expect(page.locator("#dosen-filter-prodi")).toHaveCount(0);

    const rows = page.locator("table.dosen-table tbody tr");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(0);
    await expect(page.locator("table.dosen-table tbody")).not.toContainText("Kepala Prodi");

    // Setiap instruktur yang tampil harus terhubung dengan prodi kaprodi.
    // Instruktur lintas prodi tetap boleh tampil selama salah satu prodinya cocok.
    const prodiCells = await rows.locator("td:nth-child(2)").allInnerTexts();
    for (const cell of prodiCells) {
      expect(cell).toContain("Teknik Informatika");
    }

    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
  });

  test("pengguna tanpa kewenangan dialihkan dari halaman instruktur", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/dosen");
    await expect(page).toHaveURL(/\/instruktur\?denied=1/);
  });
});
