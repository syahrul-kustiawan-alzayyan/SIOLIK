import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("Kontrol akses berbasis peran", () => {
  test("kaprodi dialihkan dari halaman pengguna", async ({ page }) => {
    await login(page, "kaprodiTif");
    await page.goto("/users");
    await expect(page).toHaveURL(/\/kaprodi\?denied=1/);
    await expect(page.locator("h1.page-title")).toContainText(/selamat datang/i);
  });

  test("koordinator tidak dapat membuka laporan internal", async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/reports");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);
  });

  test("koordinator ditolak dari jejak audit dan manajemen pengguna", async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/audit");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);

    await page.goto("/users");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);
  });

  test("kaprodi dapat membuka rekap absensi tetapi tidak admin absensi maupun manajemen pengguna", async ({ page }) => {
    await login(page, "kaprodiTif");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi/i);

    await page.goto("/attendance/admin");
    await expect(page).toHaveURL(/\/kaprodi\?denied=1/);

    await page.goto("/users");
    await expect(page).toHaveURL(/\/kaprodi\?denied=1/);
  });

  test("admin dapat mengelola pengguna", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/users");
    await expect(page.locator("h1.page-title")).toContainText(/pengguna/i);
    await expect(page.getByRole("button", { name: /tambah pengguna/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
  });
});
