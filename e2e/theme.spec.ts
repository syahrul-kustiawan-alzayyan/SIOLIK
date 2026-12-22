import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login, logout } from "./helpers";

test.describe("Tema SIOLIK", () => {
  test("halaman publik memakai identitas SIOLIK", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByText("SIOLIK").first()).toBeVisible();
    await expect(page.locator('img[src*="siolik-full"]')).toHaveCount(0);
    // Logo SIOLIK Digital Orbit dipakai di navigasi dan footer.
    const logo = page.locator('img[src*="SIOLIK%20Digital%20Orbit%20Logo"]');
    await expect(logo).toHaveCount(2);
    await expect(logo.first()).toBeVisible();
    await expect(page.getByText("LabOps", { exact: true })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("halaman login memakai logo lengkap dan judul SIOLIK", async ({ page }) => {
    await page.goto("/login");

    await expect(page.getByRole("heading", { name: "Masuk ke SIOLIK" })).toBeVisible();
    await expect(page.locator(".login-card-symbol img")).toBeVisible();
    await expect(page.getByText("LabOps", { exact: true })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("manifest dan metadata memakai nama SIOLIK", async ({ page }) => {
    const manifest = await page.request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBeTruthy();
    const data = await manifest.json();
    expect(data.name).toContain("SIOLIK");
    expect(data.short_name).toBe("SIOLIK");
    expect(data.theme_color).toBe("#071F4D");
    expect(data.icons.some((icon: any) => icon.purpose === "maskable")).toBeTruthy();
  });

  test("rail aplikasi memakai ikon saat sempit dan logo penuh saat lebar", async ({ page }) => {
    await login(page, "admin");

    await expect(page.locator(".rail-brand")).toHaveAttribute("aria-label", "SIOLIK - Beranda");
    await expect(page.locator(".rail-brand img")).toHaveAttribute("src", /siolik-icon/);
    await expect(page.locator(".rail-brand-name")).toHaveCount(0);
    // Topbar tidak lagi memuat logo; navigasi/identitas cukup lewat rail.
    await expect(page.locator(".topbar-brand")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Profil saya" })).toBeVisible();

    await page.getByRole("button", { name: "Lebarkan navigasi" }).click();
    await expect(page.locator(".rail-brand img")).toHaveAttribute("src", /siolik-full/);
    await page.waitForFunction(() => {
      const img = document.querySelector(".rail-brand img") as HTMLImageElement | null;
      return !!img?.complete && img.naturalWidth > 0;
    });
    const logo = await page.locator(".rail-brand img").evaluate((img: HTMLImageElement) => ({
      ratio: img.naturalWidth / img.naturalHeight,
      height: img.getBoundingClientRect().height,
    }));
    expect(logo.ratio).toBeGreaterThan(1);
    expect(logo.height).toBeGreaterThan(45);
    await expect(page.locator(".rail-brand")).not.toContainText("SIOLIK");
    await logout(page);
  });

  test("tampilan tetap rapi pada lebar 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await assertNoHorizontalOverflow(page);

    await login(page, "admin");
    await assertNoHorizontalOverflow(page);
  });
});
