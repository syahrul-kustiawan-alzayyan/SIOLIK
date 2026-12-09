import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login, logout, type Role } from "./helpers";

const CASES: Array<{ role: Role; path: RegExp; label: string }> = [
  { role: "admin", path: /\/dashboard/, label: "admin" },
  { role: "mahasiswa", path: /\/dashboard/, label: "mahasiswa" },
  { role: "koordinator", path: /\/koordinator/, label: "koordinator" },
  { role: "instruktur", path: /\/instruktur/, label: "instruktur" },
];

for (const item of CASES) {
  test(`dasbor ${item.label} menampilkan diagram yang dapat dibaca`, async ({ page }) => {
    await login(page, item.role);
    await expect(page).toHaveURL(item.path);

    const charts = page.locator('.chart-grid [role="img"][aria-label]');
    await expect(charts.first()).toBeVisible();
    expect(await charts.count()).toBeGreaterThan(0);

    const labels = await charts.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label") || ""),
    );
    expect(labels.every((label) => label.trim().length > 0)).toBeTruthy();
    expect(labels.some((label) => /:/.test(label))).toBeTruthy();

    await assertNoHorizontalOverflow(page);
    await logout(page);
  });
}

test("chart menampilkan empty state saat data kosong", async ({ page }) => {
  await login(page, "admin");

  await page.route("**/reports/dashboard**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/reports/weekly**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/bookings**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/issues**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );

  await page.reload();
  await expect(page.locator("h1.page-title")).toBeVisible();
  await expect(page.locator(".chart-grid .chart-empty").first()).toBeVisible();
  await expect(page.locator(".chart-grid .chart-empty").nth(1)).toBeVisible();
});

test("error state chart menyediakan tombol retry", async ({ page }) => {
  await login(page, "admin");

  await page.route("**/reports/today**", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"gagal"}' }),
  );
  await page.reload();

  const alert = page.getByRole("alert").filter({ hasText: "Gagal memuat data dasbor" });
  await expect(alert).toBeVisible();
  const retry = alert.getByRole("button", { name: /Coba lagi/ });
  await expect(retry).toBeVisible();

  await page.unroute("**/reports/today**");
  await retry.click();
  await expect(page.locator('.chart-grid [role="img"][aria-label]').first()).toBeVisible();
});
