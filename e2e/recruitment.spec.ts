import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("Kelola data rekrutmen", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/recruitment");
    await page.getByRole("button", { name: "Kelola Lamaran" }).click();
    await expect(page.locator(".rec-period-card").first()).toBeVisible();
    await page.locator(".rec-period-card").first().click();
    await expect(page.locator("#rec-app-search")).toBeVisible();
  });

  test("kartu rekrutmen membuka data pelamar dan dapat kembali", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Data pelamar" })).toBeVisible();
    await expect(page.locator(".rec-detail-title")).toContainText(/praktikum/i);

    await page.getByRole("button", { name: "Kembali ke daftar" }).click();
    const cards = page.locator(".rec-period-card");
    await expect(cards.first()).toBeVisible();
    await expect(cards.first()).toContainText(/pelamar/i);

    await cards.first().click();
    await expect(page.locator("#rec-app-search")).toBeVisible();
    await expect(page.locator(".app-table-wrap tbody tr").first()).toBeVisible();
  });

  test("pencarian, filter status, dan reset menyusutkan antrean", async ({ page }) => {
    const firstRow = page.locator(".app-table-wrap tbody tr").filter({ hasText: /@/ }).first();
    await expect(firstRow).toBeVisible();
    const name = (await firstRow.locator(".app-applicant-name").innerText()).trim();
    const email = (await firstRow.locator(".app-applicant-email").innerText()).trim();
    expect(name).not.toBe("");
    expect(email).not.toBe("");

    // Email unik per pelamar, sedangkan nama demo seperti "Pelamar" dapat berulang.
    await page.locator("#rec-app-search").fill(email);
    await expect(page.locator(".app-table-wrap tbody tr")).toHaveCount(1);
    await expect(page.locator(".app-table-wrap tbody tr").first()).toContainText(name);

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.locator("#rec-app-search")).toHaveValue("");
    await expect(page.locator("#rec-app-status")).toHaveValue("SEMUA");

    await page.locator("#rec-app-status").selectOption("PROSES");
    const filtered = page.locator(".app-table-wrap tbody tr");
    expect(await filtered.count()).toBeGreaterThan(0);
    for (const row of await filtered.all()) {
      await expect(row).toContainText("Proses");
    }
    await page.getByRole("button", { name: "Reset" }).click();
  });

  test("detail pelamar menampilkan berkas tanpa meninggalkan halaman", async ({ page }) => {
    const firstRow = page.locator(".app-table-wrap tbody tr").first();
    await expect(firstRow).toBeVisible();
    await firstRow.getByRole("button", { name: "Detail" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog).toContainText(/berkas pelamar/i);
    await expect(dialog).toContainText(/motivasi/i);
    await expect(dialog).toContainText(/nim/i);
    await expect(dialog).toContainText(/surat lamaran/i);
    await expect(page).toHaveURL(/\/recruitment$/);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("keputusan lamaran membuka modal dengan konteks pelamar", async ({ page }) => {
    const firstRow = page.locator(".app-table-wrap tbody tr").first();
    await expect(firstRow).toBeVisible();
    await firstRow.getByRole("button", { name: "Ubah status" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/keputusan baru/i);
    await expect(dialog).toContainText(/status saat ini/i);
    await expect(dialog.locator("#as-status")).toBeVisible();
    await dialog.locator("#as-status").selectOption("DITOLAK");
    await expect(dialog.locator("#as-catatan")).toBeVisible();

    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("periode menampilkan kuota dan distribusi status kelompok", async ({ page }) => {
    await page.getByRole("button", { name: "Kelola Buka Rekrutmen" }).click();
    await expect(page.locator(".app-period-cell").first()).toBeVisible();
    await expect(page.locator(".app-period-quota").first()).toContainText(/diterima/i);
    await expect(page.locator(".app-period-quota").first()).toContainText(/menunggu/i);

    await page.getByRole("button", { name: "Kelola Lamaran" }).click();
    await expect(page.locator(".rec-period-card").first()).toBeVisible();
    await expect(page.locator(".rec-period-card").first()).toContainText(/proses/i);
  });

  test("modal dari baris bawah layar tidak menghilangkan sidebar", async ({ page }) => {
    // Pilih rekrutmen dengan pelamar terbanyak agar tabel cukup panjang.
    await page.getByRole("button", { name: "Kembali ke daftar" }).click();
    await page
      .locator(".rec-period-card")
      .filter({ hasText: /Pemrograman Web/i })
      .first()
      .click();
    await expect(page.locator("#rec-app-search")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const rail = page.locator(".rail");
    await expect(rail).toBeVisible();
    await page.locator('.app-table-wrap tbody tr button:has-text("Detail")').last().click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(rail).toBeVisible();
    await expect(page.locator(".topbar")).toBeVisible();
    expect((await rail.boundingBox())?.y ?? -1).toBeLessThan(2);

    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
    // Amankan posisi setelah klik baris: Playwright dapat menggulir halaman
    // untuk membawa tombol ke viewport sebelum modal sempat mengunci scroll.
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);
    await page.mouse.move(8, 8);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(rail).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  });
});
