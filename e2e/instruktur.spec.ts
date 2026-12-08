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
    await expect(page.locator(".rail-section")).toContainText("Menu Instruktur");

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

  test("halaman mata kuliah instruktur memakai panel data yang dapat dicari", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/instruktur/matakuliah");

    await expect(page.getByRole("heading", { name: "Mata kuliah saya" })).toBeVisible();
    await expect(page.locator(".ops-strip .ops-stat")).toHaveCount(4);
    await expect(page.locator(".instr-toolbar-count")).toContainText("Menampilkan");
    const tabInstruktur = page.getByRole("tab", { name: /^Instruktur/ });
    const tabAsisten = page.getByRole("tab", { name: /^Asisten Dosen/ });

    await expect(page.locator(".staff-role-table").first()).toBeVisible();
    await expect(tabInstruktur).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Instruktur", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Asisten Dosen", exact: true })).toHaveCount(0);

    // Menu tab menampilkan data per peran, bukan dua tabel sekaligus.
    await tabAsisten.click();
    await expect(tabAsisten).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Asisten Dosen", exact: true })).toBeVisible();
    await expect(page.locator(".staff-person-nim-cell").first()).toBeVisible();
    await tabInstruktur.click();
    await expect(page.getByRole("heading", { name: "Instruktur", exact: true })).toBeVisible();

    await page.locator("#mk-search").fill("tidak-ada-mata-kuliah-ini");
    await expect(page.locator(".empty-title")).toHaveText("Tidak ada hasil");
    await page.getByRole("button", { name: "Hapus pencarian" }).click();
    await expect(page.locator(".staff-role-table").first()).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await logout(page);
  });

  test("instruktur dialihkan dari peminjaman, kendala, dan dasbor umum", async ({ page }) => {
    await login(page, "instruktur");

    for (const path of ["/bookings", "/issues", "/dashboard"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/instruktur\?denied=1/);
    }

    await logout(page);
  });

  test("pengguna non-instruktur dialihkan dari dasbor instruktur", async ({ page }) => {
    await login(page, "mahasiswa");
    await page.goto("/instruktur");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);
    await logout(page);
  });
});
