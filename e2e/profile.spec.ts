import { expect, test, type APIRequestContext } from "@playwright/test";
import { login, logout } from "./helpers";

const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000/api";

/** Akun sementara; email dibuat baru untuk setiap test agar satu test tidak
 *  mengenai akun yang sudah dinonaktifkan test sebelumnya. */
let TEMP: { nama: string; email: string; password: string; newPassword: string };

function freshTempAccount() {
  return {
    nama: "Akun Uji Profil",
    email: `uji.profil.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@labops.local`,
    password: "UjiProfil123",
    newPassword: "SandiBaru123",
  };
}

async function createTempUser(request: APIRequestContext) {
  const auth = await request.post(`${API_URL}/auth/login`, {
    data: { email: "admin@labops.local", password: "admin123" },
  });
  expect(auth.ok()).toBeTruthy();
  const created = await request.post(`${API_URL}/users`, {
    data: { nama: TEMP.nama, email: TEMP.email, password: TEMP.password, role: "ADMIN_SYSTEM" },
  });
  if (!created.ok()) {
    // Akun bisa sudah ada dari run sebelumnya yang gagal di tengah jalan.
    expect(created.status()).toBe(400);
  }
}

async function deactivateTempUser(request: APIRequestContext) {
  const auth = await request.post(`${API_URL}/auth/login`, {
    data: { email: "admin@labops.local", password: "admin123" },
  });
  expect(auth.ok()).toBeTruthy();
  const list = await (await request.get(`${API_URL}/users?search=${encodeURIComponent(TEMP.email)}`)).json();
  const user = (list as any[]).find((u) => u.email === TEMP.email);
  if (user) await request.patch(`${API_URL}/users/${user.id}/deactivate`);
}

test.describe("Halaman profil", () => {
  test.beforeEach(async ({ request }) => {
    TEMP = freshTempAccount();
    await createTempUser(request);
  });

  test.afterEach(async ({ request }) => {
    await deactivateTempUser(request);
  });

  test("avatar topbar membuka profil, data akun tampil, dan nama bisa diubah", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#email", TEMP.email);
    await page.fill("#password", TEMP.password);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Topbar hanya berisi judul halaman (tanpa logo) + tombol profil.
    await expect(page.locator(".topbar-brand")).toHaveCount(0);
    await page.getByRole("link", { name: "Profil saya" }).click();
    await expect(page).toHaveURL(/\/profile/);
    await expect(page.locator("h1.page-title")).toHaveText("Profil saya");

    // Data profil tampil lengkap.
    await expect(page.getByText("Data profil")).toBeVisible();
    await expect(page.locator(`input[value="${TEMP.email}"]`).first()).toBeVisible();
    await expect(page.locator('input[value="Akun Uji Profil"]').first()).toBeVisible();
    await expect(page.locator('input[value="Admin sistem"]').first()).toBeVisible();
    await expect(page.locator(".badge-info")).toHaveText("Admin sistem");

    // Ubah nama tampilan: langsung terlihat di sidebar tanpa muat ulang.
    const namaBaru = "Akun Uji Profil Diubah";
    await page.fill("#profil-nama", namaBaru);
    await page.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(page.locator(".alert-success")).toContainText("berhasil disimpan");
    await expect(page.locator(".rail-user-name")).toHaveText(namaBaru);
    await expect(page.locator('input[value="Akun Uji Profil"]')).toHaveCount(0);
  });

  test("kata sandi dapat diubah dan dipakai untuk masuk kembali", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#email", TEMP.email);
    await page.fill("#password", TEMP.password);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.getByRole("link", { name: "Profil saya" }).click();
    await expect(page).toHaveURL(/\/profile/);

    // Sandi lama salah harus ditolak.
    await page.fill("#profil-sandi-lama", "salah-sekali");
    await page.fill("#profil-sandi-baru", TEMP.newPassword);
    await page.fill("#profil-sandi-konfirmasi", TEMP.newPassword);
    await page.getByRole("button", { name: "Ubah kata sandi" }).click();
    await expect(page.locator(".alert-danger")).toContainText("Kata sandi saat ini salah");

    // Konfirmasi tidak sama harus ditolak.
    await page.fill("#profil-sandi-lama", TEMP.password);
    await page.fill("#profil-sandi-baru", TEMP.newPassword);
    await page.fill("#profil-sandi-konfirmasi", "beda-sama-sekali");
    await page.getByRole("button", { name: "Ubah kata sandi" }).click();
    await expect(page.locator(".alert-danger")).toContainText("Konfirmasi kata sandi tidak sama");

    // Sandi benar: berhasil diubah.
    await page.fill("#profil-sandi-baru", TEMP.newPassword);
    await page.fill("#profil-sandi-konfirmasi", TEMP.newPassword);
    await page.getByRole("button", { name: "Ubah kata sandi" }).click();
    await expect(page.locator(".alert-success")).toContainText("Kata sandi berhasil diubah");
    await expect(page.locator("#profil-sandi-baru")).toHaveValue("");

    // Sandi baru dipakai untuk masuk lagi.
    await logout(page);
    await page.fill("#email", TEMP.email);
    await page.fill("#password", TEMP.newPassword);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.locator("h1.page-title")).toBeVisible();
  });

  test("halaman profil menolak pengguna yang belum masuk", async ({ page }) => {
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login/);
  });
});