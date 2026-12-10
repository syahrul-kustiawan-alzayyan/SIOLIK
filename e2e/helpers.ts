import { expect, type Page } from "@playwright/test";

export const ACCOUNTS = {
  admin: { email: "admin@labops.local", password: "admin123" },
  koordinator: { email: "koordinator@labops.local", password: "koord123" },
  dosen: { email: "drdedekurniadimkom@labops.local", password: "dosen123" },
  mahasiswa: { email: "mhs01@labops.local", password: "mhs123" },
  instruktur: { email: "gilang.ramadhan@labops.local", password: "instruktur123" },
  prodi: { email: "prodi@labops.local", password: "prodi123" },
  kaprodiTif: { email: "kaprodi-tif@labops.local", password: "kaprodi123" },
  kaprodiSis: { email: "kaprodi-sis@labops.local", password: "kaprodi123" },
} as const;

export type Role = keyof typeof ACCOUNTS;

/** Login lewat formulir UI dan tunggu sampai dasbor termuat. */
export async function login(page: Page, role: Role) {
  const account = ACCOUNTS[role];
  await page.goto("/login");
  await page.fill("#email", account.email);
  await page.fill("#password", account.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(dashboard|koordinator|instruktur|kaprodi)/, { timeout: 20_000 });
  await expect(page.locator("h1.page-title")).toBeVisible();
}

export async function logout(page: Page) {
  const direct = page.locator(".rail-user-logout");
  if (await direct.isVisible()) await direct.click();
  else await page.locator(".rail-user-profile").click();
  await expect(page).toHaveURL(/\/login/);
}

/** Nilai unik agar data uji mudah dikenali tanpa mengganggu data demo. */
export function unique(prefix: string) {
  return `${prefix} ${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
}

/** Tanggal jauh di masa depan agar tidak bentrok dengan jadwal semester berjalan. */
export function futureDate(daysAhead = 240) {
  const d = new Date();
  // Sebar tanggal per proses agar pengujian berulang tidak memakai slot yang
  // sama dengan peminjaman yang sudah disetujui pada run sebelumnya.
  d.setDate(d.getDate() + daysAhead + (Date.now() % 365));
  return d.toISOString().slice(0, 10);
}

/** PNG 1x1 transparan untuk menguji unggahan berkas tanpa aset biner di repo. */
export const PNG_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Berkas gambar tiruan untuk `setInputFiles`. */
export function pngFile(name: string) {
  return { name, mimeType: "image/png", buffer: PNG_PIXEL };
}

export async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - window.innerWidth;
  });
  expect(overflow, "halaman tidak boleh melebar melewati viewport").toBeLessThanOrEqual(2);
}

/**
 * Membuka kartu kelas yang berjadwal hari ini pada halaman absensi instruktur,
 * lalu masuk ke halaman pembuatan sesi.
 *
 * Kartu kelas hanya menampilkan penanda jadwal bila kelas tersebut punya
 * praktikum hari ini, sehingga helper memilih kartu pertama dengan penanda
 * tersebut, membuka halaman kelas, lalu menekan tombol buat sesi.
 *
 * Mengembalikan true bila ada kelas yang bisa dipakai.
 */
export async function pickCourseWithSchedule(page: Page): Promise<boolean> {
  const cards = page
    .locator(".class-card")
    .filter({ has: page.locator(".class-card-today") });
  if ((await cards.count()) === 0) return false;
  await Promise.all([page.waitForURL(/\/attendance\/class\//), cards.first().click()]);
  await expect(page.locator(".class-hero")).toBeVisible();
  await Promise.all([
    page.waitForURL(/\/attendance\/class\/.+\/sesi$/),
    page.getByRole("link", { name: /buat sesi absensi/i }).click(),
  ]);
  await expect(page.locator("#instruktur-materi")).toBeVisible();
  return true;
}
