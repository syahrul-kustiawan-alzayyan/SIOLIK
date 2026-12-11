import { expect, test } from "@playwright/test";
import { login, pickCourseWithSchedule } from "./helpers";

test.describe("Absensi QR sesi", () => {
  test("instruktur membuka halaman kelas untuk membuat absensi dan melihat riwayat", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);

    const cards = page.locator(".class-card");
    await expect(cards.first()).toBeVisible();
    const title = (await cards.first().locator(".class-card-title").innerText()).trim();

    await Promise.all([page.waitForURL(/\/attendance\/class\//), cards.first().click()]);
    await expect(page.locator(".class-hero")).toBeVisible();
    await expect(page.locator(".class-hero .page-title")).toHaveText(title);
    await expect(page.getByRole("heading", { name: "Riwayat kelas" })).toBeVisible();
    await expect(page.getByRole("link", { name: /buat sesi absensi/i })).toBeVisible();

    // Badge peran harus membedakan instruktur dan asisten dosen secara visual.
    const instrukturBadge = page.locator(".class-session-cta-team .role-badge-instruktur").first();
    await expect(instrukturBadge).toBeVisible();
    const asistenBadge = page.locator(".class-session-cta-team .role-badge-asisten").first();
    if ((await asistenBadge.count()) > 0) {
      const instructorStyle = await instrukturBadge.evaluate((el) => {
        const s = getComputedStyle(el);
        return { background: s.backgroundColor, radius: s.borderRadius, border: s.borderStyle };
      });
      const assistantStyle = await asistenBadge.evaluate((el) => {
        const s = getComputedStyle(el);
        return { background: s.backgroundColor, radius: s.borderRadius, border: s.borderStyle };
      });
      expect(instructorStyle.background).not.toBe(assistantStyle.background);
      expect(instructorStyle.radius).toBe(assistantStyle.radius);
      expect(instructorStyle.border).toBe("solid");
      expect(assistantStyle.border).toBe("solid");
    }

    // Badge yang menempel pada nama di riwayat kelas juga harus dibedakan.
    const historyInstructor = page.locator(".class-session .role-badge-instruktur").first();
    const historyAssistant = page.locator(".class-session .role-badge-asisten").first();
    if ((await historyInstructor.count()) > 0 && (await historyAssistant.count()) > 0) {
      await expect(historyInstructor).toBeVisible();
      await expect(historyAssistant).toBeVisible();
      const [historyInstructorStyle, historyAssistantStyle] = await Promise.all([
        historyInstructor.evaluate((el) => {
          const s = getComputedStyle(el);
          return { background: s.backgroundColor, radius: s.borderRadius, border: s.borderStyle };
        }),
        historyAssistant.evaluate((el) => {
          const s = getComputedStyle(el);
          return { background: s.backgroundColor, radius: s.borderRadius, border: s.borderStyle };
        }),
      ]);
      expect(historyInstructorStyle.background).not.toBe(historyAssistantStyle.background);
      expect(historyInstructorStyle.radius).toBe(historyAssistantStyle.radius);
      expect(historyAssistantStyle.border).toBe("solid");
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test("instruktur mencatat kehadiran tim dan membuat QR sesi", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);
    await expect(page.locator(".class-card").first()).toBeVisible();

    const picked = await pickCourseWithSchedule(page);
    test.skip(!picked, "Tidak ada mata kuliah instruktur yang berjadwal hari ini.");

    await expect(page.locator("#instruktur-pertemuan-ke")).not.toHaveValue("");
    await page.locator("#instruktur-materi").fill("E2E absensi instruktur");
    await page.getByRole("button", { name: /generate qr code/i }).click();

    // QR tampil di dialog, bukan lagi di dalam halaman.
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('img[alt="QR code absensi"]')).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText(/QR code sesi/i);
  });

  test("instruktur dapat menghapus sesi yang belum divalidasi KM", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);

    const picked = await pickCourseWithSchedule(page);
    test.skip(!picked, "Tidak ada mata kuliah instruktur yang berjadwal hari ini.");

    const materi = `E2E hapus sesi ${Date.now()}`;
    await page.locator("#instruktur-materi").fill(materi);

    const createPromise = page.waitForResponse(
      (r) => r.url().includes("/attendance/instruktur/session") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: /generate qr code/i }).click();
    await createPromise;

    // Tutup QR dialog tanpa divalidasi KM, kembali ke halaman kelas.
    await page.getByRole("dialog").waitFor({ timeout: 20_000 });
    await page.getByRole("dialog").locator("button").filter({ hasText: /tutup/i }).first().click();
    await page.waitForURL((url) => url.href.includes("created=1"), { timeout: 15_000 });

    // Sesi baru muncul di riwayat sebagai "Menunggu KM" dan bisa dihapus.
    const row = page.locator(".class-session").filter({ hasText: materi }).first();
    await expect(row).toBeVisible();
    const hapus = row.locator("button").filter({ hasText: /hapus/i }).first();
    await expect(hapus).toBeVisible();

    await hapus.click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    await page.getByRole("dialog").locator("button").filter({ hasText: /hapus/i }).last().click();
    await expect(page.locator(".alert-success")).toBeVisible();
    await expect(page.locator(".class-session").filter({ hasText: materi })).toHaveCount(0);
  });

  test("token tidak dikenal ditolak dengan pesan", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/attendance");
    // Tautan manual ke halaman validasi KM tidak ditampilkan; akses hanya lewat QR.
    await expect(page.locator('a[href="/attendance/validate"]')).toHaveCount(0);

    await page.locator("#qr").fill("token-palsu-e2e-123");
    await page.getByRole("button", { name: /catat kehadiran/i }).click();

    const alert = page.locator(".alert-danger");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/token|qr|sesi/i);
  });

  test("riwayat absensi admin dibagi per halaman", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toHaveText("Absensi");

    await page.getByRole("button", { name: /tampilkan riwayat/i }).click();
    // Tunggu hingga riwayat termuat dari API (data demo kini besar).
    await expect(page.locator(".badge.badge-plain", { hasText: /catatan/ })).toBeVisible();
    const pager = page.locator(".attendance-history-pagination");
    await expect(pager).toBeVisible();
    await expect(pager.locator(".pagination-info")).toContainText("Menampilkan 1");

    // Halaman pertama hanya memuat satu halaman data, bukan seluruh riwayat.
    await expect(page.locator(".table-wrap tbody tr")).toHaveCount(10);

    await pager.getByRole("button", { name: "Halaman 2" }).click();
    await expect(pager.locator(".pagination-info")).toContainText("Menampilkan 11");
    await expect(page.locator(".table-wrap tbody tr")).toHaveCount(10);
  });

  test("koordinator membuat token QR sesi dan membuka daftar peserta", async ({ page }) => {
    await login(page, "admin");
    const todayResp = page
      .waitForResponse((r) => r.url().includes("/reports/today") && r.status() === 200, { timeout: 15_000 })
      .catch(() => null);
    await page.goto("/attendance");
    await todayResp;

    const empty = page.getByText("Tidak ada sesi hari ini");
    if (await empty.isVisible().catch(() => false)) {
      test.skip(true, "Tidak ada sesi praktikum pada hari ini sehingga token QR sesi tidak dapat dibuat.");
    }

    const qrButton = page.getByRole("button", { name: /^QR$/ }).first();
    await expect(qrButton).toBeVisible();
    await qrButton.click();

    const tokenPanel = page.locator(".panel", { hasText: "QR sesi aktif" });
    await expect(tokenPanel).toBeVisible();
    await expect(tokenPanel).toContainText(/berlaku sampai/i);
    const tokenText = (await tokenPanel.locator("div").nth(1).innerText()).trim();
    expect(tokenText.length).toBeGreaterThan(5);

    await page.getByRole("button", { name: "Peserta", exact: true }).first().click();
    const enrollPanel = page.locator(".panel", { hasText: /^Peserta/ });
    await expect(enrollPanel).toBeVisible();
    await expect(enrollPanel).toContainText(/mahasiswa terdaftar/i);
    await expect(enrollPanel.locator("table")).toBeVisible();
  });
});
