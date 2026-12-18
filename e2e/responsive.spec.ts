import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, login, pngFile } from "./helpers";

test.describe("Tampilan responsif", () => {
  test("landing page muat di layar ponsel", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Laboratorium Ilmu Komputer Institut Teknologi Garut/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("formulir login tetap terbaca di layar ponsel", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("navigasi ponsel memakai tombol menu tanpa menu bawah", async ({ page }) => {
    await login(page, "koordinator");
    // Menu bawah sudah dihapus: navigasi ponsel hanya lewat drawer sidebar.
    await expect(page.locator(".mobile-nav")).toHaveCount(0);
    const rail = page.locator(".rail");
    const railBox = await rail.boundingBox();
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(0);
    await assertNoHorizontalOverflow(page);

    const menuBtn = page.getByRole("button", { name: "Buka navigasi" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(rail).toHaveClass(/is-mobile-open/);
    await rail.getByRole("link", { name: "Jadwal", exact: true }).click();
    await expect(page).toHaveURL(/\/schedules/);
    await expect(page.locator("h1.page-title")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("sidebar dapat dibuka dan ditutup dari tombol menu di ponsel", async ({ page }) => {
    await login(page, "admin");
    // Preferensi lebar/sempit dari desktop tidak boleh membuat rail muncul
    // sendiri dan menutupi tombol menu.
    await page.addInitScript(() => window.localStorage.setItem("labops.rail", "open"));
    await page.goto("/dashboard");
    await expect(page.locator("h1.page-title")).toBeVisible();

    const rail = page.locator(".rail");
    const railOff = await rail.boundingBox();
    expect(railOff!.x + railOff!.width, "rail harus tertutup di luar layar").toBeLessThanOrEqual(0);

    const menuBtn = page.getByRole("button", { name: "Buka navigasi" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();

    // Drawer terbuka penuh dengan label menu yang terbaca.
    await expect(rail).toHaveClass(/is-mobile-open/);
    // Tunggu animasi slide selesai sebelum mengukur posisi.
    await expect.poll(async () => (await rail.boundingBox())!.x, { timeout: 5000 }).toBe(0);
    const openBox = await rail.boundingBox();
    expect(openBox!.width).toBeGreaterThan(180);
    await expect(page.locator(".rail.is-mobile-open .rail-close")).toBeVisible();
    await expect(rail.getByRole("link", { name: "Pengguna" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Memilih menu menutup drawer dan pindah halaman.
    await rail.getByRole("link", { name: "Pengguna" }).click();
    await expect(page).toHaveURL(/\/users/);
    await expect
      .poll(async () => {
        const box = await rail.boundingBox();
        return (box?.x ?? 0) + (box?.width ?? 0);
      }, { timeout: 5000 })
      .toBeLessThanOrEqual(0);

    // Bisa juga ditutup lewat tombol Tutup di dalam drawer.
    await page.getByRole("button", { name: "Buka navigasi" }).click();
    await expect(rail).toHaveClass(/is-mobile-open/);
    await page.locator(".rail-close").click();
    await expect(rail).not.toHaveClass(/is-mobile-open/);
    await expect
      .poll(async () => {
        const box = await rail.boundingBox();
        return (box?.x ?? 0) + (box?.width ?? 0);
      }, { timeout: 5000 })
      .toBeLessThanOrEqual(0);
  });

  test("tabel data dapat digulir tanpa melebarkan halaman", async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/issues");
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const wrap = page.locator(".table-wrap").first();
    await expect(wrap).toBeVisible();
    const overflowX = await wrap.evaluate((el) => getComputedStyle(el).overflowX);
    expect(["auto", "scroll"]).toContain(overflowX);
  });

  test("halaman kelas absensi instruktur tetap satu kolom di ponsel", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator(".class-card").first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await Promise.all([
      page.waitForURL(/\/attendance\/class\//),
      page.locator(".class-card").first().click(),
    ]);
    await expect(page.locator(".class-session-cta")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const columns = await page
      .locator(".class-workspace")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(columns.trim().split(/\s+/), "formulir dan riwayat harus satu kolom").toHaveLength(1);
  });

  test("kartu tarif transportasi insentif muat di ponsel", async ({ page }) => {
    await login(page, "kaprodiTif");
    await page.goto("/insentif");
    const kartuTransport = page.locator(".insentif-rate-card-transport");
    await expect(kartuTransport).toBeVisible();
    await expect(page.locator("#rate-transport-INSTRUKTUR")).toBeVisible();
    const box = await kartuTransport.boundingBox();
    const viewport = page.viewportSize();
    expect(box, "kartu transport harus terukur").toBeTruthy();
    expect(box!.width).toBeLessThanOrEqual(viewport!.width);
    await assertNoHorizontalOverflow(page);
  });

  test("formulir galeri foto lab muat di ponsel", async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/labs");
    await page.getByRole("button", { name: "Tambah lab" }).click();
    await expect(page.locator(".lab-photo-field")).toBeVisible();

    await page
      .locator("#lab-foto")
      .setInputFiles([pngFile("mobile-a.png"), pngFile("mobile-b.png")]);
    const items = page.locator(".lab-photo-item");
    await expect(items).toHaveCount(2);

    const viewport = page.viewportSize();
    const first = await items.first().boundingBox();
    expect(first!.width).toBeLessThanOrEqual(viewport!.width / 2);
    const columns = await page
      .locator(".lab-photo-grid")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(columns.trim().split(/\s+/), "dua foto berdampingan di ponsel").toHaveLength(2);
    await assertNoHorizontalOverflow(page);
  });

  test("kartu ringkasan dan formulir dua kolom tidak bertumpuk", async ({ page }) => {
    await login(page, "koordinator");

    // Tunggu skeleton KPI berganti menjadi kartu berisi nilai sebelum diukur.
    await expect(page.locator(".ops-strip .ops-stat-value").first()).toBeVisible();
    const stats = page.locator(".ops-stat");
    await expect(stats.first()).toBeVisible();
    const positions = await stats.first().evaluate((el) => {
      const value = el.querySelector(".ops-stat-value");
      const note = el.querySelector(".ops-stat-note");
      if (!value || !note) return null;
      const v = value.getBoundingClientRect();
      const n = note.getBoundingClientRect();
      return { valueBottom: v.bottom, noteTop: n.top };
    });
    expect(positions, "setiap kartu harus punya nilai dan keterangan").not.toBeNull();
    expect(positions!.noteTop, "keterangan harus berada di bawah nilai").toBeGreaterThanOrEqual(
      positions!.valueBottom - 1,
    );

    await page.goto("/bookings");
    const columns = await page
      .locator(".split")
      .first()
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(columns.trim().split(/\s+/), "formulir harus satu kolom di ponsel").toHaveLength(1);
    await assertNoHorizontalOverflow(page);
  });
});
