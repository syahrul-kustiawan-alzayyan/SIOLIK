# SIOLIK (Laravel + Inertia + React)

Aplikasi tunggal sistem manajemen laboratorium SIOLIK: Laravel 13 melayani
endpoint JSON di `/api` sekaligus seluruh halaman web lewat Inertia.js + React
19. Frontend dibangun dengan Vite di mesin lokal; **produksi tidak memerlukan
runtime Node.js**.

## Persyaratan

- PHP 8.3+ (Laragon: `C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64`)
  - ekstensi `pdo_pgsql` WAJIB aktif (cek `php -m | findstr pgsql`)
- Composer 2.x
- Node.js 20+ dan pnpm 9+ (hanya untuk build aset dan pengujian)
- PostgreSQL `labops` di port 5433 (sudah ada — JANGAN migrate ulang;
  skema dibuat oleh Prisma dan dipakai apa adanya)

## Menjalankan (dev)

```sh
# dari root proyek
pnpm install
pnpm --filter @labops/laravel build
copy apps\api-laravel\.env.example apps\api-laravel\.env

cd apps/api-laravel
php artisan key:generate
php artisan serve --port=8000
```

Untuk hot reload frontend, jalankan `pnpm --filter @labops/laravel dev` di
terminal terpisah. Buka `http://127.0.0.1:8000`.

Scheduler (rekonsiliasi periode 00.20 WIB & pengingat peminjaman 08.00 WIB)
dijalankan terpisah:

```sh
php artisan schedule:work
```

## Struktur penting

- `routes/web.php` — semua halaman Inertia (publik, dasbor per peran, modul
  operasional, admin/rekrutmen, absensi/akademik, publik & PWA) dengan guard
  `EnsurePageAccess`.
- `routes/api.php` — seluruh endpoint JSON (TANPA prefiks `/api`, meniru
  controller NestJS lama); dipasang dengan prefix `/api` di `bootstrap/app.php`.
- `resources/js/pages` — 38 halaman React hasil migrasi penuh dari Next.js;
  `resources/js/components` & `resources/js/lib` — komponen dan klien API.
- `resources/css/app.css`, `resources/views/app.blade.php`, `vite.config.js` —
  aset, font self-hosted (Bunny via `laravel-vite-plugin/fonts`), dan Inertia.
- `app/Http/Middleware/EnsurePageAccess.php` — guard halaman berbasis peran
  pada cookie `access_token` (fallback redirect `/login?next=...`).
- `app/Http/Middleware/AuthenticateJwt.php` & `RoleGate.php` — verifikasi JWT
  dan pembatas peran API.
- `app/Models` — model Eloquent dengan nama tabel/kolom Prisma
  (PascalCase / camelCase). Soft delete manual lewat kolom `deletedAt`.
- `app/Support/Time.php` — normalisasi tanggal Asia/Jakarta.
- `app/Services` — logika bisnis per modul.

## Deploy cPanel

Build aset di lokal (`pnpm --filter @labops/laravel build`), unggah proyek
termasuk `public/build` dan `vendor` (atau jalankan `composer install --no-dev`
di server), lalu arahkan document root ke `apps/api-laravel/public`. Set
`INERTIA_SSR_ENABLED=false` di `.env`; detail langkah lengkap ada di README
root. Tidak perlu menjalankan Node/Vite di server.

## Kompatibilitas API

- Cookie: `access_token` (15 menit, path `/`) & `refresh_token` (7 hari,
  path `/`), httpOnly + sameSite=lax, secure di production.
- CORS: origin dari `WEB_ORIGIN` (default `APP_URL` / `http://localhost:8000`)
  dengan credentials. Pada produksi frontend dan API berada di origin yang sama.
- Bentuk JSON respons mengikuti Prisma `include`/`select` (key camelCase),
  termasuk field turunan seperti `periodeAktif` (status akun terhadap periode
  berjalan), `berjalan` (pada data periode), `asisten`, `actorNama`, dan
  `_count`.
- Periode berjalan dihitung dari `status = AKTIF`, belum dihapus, dan tanggal
  hari ini (`Asia/Jakarta`) dalam rentang `tanggalMulai`–`tanggalSelesai`
  inklusif; tidak ada penanda periode aktif manual.
- Unggahan berkas tersimpan di `public/uploads/` dan disajikan pada
  `/uploads/<nama>`; path relatif diubah menjadi URL absolut same-origin oleh
  `fileUrl()` di frontend agar tautan Excel berfungsi.

## Peran

`ADMIN_SYSTEM`, `COORDINATOR`, `KAPRODI`, `INSTRUKTUR` (dosen & asisten
dosen adalah data teks, bukan akun).
