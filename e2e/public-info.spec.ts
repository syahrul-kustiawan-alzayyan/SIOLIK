import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, futureDate, login, logout, unique } from "./helpers";

test.describe("Halaman informasi publik", () => {
  test("menampilkan jadwal, tautan layanan, dan menerima lamaran publik", async ({ page }) => {
    const nama = unique("Pelamar E2E");
    const email = `pelamar.${Date.now()}@example.com`;

    await page.goto("/");
    await expect(page.locator(".hero-title")).toContainText(/Laboratorium Ilmu Komputer/i);
    await expect(page.locator(".landing-nav-link", { hasText: "Jadwal Lab" })).toHaveAttribute(
      "href",
      "/informasi/jadwal",
    );

    await page.goto("/informasi/jadwal");
    await expect(page.locator("#landing-lab")).toBeVisible();

    await page.goto("/informasi/peminjaman");
    await expect(page.locator("#p-lab")).toBeVisible();
    await expect(page.getByRole("button", { name: /kirim pengajuan/i })).toBeVisible();

    await page.goto("/informasi/kendala");
    await expect(page.locator("#k-lab")).toBeVisible();
    await expect(page.getByRole("button", { name: /kirim laporan/i })).toBeVisible();

    await page.goto("/informasi/rekrutmen");
    await expect(page.getByRole("heading", { name: /rekrutmen instruktur/i })).toBeVisible();

    // Pakai periode yang sudah dibuka; buat baru hanya bila tidak ada lowongan.
    // Halaman memuat lowongan lewat fetch klien, jadi tunggu sampai stabil.
    await expect(page.locator(".rec-card").first())
      .toBeVisible({ timeout: 15_000 })
      .catch(() => undefined);
    let hasPeriod = (await page.locator(".rec-card").count()) > 0;
    if (!hasPeriod) {
      await login(page, "koordinator");
      await page.goto("/recruitment");
      await page.getByRole("button", { name: "Kelola Buka Rekrutmen" }).click();
      await page.locator("#np-tipe").selectOption("ASISTEN_DOSEN");
      const mkValue = await page.locator("#np-mk option").nth(1).getAttribute("value");
      expect(mkValue, "harus ada mata kuliah untuk dibuka lowongannya").toBeTruthy();
      await page.locator("#np-mk").selectOption(mkValue!);
      await page.locator("#np-kuota").fill("2");
      await page.locator("#np-syarat").fill(`E2E lowongan ${nama}`);
      await page.locator("#np-tenggat").fill(futureDate(60));
      await page.getByRole("button", { name: /buka rekrutmen/i }).click();
      await expect(page.locator('.alert-success[role="status"]')).toContainText(/dibuka/i);
      await logout(page);
      await page.goto("/informasi/rekrutmen");
      await expect(page.locator(".rec-card").first()).toBeVisible({ timeout: 15_000 });
      hasPeriod = true;
    }
    expect(hasPeriod, "harus ada minimal satu lowongan untuk diuji").toBeTruthy();

    // Formulir tidak tampil sebelum lowongan dipilih.
    await expect(page.locator("#lamar")).toHaveCount(0);
    await page.locator(".rec-card").first().getByRole("button", { name: /lamar posisi ini/i }).click();
    await expect(page.locator("#lamar")).toBeVisible();
    const tipeLabel = await page.locator("#lamar-tipe").inputValue();
    await expect(page.locator("#lamar-mk")).not.toHaveValue("");
    const mkDilamar = await page.locator("#lamar-mk").inputValue();
    await page.locator("#lamar-nama").fill(nama);
    await page.locator("#lamar-email").fill(email);
    if (tipeLabel === "Instruktur") {
      await page.locator("#lamar-gelar").fill("S.Kom.");
    } else {
      await page.locator("#lamar-nim").fill("22552001");
    }
    await page.locator("#lamar-wa").fill("081234567890");

    const pdf = { name: "berkas.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 uji") };
    await page.locator("#lamar-surat").setInputFiles(pdf);
    await page.locator("#lamar-cv").setInputFiles(pdf);
    await page.locator("#lamar-transkrip").setInputFiles(pdf);
    await expect(page.locator('a.field-hint', { hasText: "Berkas terunggah" })).toHaveCount(3, { timeout: 20_000 });

    await page.locator("#lamar-pernyataan").check();
    const submit = page.getByRole("button", { name: /kirim lamaran/i });
    await expect(submit).toBeEnabled({ timeout: 20_000 });
    await submit.click();
    await expect(page.locator('.alert-success[role="status"]')).toContainText(/berhasil dikirim/i);
    await expect(page.locator("#lamar")).toHaveCount(0);

    // Lamaran publik masuk ke antrean koordinator dengan data pelamar.
    await login(page, "koordinator");
    await page.goto("/recruitment");
    await page.getByRole("button", { name: "Kelola Lamaran" }).click();
    await expect(page.locator(".rec-period-card").first()).toBeVisible({ timeout: 15_000 });
    await page.locator(".rec-period-card").filter({ hasText: mkDilamar }).first().click();
    const row = page.locator("table tbody tr", { hasText: nama }).first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText(email);
    await expect(row).toContainText(tipeLabel);
    if (tipeLabel === "Instruktur") {
      await expect(row).toContainText("S.Kom.");
    } else {
      await expect(row).toContainText("22552001");
    }
    await expect(row).toContainText("081234567890");
  });

  test("kartu lab membuka detail beserta galeri foto", async ({ page }) => {
    await page.goto("/");

    const firstCard = page.locator(".lab-fac-card").first();
    await expect(firstCard).toBeVisible({ timeout: 15_000 });
    await firstCard.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".ui-modal-title")).not.toBeEmpty();
    await expect(dialog.locator(".lab-detail-fact")).toHaveCount(3);
    await expect(dialog.locator(".lab-detail-hero")).toBeVisible();
    await expect(dialog.locator(".lab-detail-photo").first()).toBeVisible();
    const photoCount =
      (await dialog.locator(".lab-detail-hero").count()) +
      (await dialog.locator(".lab-detail-photo").count());
    expect(photoCount).toBeGreaterThanOrEqual(3);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("halaman galeri menampilkan dokumentasi laboratorium", async ({ page }) => {
    await page.goto("/informasi/galeri");
    await expect(page.getByRole("heading", { name: /Galeri laboratorium/i })).toBeVisible();
    await expect(page.locator(".gallery-page-item")).toHaveCount(4);
    await assertNoHorizontalOverflow(page);
  });

  test("navigasi publik tetap dapat dipakai pada layar sempit", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Menu" });
    await expect(toggle).toBeVisible();
    await expect(page.locator("#landing-nav-links")).toBeHidden();

    await toggle.click();
    await expect(page.locator("#landing-nav-links")).toBeVisible();
    await expect(
      page.locator("#landing-nav-links").getByRole("link", { name: "Jadwal Lab" }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
