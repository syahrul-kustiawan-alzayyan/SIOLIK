import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login, logout, type Role } from "./helpers";

const CASES: Array<{ role: Role; path: RegExp; label: string; expectChart: boolean }> = [
  { role: "admin", path: /\/dashboard/, label: "admin", expectChart: false },
  { role: "mahasiswa", path: /\/dashboard/, label: "mahasiswa", expectChart: false },
  { role: "koordinator", path: /\/koordinator/, label: "koordinator", expectChart: true },
  { role: "instruktur", path: /\/instruktur/, label: "instruktur", expectChart: true },
];

for (const item of CASES) {
  test(`dasbor ${item.label} menampilkan diagram yang dapat dibaca`, async ({ page }) => {
    await login(page, item.role);
    await expect(page).toHaveURL(item.path);

    const charts = page.locator('.chart-grid [role="img"][aria-label]');
    if (item.expectChart) {
      await expect(charts.first()).toBeVisible();
      expect(await charts.count()).toBeGreaterThan(0);

      const labels = await charts.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label") || ""),
      );
      expect(labels.every((label) => label.trim().length > 0)).toBeTruthy();
      expect(labels.some((label) => /:/.test(label))).toBeTruthy();
    } else {
      // Dasbor umum (admin/mahasiswa) tidak menampilkan diagram; hanya statistik dan tabel.
      await expect(charts).toHaveCount(0);
    }

    await assertNoHorizontalOverflow(page);
    await logout(page);
  });
}

test("chart menampilkan empty state saat data kosong", async ({ page }) => {
  await login(page, "koordinator");

  await page.route("**/reports/dashboard**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/recruitment/applications**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/bookings**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );

  await page.goto("/koordinator");
  await expect(page.locator("h1.page-title")).toBeVisible();
  // Dengan data kosong, diagram status peminjaman dan lamaran menampilkan empty state.
  const chartEmpty = page.locator(".chart-grid .chart-empty");
  await expect(chartEmpty.first()).toBeVisible();
});

test("error state chart menyediakan tombol retry", async ({ page }) => {
  await login(page, "koordinator");

  await page.route("**/reports/today**", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"gagal"}' }),
  );
  await page.goto("/koordinator");

  // Kesalahan memuat laporan harian memicu alert dengan tombol "Coba lagi".
  const alert = page.getByRole("alert").filter({ hasText: /Tidak dapat memuat|gagal/i });
  await expect(alert).toBeVisible();
  const retry = alert.getByRole("button", { name: /Coba lagi/i });
  await expect(retry).toBeVisible();

  await page.unroute("**/reports/today**");
  await retry.click();
  await expect(page.locator('.chart-grid [role="img"][aria-label]').first()).toBeVisible();
});
