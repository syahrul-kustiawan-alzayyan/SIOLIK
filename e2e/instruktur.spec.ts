import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login, logout } from "./helpers";

test.describe("Dasbor instruktur", () => {
  test("instruktur langsung masuk ke dasbor khusus dan menu manajemen disembunyikan", async ({ page }) => {
    await login(page, "instruktur");

    await expect(page).toHaveURL(/\/instruktur/);
    await expect(page.getByRole("heading", { name: "Selamat datang", exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Jadwal mengajar hari ini" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Aksi cepat" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mata kuliah yang Anda ampu" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Riwayat sesi absensi" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Peta lab hari ini" })).toBeVisible();
    await expect(page.locator(".ops-strip .ops-stat")).toHaveCount(4);
    await expect(page.getByRole("heading", { name: "Fokus mengajar hari ini" })).toBeVisible();
    // Sidebar instruktur dibagi per section navigasi.
    await expect(page.locator(".rail-section")).toHaveCount(5);
    await expect(page.locator(".rail-section").first()).toContainText("Dasbor");
    await expect(page.locator(".rail-section").nth(1)).toContainText("Jadwal & Kelas");
    await expect(page.locator(".rail-section").nth(2)).toContainText("Absensi");
    await expect(page.locator(".rail-section").nth(3)).toContainText("Mata Kuliah");
    await expect(page.locator(".rail-section").last()).toContainText("Menu Instruktur");
    // Pemilih periode disembunyikan untuk instruktur; periode mengikuti server.
    await expect(page.locator(".rail-period")).toHaveCount(0);

    await expect(page.locator('.rail-link[href="/instruktur"]')).toContainText("Dasbor Instruktur");
    await expect(page.locator('.rail-link[href="/instruktur/matakuliah"]')).toContainText("Mata Kuliah Saya");
    await expect(page.locator('.rail-link[href="/labs"]')).toHaveCount(0);
    await expect(page.locator('.rail-link[href="/inventory"]')).toHaveCount(0);
    await expect(page.locator('.rail-link[href="/staff"]')).toHaveCount(0);
    await expect(page.locator('.rail-link[href="/recruitment"]')).toHaveCount(0);
    await expect(page.locator('.rail-link[href="/bookings"]')).toHaveCount(0);
    await expect(page.locator('.rail-link[href="/issues"]')).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await logout(page);
  });

  test("halaman mata kuliah instruktur menampilkan kartu mata kuliah yang dapat dicari", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/instruktur/matakuliah");

    await expect(page.getByRole("heading", { name: "Mata kuliah saya" })).toBeVisible();
    // Kartu baru muncul setelah data selesai dimuat.
    await expect(page.locator(".imk-card").first()).toBeVisible();
    await expect(page.locator(".ops-strip .ops-stat")).toHaveCount(4);
    await expect(page.locator(".instr-toolbar .instr-toolbar-count")).toContainText("Menampilkan");
    await expect(page.getByRole("tab", { name: /^Instruktur/ })).toHaveCount(0);
    await expect(page.locator(".staff-role-table")).toHaveCount(0);

    // Setiap mata kuliah tampil sebagai kartu berisi kelas, tim, dan kehadiran.
    await expect(page.locator(".imk-kode").first()).toContainText(/\S/);
    await expect(page.locator(".imk-name").first()).toContainText(/\S/);
    await expect(page.locator(".imk-label").first()).toContainText(/kelas/i);

    // Menekan kartu membuka detail mata kuliah: jadwal, tim pengajar, riwayat sesi.
    await page.locator(".imk-card").first().click();
    const detail = page.getByRole("dialog");
    await expect(detail).toBeVisible();
    await expect(detail.locator(".imd-stat")).toHaveCount(4);
    await expect(detail.locator(".imd-title", { hasText: /jadwal kelas/i })).toBeVisible();
    await expect(detail.locator(".imd-title", { hasText: /tim pengajar/i })).toBeVisible();
    await expect(detail.locator(".imd-title", { hasText: /riwayat sesi/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);

    await page.locator("#mk-search").fill("tidak-ada-mata-kuliah-ini");
    await expect(page.locator(".empty-title")).toHaveText("Tidak ada hasil");
    await page.getByRole("button", { name: "Hapus pencarian" }).click();
    await expect(page.locator(".imk-card").first()).toBeVisible();

    // Instruktur tidak memakai pemilih periode di sidebar.
    await expect(page.locator(".rail-period")).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await logout(page);
  });

  test("instruktur dialihkan dari kendala dan dasbor umum", async ({ page }) => {
    await login(page, "instruktur");

    for (const path of ["/issues", "/dashboard"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/instruktur\?denied=1/);
    }

    await logout(page);
  });

  test("pengguna non-instruktur dialihkan dari dasbor instruktur", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/instruktur");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);
    await logout(page);
  });
});

