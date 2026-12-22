import { expect, test } from "@playwright/test";
import { login, logout, pickCourseWithSchedule } from "./helpers";

const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000/api";

test.describe("Koreksi riwayat absensi", () => {
  test("instruktur dapat mengedit absensi sebelum validasi dan terkunci setelah validasi KM", async ({ page }) => {
    await login(page, "instruktur");
    await page.goto("/attendance");
    await expect(page.locator("h1.page-title")).toContainText(/absensi instruktur/i);
    await expect(page.locator(".class-card").first()).toBeVisible();

    const picked = await pickCourseWithSchedule(page);
    test.skip(!picked, "Tidak ada mata kuliah instruktur yang berjadwal hari ini.");

    const materi = `E2E koreksi ${Date.now()}`;
    await page.locator("#instruktur-materi").fill(materi);

    const createPromise = page.waitForResponse(
      (r) => r.url().includes("/attendance/instruktur/session") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: /generate qr code/i }).click();
    const created = await (await createPromise).json();
    expect(created.qrToken).toBeTruthy();
    await expect(page.locator('img[alt="QR code absensi"]')).toBeVisible({ timeout: 20_000 });

    // Tutup dialog QR lewat tombol footer "Tutup" (bukan ikon X di header,
    // karena keduanya bernama "Tutup").
    await page.getByRole("dialog").locator(".ui-modal-footer button.btn-ghost").click();
    await expect(page).toHaveURL(/\/attendance\/class\//);
    await expect(page.locator(".alert-success").first()).toContainText(/tersimpan/i);

    const createdItem = page.locator(".class-session").filter({ hasText: materi });
    await expect(createdItem).toBeVisible();
    await expect(createdItem.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    const showQr = createdItem.getByRole("button", { name: /tampilkan qr/i });
    await expect(showQr).toBeVisible();
    await showQr.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('img[alt="QR code absensi"]')).toBeVisible();
    await expect(page.locator(".qr-info")).toContainText(materi);

    // Tutup dialog QR, lalu buka editor dari tautan Edit di dasbor instruktur.
    await page.getByRole("dialog").locator(".ui-modal-footer button.btn-ghost").click();
    await page.goto("/instruktur");
    const historyCard = page.locator(".instr-card").filter({
      has: page.getByRole("heading", { name: "Riwayat sesi absensi" }),
    });
    // Satu sesi bisa punya beberapa pertemuan, jadi kunci baris memakai
    // kombinasi id sesi, tanggal, dan pertemuan yang baru dibuat.
    const dashItem = historyCard.locator("tbody tr").filter({
      has: page.locator(
        `a[href*="editSesi=${created.sesi.id}"][href*="editTanggal=${created.date}"][href*="editPertemuan=${created.pertemuanKe}"]`,
      ),
    });
    await expect(dashItem).toBeVisible();
    const editLink = dashItem.getByRole("link", { name: "Edit", exact: true });
    await expect(editLink).toBeVisible();
    await editLink.click();
    await expect(page).toHaveURL(/\/attendance/);

    // Tautan Edit dari dasbor langsung membuka editor sesi, sehingga materi
    // berada di textarea dan bukan lagi teks kartu riwayat.
    const editPanel = page.locator(".class-session-editor").first();
    await expect(editPanel).toBeVisible();
    await expect(editPanel.locator("textarea")).toHaveValue(materi);
    await expect(editPanel).toContainText("Menunggu KM");

    await editPanel.locator(".team-member-row select").first().selectOption("TIDAK_HADIR");
    await editPanel.getByRole("button", { name: /simpan perubahan/i }).click();
    await expect(page.locator(".alert-success").first()).toContainText(/diperbarui/i);
    await expect(
      page.locator(".class-session").filter({ hasText: materi }).locator(".class-member.is-absent"),
    ).toHaveCount(1);

    // KM memindai dan mengonfirmasi validasi lewat API dengan sesi login yang sama.
    const validate = await page.request.post(`${API_URL}/attendance/validate`, { data: { qrToken: created.qrToken } });
    expect(validate.ok()).toBeTruthy();
    const confirm = await page.request.post(`${API_URL}/attendance/validate/confirm`, { data: { qrToken: created.qrToken } });
    expect(confirm.ok()).toBeTruthy();

    // Halaman kelas yang sama dimuat ulang agar status validasi KM terbaru tampil.
    await page.reload();
    const validated = page.locator(".class-session").filter({ hasText: materi });
    await expect(validated).toBeVisible();
    await expect(validated).toContainText("Tervalidasi KM");
    await expect(validated).toContainText("Hanya dapat dilihat");
    await expect(validated.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(validated.getByRole("button", { name: /tampilkan qr/i })).toHaveCount(0);

    // Backend juga harus menolak koreksi setelah validasi.
    const history = await (await page.request.get(`${API_URL}/attendance/instruktur/sessions`)).json();
    const target = history.find((h: any) => h.materi === materi);
    expect(target).toBeTruthy();
    const patch = await page.request.patch(`${API_URL}/attendance/instruktur/sessions/${created.sesi.id}`, {
      data: {
        tanggal: target.tanggal,
        pertemuanKe: target.pertemuanKe,
        materi: target.materi,
        records: target.members.map((m: any) => ({ id: m.attendanceId, status: "HADIR" })),
      },
    });
    expect(patch.status()).toBe(400);

    // QR sesi juga tidak boleh ditampilkan lagi setelah validasi.
    const qrAfter = await page.request.post(`${API_URL}/attendance/instruktur/sessions/${created.sesi.id}/qr`, {
      data: { tanggal: target.tanggal, pertemuanKe: target.pertemuanKe },
    });
    expect(qrAfter.status()).toBe(400);

    await logout(page);
  });
});
