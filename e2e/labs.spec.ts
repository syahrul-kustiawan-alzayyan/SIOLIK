import { expect, test } from "@playwright/test";
import { login, pngFile } from "./helpers";

const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000/api";

test.describe("Galeri foto lab", () => {
  test("koordinator dapat menambah, mengganti sampul, dan menghapus foto lab", async ({ page }) => {
    await login(page, "koordinator");
    await page.goto("/labs");
    await expect(page.locator("h1.page-title")).toHaveText("Manajemen Lab");

    const kode = `E2E${Date.now().toString(36).toUpperCase()}`;
    const nama = `Lab Uji Galeri ${kode}`;

    await page.getByRole("button", { name: "Tambah lab" }).click();
    await page.locator("#lab-kode").fill(kode);
    await page.locator("#lab-nama").fill(nama);
    await page.locator("#lab-lokasi").fill("Gedung Uji, lantai 1");

    // Unggah dua foto sekaligus; keduanya harus tampil sebagai pratinjau.
    await page
      .locator("#lab-foto")
      .setInputFiles([pngFile(`${kode}-a.png`), pngFile(`${kode}-b.png`)]);
    const drafts = page.locator(".lab-photo-item");
    await expect(drafts).toHaveCount(2);
    await expect(drafts.first()).toHaveClass(/is-cover/);
    await expect(drafts.first().locator("figcaption")).toContainText("Sampul");
    await expect(drafts.nth(1).locator("figcaption")).toContainText("Baru");

    // Foto kedua dijadikan sampul: urutan bertukar tanpa menghilangkan foto.
    const firstSrc = await drafts.first().locator("img").getAttribute("src");
    await drafts.nth(1).getByRole("button", { name: "Jadikan sampul" }).click();
    await expect(drafts).toHaveCount(2);
    await expect(drafts.first()).toHaveClass(/is-cover/);
    expect(await drafts.first().locator("img").getAttribute("src")).not.toBe(firstSrc);

    await page.getByRole("button", { name: "Simpan lab" }).click();
    await expect(page.locator(".alert-success")).toContainText(kode);

    const card = page.locator(".lab-card-enhanced", { hasText: kode });
    await expect(card).toBeVisible();
    await expect(card.locator(".lab-card-photo-count")).toHaveText("2 foto");
    await expect(card.locator(".lab-card-image")).toBeVisible();

    // Foto tersimpan termuat kembali di modal ubah.
    await card.getByRole("button", { name: "Ubah" }).click();
    const modal = page.locator(".ui-modal");
    await expect(modal).toBeVisible();
    const saved = modal.locator(".lab-photo-item");
    await expect(saved).toHaveCount(2);
    await expect(saved.first().locator("figcaption")).toContainText("Tersimpan");

    // Hapus foto pertama lalu simpan: galeri menyisakan satu foto.
    await saved.first().getByRole("button", { name: "Hapus" }).click();
    await expect(saved).toHaveCount(1);
    await modal.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(page.locator(".alert-success")).toContainText(kode);
    await expect(card.locator(".lab-card-photo-count")).toHaveCount(0);

    await card.getByRole("button", { name: "Ubah" }).click();
    await expect(page.locator(".ui-modal .lab-photo-item")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".ui-modal")).toHaveCount(0);

    // Bersihkan data uji agar tidak menumpuk di daftar lab.
    await card.getByRole("button", { name: "Nonaktifkan" }).click();
    const confirm = page.locator(".ui-modal");
    await expect(confirm).toBeVisible();
    await confirm.locator(".ui-modal-footer button").last().click();
    await expect(page.locator(".alert-success")).toContainText("dinonaktifkan");
    await expect(card).toHaveCount(0);
  });

  test("publik melihat semua foto unggahan pada detail lab", async ({ request }) => {
    const loginRes = await request.post(`${API_URL}/auth/login`, {
      data: { email: "koordinator@labops.local", password: "koord123" },
    });
    expect(loginRes.ok()).toBeTruthy();
    const { accessToken } = await loginRes.json();

    const kode = `PUB${Date.now().toString(36).toUpperCase()}`;
    const uploads: string[] = [];
    for (const name of ["uji-satu.png", "uji-dua.png", "uji-tiga.png"]) {
      const uploaded = await request.post(`${API_URL}/files/upload`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        multipart: { file: pngFile(name) },
      });
      expect(uploaded.ok()).toBeTruthy();
      uploads.push((await uploaded.json()).url);
    }

    const created = await request.post(`${API_URL}/labs`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {
        kode,
        nama: `Lab Uji Publik ${kode}`,
        kapasitas: 24,
        lokasi: "Gedung Uji, lantai 2",
        fotoUrls: uploads,
      },
    });
    expect(created.ok()).toBeTruthy();
    const lab = await created.json();

    expect(lab.fotoUrls).toHaveLength(3);

    const removed = await request.delete(`${API_URL}/labs/${lab.id}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(removed.ok()).toBeTruthy();
  });
});
