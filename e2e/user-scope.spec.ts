import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * Pengguna dibedakan menjadi dua kelompok:
 *  - pengguna tetap (admin sistem, koordinator, kaprodi)
 *  - pengguna per-periode (instruktur) yang nonaktif otomatis
 *    saat periodenya berakhir.
 * Sistem tidak lagi memiliki peran mahasiswa.
 */
test.describe("kelompok pengguna", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin");
    await page.goto("/users");
    await expect(page.locator("h1.page-title")).toHaveText("Pengguna");
  });

  test("halaman pengguna menampilkan dua tab kelompok beserta penjelasannya", async ({ page }) => {
    const tabPeriode = page.getByRole("tab", { name: "Pengguna periode" });
    const tabTetap = page.getByRole("tab", { name: "Pengguna tetap" });

    await expect(tabPeriode).toBeVisible();
    await expect(tabTetap).toBeVisible();
    // Kelompok per-periode tampil lebih dulu karena isinya instruktur/asisten.
    await expect(tabPeriode).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".alert-info")).toContainText("dinonaktifkan otomatis");

    // Kolom periode tersedia pada tabel.
    await expect(page.locator("thead th", { hasText: "Periode" })).toBeVisible();
    // Filter periode khusus kelompok per-periode.
    await expect(page.locator("#u-filter-periode")).toBeVisible();

    await tabTetap.click();
    await expect(tabTetap).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".alert-info")).toContainText("tidak terikat");
    await expect(page.locator("#u-filter-periode")).toHaveCount(0);
  });

  test("form pengguna baru mewajibkan periode untuk instruktur", async ({ page }) => {
    await page.getByRole("button", { name: "Tambah pengguna" }).click();

    // Peran dikelompokkan: pengguna tetap vs pengguna per-periode.
    const role = page.locator("#u-role");
    await expect(role.locator("optgroup").first()).toHaveAttribute("label", "Pengguna tetap");
    await expect(role.locator("optgroup").nth(1)).toHaveAttribute(
      "label",
      /Pengguna periode/,
    );

    // Tidak ada opsi peran/sub-peran mahasiswa di form.
    const roleOptions = await role.locator("option").allTextContents();
    expect(roleOptions.join(" ")).not.toMatch(/mahasiswa/i);

    // Peran tetap: field periode tidak muncul.
    await role.selectOption("COORDINATOR");
    await expect(page.locator("#u-periode")).toHaveCount(0);

    // Peran per-periode: field periode muncul, opsi pertama "Pilih periode…",
    // dan wajib diisi (required).
    await role.selectOption("INSTRUKTUR");
    const periodeField = page.locator("#u-periode");
    await expect(periodeField).toBeVisible();
    await expect(periodeField).toHaveJSProperty("required", true);
    await expect(periodeField.locator("option").first()).toHaveText("Pilih periode…");
    // Periode yang sudah berakhir tidak dapat dipilih.
    await expect(periodeField.locator("option", { hasText: /sudah berakhir/i })).toHaveCount(0);
  });

  test("instruktur per-periode tersimpan, tampil dalam daftar, dan dapat dinonaktifkan/diaktifkan", async ({ page }) => {
    const email = `uji.periode.${Date.now().toString(36)}@labops.local`;
    const nama = `Uji Instruktur Periode ${Date.now().toString(36)}`;

    await page.getByRole("button", { name: "Tambah pengguna" }).click();
    await page.locator("#u-nama").fill(nama);
    await page.locator("#u-email").fill(email);
    await page.locator("#u-password").fill("rahasia123");
    await page.locator("#u-role").selectOption("INSTRUKTUR");
    // Tunggu opsi periode termuat dari API sebelum memilih (placeholder + >=1 periode).
    await expect(async () => (await page.locator("#u-periode option").count()) >= 2).toBeTruthy();
    await page.locator("#u-periode").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Simpan akun" }).click();

    await expect(page.locator(".alert-success")).toContainText(email);

    const baris = page.locator("tbody tr", { hasText: email });
    await expect(baris).toBeVisible();
    // Badge kelompok per-periode tampil pada baris akun baru.
    await expect(baris).toContainText("Pengguna periode");
    await expect(baris).toContainText("Aktif");

    // Nonaktifkan manual: akun tetap tampil dengan status nonaktif.
    await baris.getByRole("button", { name: `Nonaktifkan ${nama}` }).click();
    const konfirmasi = page.locator(".ui-modal");
    await expect(konfirmasi).toBeVisible();
    await konfirmasi.locator(".ui-modal-footer button").last().click();
    await expect(page.locator(".alert-success")).toContainText(/dinonaktifkan/i);

    const barisNonaktif = page.locator("tbody tr", { hasText: email });
    await expect(barisNonaktif).toBeVisible();
    await expect(barisNonaktif).toContainText("Nonaktif");

    // Aktifkan kembali.
    await barisNonaktif.getByRole("button", { name: `Aktifkan kembali ${nama}` }).click();
    await expect(page.locator(".alert-success")).toContainText(/diaktifkan/i);
    await expect(page.locator("tbody tr", { hasText: email }).first()).toContainText("Aktif");
  });

  test("instruktur tanpa periode tidak terkirim", async ({ page }) => {
    await page.getByRole("button", { name: "Tambah pengguna" }).click();
    await page.locator("#u-nama").fill("Uji Instruktur Tanpa Periode");
    await page.locator("#u-email").fill(`uji.tanpa.periode.${Date.now().toString(36)}@labops.local`);
    await page.locator("#u-password").fill("rahasia123");
    await page.locator("#u-role").selectOption("INSTRUKTUR");

    // Select periode wajib (required) sehingga formulir tidak dapat dikirim.
    await expect(page.locator("#u-periode")).toHaveJSProperty("required", true);
    await page.getByRole("button", { name: "Simpan akun" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator(".alert-success")).toHaveCount(0);
  });

  test("tombol sinkronisasi periode melaporkan hasilnya", async ({ page }) => {
    await page.getByRole("button", { name: "Segarkan status periode" }).click();
    await expect(page.locator(".alert-success")).toContainText("Sinkronisasi selesai", {
      timeout: 30_000,
    });
  });
});
