# SIOLIK API (Laravel)

Backend pengganti `apps/api` (NestJS) untuk sistem manajemen laboratorium
SIOLIK. Frontend Next.js (`apps/web`) tidak berubah — tetap memanggil
path yang sama di port yang sama (`http://localhost:4000`) dengan cookie
httpOnly `access_token` / `refresh_token`.

## Persyaratan

- PHP 8.3+ (Laragon: `C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64`)
  - ekstensi `pdo_pgsql` WAJIB aktif (cek `php -m | findstr pgsql`)
- Composer 2.x
- PostgreSQL `labops` di port 5433 (sudah ada — JANGAN migrate ulang;
  skema dibuat oleh Prisma dan dipakai apa adanya)

## Menjalankan (dev)

```sh
cd apps/api-laravel
copy .env.example .env   # lalu sesuaikan bila perlu
php artisan key:generate
php artisan serve --port=4000
```

Scheduler (rekonsiliasi periode 00.20 WIB & pengingat peminjaman 08.00 WIB)
dijalankan terpisah:

```sh
php artisan schedule:work
```

## Struktur penting

- `routes/api.php` — seluruh endpoint (TANPA prefiks `/api`, meniru
  controller NestJS lama).
- `app/Http/Middleware/AuthenticateJwt.php` — verifikasi JWT + cek ulang
  status akun ke database (setara `JwtAuthGuard`).
- `app/Http/Middleware/RoleGate.php` — pembatas peran (setara `RolesGuard`).
- `app/Models` — model Eloquent dengan nama tabel/kolom Prisma
  (PascalCase / camelCase). Soft delete manual via kolom `deletedAt`.
- `app/Support/Time.php` — normalisasi tanggal Asia/Jakarta (invarian
  global: tanggal "hari" = UTC tengah malam tanggal kalender Jakarta).
- `app/Support/ScheduleConflict.php`, `UserScope.php`, `PeranPengajar.php`,
  `PgTextArray.php` — port helper `apps/api/src/common`.
- `app/Services` — logika bisnis per modul (port 1:1 dari service NestJS).
- `CONVENTIONS.md` — aturan port yang dipakai saat migrasi.

## Kompatibilitas frontend

- Cookie: `access_token` (15 menit) & `refresh_token` (7 hari,
  path `/auth/refresh`), httpOnly + sameSite=lax.
- CORS: origin dari `WEB_ORIGIN` (default `http://localhost:3000`) dengan
  credentials.
- Bentuk JSON respons mengikuti Prisma `include`/`select` lama (key
  camelCase), termasuk field turunan seperti `periodeAktif`, `asisten`,
  `actorNama`, dan `_count`.
- Unggahan berkas tersimpan di `public/uploads/` dan disajikan pada
  `/uploads/<nama>` (setara `express.static`).

## Peran

`ADMIN_SYSTEM`, `COORDINATOR`, `KAPRODI`, `INSTRUKTUR` (dosen & asisten
dosen adalah data teks, bukan akun).
