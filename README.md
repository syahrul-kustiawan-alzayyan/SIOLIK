# SIOLIK — Sistem Informasi Operasional Laboratorium Ilmu Komputer

Sistem operasional Laboratorium Ilmu Komputer, Institut Teknologi Garut. Nama sebelumnya: LabOps.
Aplikasi tunggal **Laravel 13 + Inertia.js + React 19** dengan PostgreSQL/Prisma.
Frontend dibangun dengan Vite dan dirender di server Laravel; produksi tidak memerlukan runtime Node.js.

## Fitur

- **Jadwal lab** — peta lab × jam, filter per lab/hari/semester, pencegahan konflik sesi.
- **Jadwal tambahan** — pengajuan jadwal pengganti/tambahan, persetujuan koordinator, dan tampil sebagai jadwal sekali pakai.
- **Peminjaman** — pengajuan, pengecekan slot otomatis, persetujuan koordinator, penolakan dengan alasan, pembatalan, penyelesaian. Pengajuan juga bisa dilakukan tanpa akun lewat halaman publik.
- **Kendala** — tiket bernomor, penanggung jawab, riwayat status, tenggat SLA per urgensi, lampiran foto. Pelaporan juga tersedia tanpa akun.
- **Absensi** — token QR per sesi (berlaku 15 menit), QR statis lab sebagai cadangan, peserta kelas terdaftar, rekap dan koreksi sebelum divalidasi KM, serta persetujuan kaprodi per pertemuan sebelum masuk insentif.
- **Insentif** — tarif per pertemuan per prodi dan peran, pengecualian tarif mata kuliah, serta transport harian khusus instruktur yang dihitung sekali per hari. Rekap dapat diekspor ke Excel siap cetak (rekap, detail kehadiran, dan lembar tarif).
- **Inventaris** — aset per lab, kondisi, mutasi antar-lab, keterkaitan dengan tiket kendala.
- **Rekrutmen** — periode, lamaran dengan berkas PDF, tahapan seleksi, keputusan otomatis menambah instruktur/asisten dosen ke mata kuliah.
- **Laporan & Prodi** — ringkasan status, laporan mingguan, dasbor pimpinan, dasbor prodi, ekspor Excel.
- **Notifikasi & audit** — notifikasi dalam aplikasi, jejak audit 100 aktivitas terakhir.
- **Halaman publik** — jadwal, pengajuan peminjaman, pelaporan kendala, dan rekrutmen terbuka untuk mahasiswa tanpa login.

## Struktur

- `apps/api-laravel` — aplikasi Laravel 13: API (`/api`), halaman Inertia + React, dan aset Vite
- `packages/shared` — enum domain bersama untuk frontend
- `prisma` — schema (sumber kebenaran skema database), migrasi, seed
- `e2e` — pengujian Playwright terhadap aplikasi Laravel

Enum domain saat ini didefinisikan di Prisma schema dan dipakai langsung oleh
frontend. Paket `packages/shared` menyediakan enum bersama beserta path alias,
tetapi belum dipakai sebagai sumber kebenaran.

## Prasyarat

- PHP 8.3+ (ekstensi `pdo_pgsql` aktif) dan Composer 2+
- Node.js 20+ dan pnpm 9+ (hanya untuk build aset Vite dan pengujian; bukan runtime produksi)
- PostgreSQL 18 di port 5433, DB `labops`, user `labops`

## PostgreSQL di mesin ini

Aplikasi memakai cluster PostgreSQL 18 khusus pengembangan di port `5433`,
terpisah dari instance utama yang berjalan di port `5432` (instance itu tidak
disentuh).

- Binary: `C:\Program Files\PostgreSQL\18\bin`
- Data directory: `%LOCALAPPDATA%\LabOps\pgsql18\data`
- Port `5433`, superuser `labops`, database `labops`
- Cluster dibuat dengan `initdb -U labops --auth=trust`, sehingga koneksi dari
  localhost tidak meminta kata sandi. Nilai password pada `DATABASE_URL`
  diabaikan dan hanya dipertahankan agar seragam dengan `.env.example`.

Nyalakan server setelah restart Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-postgres.ps1
```

Matikan dengan `scripts/stop-postgres.ps1`.

## Konfigurasi

Salin `.env.example` menjadi `.env` di root (untuk Prisma/seed/E2E) dan
`apps/api-laravel/.env.example` menjadi `apps/api-laravel/.env`:

```env
# .env (root)
DATABASE_URL="postgresql://labops:labops@localhost:5433/labops?schema=public"
```

```env
# apps/api-laravel/.env (contoh — lihat apps/api-laravel/.env.example)
APP_URL=http://localhost:8000
INERTIA_SSR_ENABLED=false
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5433
DB_DATABASE=labops
DB_USERNAME=labops
DB_PASSWORD=labops
JWT_SECRET="ganti-dengan-rahasia-acak-minimal-32-karakter"
JWT_REFRESH_SECRET="ganti-dengan-rahasia-refresh-acak-minimal-32-karakter"
WEB_ORIGIN="http://localhost:8000"
PORT=8000
```

## Menjalankan (dev)

```powershell
pnpm install
pnpm api:install                          # composer install di apps/api-laravel (sekali saja)
pnpm exec prisma migrate deploy           # terapkan migrasi database yang ada
pnpm db:generate                          # generate Prisma client
pnpm db:seed
pnpm --filter @labops/laravel build       # bangun aset Vite
pnpm api:dev                              # Laravel + Inertia di http://127.0.0.1:8000
```

Untuk hot reload frontend, jalankan Vite dev server di terminal terpisah
(`pnpm --filter @labops/laravel dev`) atau gunakan `pnpm dev` (menjalankan
server Laravel, queue, dan Vite sekaligus).

Jalankan scheduler Laravel (rekonsiliasi periode 00.20 WIB & pengingat
peminjaman 08.00 WIB) di terminal terpisah:

```powershell
pnpm api:schedule
```

Buka http://127.0.0.1:8000. Halaman publik menampilkan jadwal; login untuk mengelola.

### Seed data

`pnpm db:seed` menjalankan `prisma/seed_all.js`, yang mengurutkan seluruh tahapan:

1. `seed_full.js` — lab, dosen, jadwal, inventaris, peminjaman, kendala, rekrutmen
2. `backfill_mata_kuliah.js` — data MataKuliah yang diturunkan dari jadwal
3. `seed.prodi-periode.js` — prodi, periode akademik, akun kaprodi
4. `seed_personel.js` — 10 akun instruktur, data teks dosen/asisten, dan penugasan ke mata kuliah
5. `seed_demo_attendance.js` — absensi demo pertemuan 1–11 untuk instruktur

Tahap 2 wajib setelah tahap 1 (MataKuliah berasal dari Schedule), tahap 4
wajib setelah tahap 2 (penugasan personel menunjuk MataKuliah), dan tahap 5
memakai penugasan dari tahap 4. Data absensi demo ditandai `[DEMO-SIOLIK]`
sehingga dapat dibuat ulang tanpa menghapus absensi lain:

```powershell
pnpm db:seed:attendance   # hanya absensi demo
```

Jadwal diimpor dari `jadwal penggunaan lab 2026-2027 ganjil - Copy - Copy.xlsx`:

```powershell
python prisma/parse_excel.py   # opsional, regenerasi data jadwal
```

## Build & deploy cPanel

Produksi hanya menjalankan PHP/Laravel; **tidak ada runtime Node.js** di server.
Aset frontend dibangun sekali di mesin lokal lalu diunggah bersama aplikasi.

### 1. Build aset di lokal

```powershell
pnpm install
pnpm --filter @labops/laravel build
```

Perintah ini menghasilkan `apps/api-laravel/public/build/` (termasuk
`manifest.json`) yang dipakai Inertia untuk memuat React/CSS/font.

### 2. Unggah ke cPanel

1. Unggah isi `apps/api-laravel` ke direktori di luar `public_html`, misalnya
   `/home/USER/siolik`, **termasuk `public/build`** hasil build lokal.
2. Jika Composer tersedia di cPanel, jalankan
   `composer install --no-dev --optimize-autoloader`; jika tidak, unggah juga
   folder `vendor` hasil `composer install --no-dev --optimize-autoloader` lokal.
3. Arahkan **Document Root** domain/subdomain ke `/home/USER/siolik/public`.
   Jangan arahkan ke root proyek. `public/.htaccess` sudah mengatur rewrite ke
   `index.php`; pastikan `mod_rewrite` dan `AllowOverride All` aktif.
4. Salin `apps/api-laravel/.env.example` menjadi `.env`, lalu sesuaikan:

   ```env
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://domain-anda.ac.id
   INERTIA_SSR_ENABLED=false
   DB_CONNECTION=pgsql
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_DATABASE=nama_db
   DB_USERNAME=user_db
   DB_PASSWORD=kata_sandi_db
   SESSION_DRIVER=cookie
   WEB_ORIGIN=https://domain-anda.ac.id
   ```

   Isi `APP_KEY` (dari `php artisan key:generate --show` di lokal atau
   `php artisan key:generate` di server) serta `JWT_SECRET` dan
   `JWT_REFRESH_SECRET` dengan nilai acak minimal 32 karakter.
5. Buat `storage`, `bootstrap/cache`, dan `public/uploads` dapat ditulis
   (izin `775`). Unggahan runtime disimpan di `public/uploads`.
6. Opsional, cache konfigurasi/rute/view dari terminal cPanel:

   ```sh
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   ```

7. Scheduler (opsional) lewat cron cPanel:

   ```text
   * * * * * cd /home/USER/siolik && php artisan schedule:run >> /dev/null 2>&1
   ```

Jangan menjalankan `vite`, `npm`, atau server Node di produksi. Untuk uji cepat
lokal, `php apps/api-laravel/artisan serve --port=8000` sudah cukup setelah build.

## Akun demo

Seluruh akun di bawah dibuat oleh `pnpm db:seed`.

| Peran | Email / username | Kata sandi |
| --- | --- | --- |
| Admin sistem | `admin@labops.local` | `admin123` |
| Koordinator lab | `koordinator@labops.local` | `koord123` |
| Kaprodi TIF | `kaprodi-tif@labops.local` | `kaprodi123` |
| Kaprodi SIS | `kaprodi-sis@labops.local` | `kaprodi123` |
| Instruktur (10) | `gilang.ramadhan@labops.local` … `daffa.aldyananta@labops.local` | `instruktur123` |

Dosen dan asisten dosen bukan akun pengguna: nama keduanya disimpan sebagai
data teks pada `MataKuliah.dosenNama`, `MataKuliah.asistenNama`,
`Schedule.pengampuNama`, dan `Schedule.asistenNama`, lalu ditampilkan di UI
(halaman Mata Kuliah, Instruktur & Asisten, dan Jadwal).

Instruktur mengikuti data personel terbaru di `prisma/seed_personel.js`; daftar
lengkap email dan kata sandinya tersedia di halaman `/login`.

Login menerima email lengkap maupun username pendek tanpa domain. Akun
instruktur baru memakai email lengkap, mis. `gilang.ramadhan@labops.local`.

## Peran

Sistem hanya memiliki 4 peran pengguna:

| Peran | Keterangan |
| --- | --- |
| `ADMIN_SYSTEM` | Admin sistem, akses penuh |
| `COORDINATOR` | Koordinator lab, 6 menu utama |
| `KAPRODI` | Kepala program studi, menu prodi miliknya |
| `INSTRUKTUR` | Pengajar praktikum, dasbor sendiri |

Dosen dan asisten dosen bukan peran akun; keduanya adalah data teks pada mata
kuliah dan jadwal. Label `ASISTEN_DOSEN` hanya dipakai sebagai tipe data
rekrutmen/insentif, bukan sebagai `User.role`.

## Halaman web

| Rute | Akses | Isi |
| --- | --- | --- |
| `/` | publik | Landing + peta jadwal lab |
| `/login` | publik | Masuk, tombol akun demo |
| `/informasi/galeri` | publik | Galeri foto & dokumentasi laboratorium |
| `/informasi/jadwal` | publik | Jadwal lab terbuka |
| `/informasi/peminjaman` | publik | Pengajuan peminjaman tanpa login |
| `/informasi/kendala` | publik | Pelaporan kendala tanpa login |
| `/informasi/rekrutmen` | publik | Lowongan & lamaran instruktur/asdos |
| `/dashboard` | admin, koordinator | Papan kerja hari ini |
| `/koordinator` | admin, koordinator | Dasbor khusus koordinator |
| `/kaprodi` | admin, kaprodi | Dasbor program studi |
| `/instruktur` | instruktur | Dasbor pengajar |
| `/instruktur/matakuliah` | instruktur | Mata kuliah yang diampu |
| `/schedules` | semua peran | Jadwal lab, filter, detail sesi |
| `/jadwal-tambahan` | admin, koordinator, instruktur | Pengajuan & persetujuan jadwal tambahan |
| `/bookings` | admin, koordinator, instruktur | Pengajuan & persetujuan peminjaman |
| `/issues` | admin, koordinator, kaprodi | Tiket kendala, triage, riwayat |
| `/attendance` | admin, kaprodi, instruktur | Scan QR sesi, rekap |
| `/attendance/admin` | admin | Statistik & rekap absensi |
| `/attendance/class/:courseId/:kelas` | admin, kaprodi, instruktur | Kelas absensi & riwayat sesi |
| `/attendance/class/:courseId/:kelas/sesi` | admin, kaprodi, instruktur | Buat sesi absensi |
| `/attendance/rekap/:courseId` | admin, kaprodi, instruktur | Rekap absensi mata kuliah |
| `/attendance/validate` | publik (dari QR KM) | Halaman validasi QR KM kelas; tanpa menu |
| `/inventory` | admin, koordinator | Aset, kondisi, mutasi |
| `/staff` | admin, koordinator, kaprodi | Instruktur, asisten & dosen pengampu |
| `/dosen` | admin, koordinator, kaprodi | Daftar dosen pengampu, prodi, dan mata kuliah |
| `/recruitment` | admin, koordinator, kaprodi | Periode & lamaran asisten |
| `/notifications` | semua peran | Daftar notifikasi |
| `/profile` | semua peran | Profil dan ganti kata sandi |
| `/courses` | admin, koordinator, kaprodi | Manajemen mata kuliah & kelas |
| `/labs` | admin, koordinator | Manajemen lab & token QR |
| `/reports` | admin | Laporan & analitik |
| `/prodi` | admin | Rekap per program studi |
| `/insentif` | admin, kaprodi, instruktur | Rekap insentif, tarif, ekspor Excel |
| `/audit` | admin | Jejak audit |
| `/users` | admin | Manajemen pengguna |
| `/periode` | admin | Manajemen periode akademik |
| `/bugs` | admin | Pantau bug sistem |
| `/konten` | admin | Kelola konten halaman publik |
| `/pengaturan` | admin | Pengaturan situs |

## Endpoint API

API Laravel memvalidasi JWT (cookie `access_token`) lalu mengecek ulang status
pengguna ke database lewat middleware `auth.jwt`. Middleware `roles:...`
membatasi akses per peran. Semua path di bawah ini dipanggil dengan prefix
`/api` (mis. `/api/auth/login`). Endpoint `/api/public/*`, `GET /labs`,
`GET /labs/:id`, `GET /schedules`, `GET /schedules/:id`, serta validasi absensi
`POST /attendance/validate` dan `/attendance/validate/confirm` tidak memakai
guard. Path API identik dengan implementasi sebelumnya.

### Auth
- `POST /auth/login` `{ email, password }`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET  /auth/me`
- `GET  /auth/profile`
- `PATCH /auth/profile` `{ nama, email }`
- `PATCH /auth/password` `{ currentPassword, newPassword }`

### Users
- `GET  /users?search=&role=&status=&periodeId=&page=&pageSize=`
- `GET  /users/dosen` — daftar dosen (data teks mata kuliah) + prodi & mata kuliah yang diampu (kaprodi otomatis dibatasi ke prodinya)
- `GET  /users/:id`
- `POST /users` `{ nama, email, password, role?, periodeId? }`
- `PUT  /users/:id`
- `PATCH /users/:id/deactivate`
- `PATCH /users/:id/activate`
- `PATCH /users/:id/reset-password` `{ password }`
- `POST /users/import` `{ rows: [...] }`
- `POST /users/periode-sync` — sinkronkan status akun per-periode dengan periode berjalan

### Prodi
- `GET  /prodi`
- `GET  /prodi/:id`
- `POST /prodi`
- `PUT  /prodi/:id`
- `DELETE /prodi/:id`
- `POST /prodi/:id/kaprodi`

### Periode
- `GET  /periode` — semua pengguna terautentikasi; tiap item memuat `berjalan`
- `GET  /periode/:id` — admin sistem
- `POST /periode` — admin sistem
- `PUT  /periode/:id` — admin sistem (`kode` tidak dapat diubah)
- `DELETE /periode/:id` — admin sistem; ditolak bila masih memiliki data terkait

### Labs
- `GET  /labs`
- `GET  /labs/:id`
- `POST /labs` `{ kode, nama, kapasitas, lokasi, fotoUrls? }` — `fotoUrls` berisi maksimal 8 foto; elemen pertama menjadi sampul
- `PUT  /labs/:id` — kirim `fotoUrls` untuk mengganti galeri (array kosong menghapus semua foto)
- `PATCH /labs/:id/regenerate-qr`
- `DELETE /labs/:id`

### Schedules
- `GET  /schedules?labId=&pengampuId=&hari=&semester=`
- `GET  /schedules/mine` — sesi sebagai pengampu atau peserta
- `GET  /schedules/:id`
- `POST /schedules`
- `PUT  /schedules/:id`
- `DELETE /schedules/:id`
- `POST /schedules/:id/duplicate`
- `POST /schedules/import`

### Courses
- `GET  /courses`
- `GET  /courses/:id`
- `POST /courses`
- `POST /courses/personel` — buat akun pengajar instruktur (dosen/asisten dosen berupa data teks)
- `PUT  /courses/:id`
- `DELETE /courses/:id`
- `POST /courses/:id/kelas`
- `PUT  /courses/:id/kelas/:scheduleId`
- `DELETE /courses/:id/kelas/:scheduleId`

### Bookings
- `GET  /bookings?status=&labId=&peminjamId=&from=&to=&page=&pageSize=`
- `GET  /bookings/availability/check?labId=&tanggal=&jamMulai=&jamSelesai=`
- `GET  /bookings/:id`
- `POST /bookings` `{ labId, tanggal, jamMulai, jamSelesai, keperluan, jumlahPeserta?, kebutuhanKhusus? }`
- `PATCH /bookings/:id/approve`
- `PATCH /bookings/:id/reject` `{ alasan }`
- `PATCH /bookings/:id/cancel`
- `PATCH /bookings/:id/complete`

### Attendance
- `POST /attendance/scan` `{ qrToken }`
- `POST /attendance/session-token` `{ sesiId }` — token QR sesi, berlaku 15 menit
- `GET  /attendance/session-token/mine`
- `POST /attendance/manual` `{ sesiId, userId, status, reason }`
- `POST /attendance/request-correction` `{ sesiId, reason }`
- `GET  /attendance?sesiId=&userId=&labId=&from=&to=`
- `GET  /attendance/team` — sesi & anggota tim pengajar
- `POST /attendance/team` — tandai kehadiran tim
- `POST /attendance/instruktur/session` — buat sesi absensi instruktur
- `PATCH /attendance/instruktur/sessions/:sesiId`
- `POST /attendance/instruktur/sessions/:sesiId/qr` — tampilkan ulang QR validasi
- `GET  /attendance/instruktur/sessions/:sesiId/status`
- `DELETE /attendance/instruktur/sessions/:sesiId`
- `POST /attendance/validate` — pindai QR validasi KM (publik)
- `POST /attendance/validate/confirm` — konfirmasi validasi KM (publik)
- `GET  /attendance/kaprodi/recap`
- `POST /attendance/kaprodi/validate` `{ attendanceId, validated }` — setujui atau batalkan validasi kaprodi per baris pertemuan
- `POST /attendance/kaprodi/validate-session` `{ sesiId, tanggal, pertemuanKe, validated }` — setujui atau batalkan seluruh pengajar eligible pada satu pertemuan
- `GET  /attendance/recap/:sesiId`
- `GET  /attendance/enrollments/:sesiId`
- `POST /attendance/enrollments` `{ sesiId, userId }`
- `DELETE /attendance/enrollments/:id`
- `GET  /attendance/admin/stats`
- `GET  /attendance/admin/courses`
- `GET  /attendance/admin/courses/:courseId`
- `POST /attendance/admin/adjust` — koreksi absensi oleh admin sistem
- `GET  /attendance/instruktur/courses`
- `GET  /attendance/instruktur/sessions`

### Insentif
- `GET  /insentif/rates?periodeId=&prodiId=&mataKuliahId=` — tarif default prodi dan pengecualian mata kuliah (kaprodi)
- `PUT  /insentif/rates` `{ periodeId, prodiId?, mataKuliahId?, peran, nominalPerPertemuan, nominalTransportasi? }` — kaprodi saja
- `DELETE /insentif/rates/:id`
- `GET  /insentif/rekap?periodeId=&prodiId=&mataKuliahId=&bulan=&search=` — hanya pertemuan hadir yang divalidasi KM dan disetujui kaprodi
- `GET  /insentif/export?…` — unduh `.xlsx` dengan filter yang sama; berisi lembar **Rekap Insentif**, **Detail Kehadiran**, dan **Tarif** (lembar tarif hanya untuk kaprodi)

### Issues
- `GET  /issues?status=&labId=&urgensi=&page=&pageSize=`
- `GET  /issues/:id` — termasuk riwayat status
- `POST /issues` `{ labId, kategori, urgensi, deskripsi, itemId?, fotoUrls? }`
- `PATCH /issues/:id/verify` `{ penanggungJawabId, catatan? }`
- `PATCH /issues/:id/status` `{ status, catatan? }`
- `PATCH /issues/:id/reopen` `{ catatan? }`

### Inventory
- `GET  /inventory?labId=&kondisi=&kategori=`
- `GET  /inventory/summary`
- `GET  /inventory/:id`
- `POST /inventory`
- `PUT  /inventory/:id`
- `PATCH /inventory/:id/mutate` `{ labTujuanId }`
- `DELETE /inventory/:id`
- `POST /inventory/import`

### Reports
- `GET  /reports/today` — ringkasan operasional hari ini (Jakarta)
- `GET  /reports/dashboard`
- `GET  /reports/weekly?weekStart=&labId=&mataKuliah=`
- `GET  /reports/usage?from=&to=&labId=`

### Recruitment
- `GET  /recruitment/periods?status=`
- `GET  /recruitment/periods/:id`
- `POST /recruitment/periods` `{ posisi, tipe, mataKuliah, kuota, persyaratan, tenggat }`
- `PATCH /recruitment/periods/:id`
- `PATCH /recruitment/periods/:id/close`
- `GET  /recruitment/applications?periodId=&status=`
- `GET  /recruitment/applications/mine`
- `POST /recruitment/applications`
- `PATCH /recruitment/applications/:id/status` `{ status, catatan? }`
- `PATCH /recruitment/applications/:id/process` `{ catatan? }` — tandai lamaran masuk tahap proses

### Konten, bug, jadwal tambahan
- `GET  /content` — konten halaman publik (admin sistem)
- `PUT  /content` — simpan konten halaman publik (admin sistem)
- `GET  /content/settings` — pengaturan situs (admin sistem)
- `PUT  /content/settings` — simpan pengaturan situs (admin sistem)
- `GET  /system-bugs?status=&severity=&search=&page=&limit=`
- `GET  /system-bugs/stats`
- `POST /system-bugs` `{ title, description, severity?, page?, errorMessage?, reportedByName?, stackTrace? }` — lapor bug (admin, koordinator, instruktur)
- `GET  /system-bugs/:id`
- `PATCH /system-bugs/:id/status` `{ status }`
- `PATCH /system-bugs/:id/resolve` `{ note? }`
- `DELETE /system-bugs/:id`
- `GET  /jadwal-tambahan?status=&periodeId=&limit=&offset=` — admin/koordinator melihat semua, instruktur melihat ajuan sendiri
- `POST /jadwal-tambahan?periodeId=` — ajukan jadwal tambahan (admin, instruktur)
- `PATCH /jadwal-tambahan/:id/setujui` `{ catatan? }` — setujui pengajuan (admin, koordinator)
- `PATCH /jadwal-tambahan/:id/tolak` `{ alasan }` — tolak pengajuan (admin, koordinator)

### Notifications, audit, files
- `GET  /notifications`
- `GET  /notifications/unread-count`
- `PATCH /notifications/:id/read`
- `PATCH /notifications/read-all`
- `GET  /audit-logs`
- `POST /files/upload` (multipart field `file`; PNG/JPG/WEBP/PDF, maks 10 MB)
- `GET  /health`

### Endpoint publik (tanpa guard)
- `GET  /public/bookings/availability?labId=&tanggal=&jamMulai=&jamSelesai=`
- `POST /public/bookings` — pengajuan tanpa akun
- `GET  /public/bookings/status?kode=&email=` — cek status pengajuan
- `POST /public/issues` — laporan kendala tanpa akun
- `GET  /public/issues/status?nomorTiket=&email=&nim=` — cek status kendala
- `GET  /public/recruitment/periods`
- `POST /public/recruitment/applications` — lamaran tanpa akun
- `GET  /public/recruitment/status?email=&nim=` — cek status lamaran
- `GET  /public/content` — konten halaman publik
- `GET  /public/settings` — pengaturan situs publik
- `POST /public/files/upload` — unggah berkas lamaran

Berkas unggahan disajikan lewat `GET /uploads/:filename`.

## Pengujian E2E

Playwright menguji alur publik, autentikasi, RBAC, peminjaman, kendala, absensi, dan tampilan responsif.

```powershell
pnpm exec playwright install chromium   # sekali saja
pnpm test:e2e                           # semua proyek (desktop + ponsel)
pnpm test:e2e:ui                        # mode UI interaktif
pnpm exec playwright test --project=chromium
pnpm exec playwright test e2e/bookings.spec.ts
```

Konfigurasi ada di `playwright.config.ts`. Server Laravel dijalankan otomatis
(`webServer`) di `http://127.0.0.1:8000` dan dipakai ulang bila sudah berjalan;
web dan API berada di origin yang sama. Pastikan database sudah dimigrasi dan
di-seed, lalu siapkan `.env` root (atau set `DATABASE_URL`) sebelum menjalankan
test. Spesifikasi dapat diarahkan ke server lain lewat `E2E_WEB_URL` dan
`E2E_API_URL`.

Laporan HTML tersimpan di `playwright-report/`, artefak kegagalan di `test-results/`.

## Catatan teknis

- Semua tanggal operasional dinormalisasi ke `Asia/Jakarta`; nilai `hari` disimpan
  sebagai tengah malam UTC yang mewakili tanggal kalender Jakarta. Utilitas
  bersama ada di `apps/api-laravel/app/Support/Time.php`.
- Skema database tetap dikelola Prisma (`prisma/schema.prisma` adalah sumber
  kebenaran tabel & seed); API Laravel memakai tabel yang sama apa adanya
  (tanpa migrasi Laravel).
- Autentikasi memakai JWT access/refresh di cookie httpOnly; middleware web
  melindungi rute berdasarkan peran, API memvalidasi ulang lewat middleware.
- Pengguna hanya memiliki empat peran: `ADMIN_SYSTEM`, `COORDINATOR`, `KAPRODI`,
  dan `INSTRUKTUR`. Instruktur adalah peran per-periode. Dosen dan asisten dosen
  bukan akun pengguna; nama keduanya disimpan sebagai data teks pada mata kuliah
  dan jadwal, lalu ditampilkan di UI.
- Persetujuan peminjaman berjalan dalam transaksi dan memeriksa konflik jadwal.
- Periode berjalan ditentukan otomatis: `status = AKTIF`, belum dihapus, dan
  tanggal hari ini (kalender `Asia/Jakarta`) berada dalam rentang
  `tanggalMulai`–`tanggalSelesai` secara inklusif. Tidak ada penanda periode
  aktif manual (`isCurrent`). Instruktur selalu mengikuti periode berjalan;
  peran lain dapat memilih periode tampilan di sidebar (pilihan lokal).
- Sinkronisasi akun per-periode menonaktifkan akun yang periodenya berakhir/
  nonaktif dan mengaktifkan kembali akun yang sebelumnya dinonaktifkan otomatis
  saat periodenya berjalan lagi, tanpa mengubah penonaktifan manual.
- Penyimpanan berkas memakai driver lokal (`apps/api-laravel/public/uploads`,
  disajikan pada `/uploads/:filename`) dengan whitelist tipe MIME dan ekstensi.
- Sistem desain: CSS kustom bertema petrol/amber, bukan template admin generik.

## Roadmap

| Fase | Status | Isi |
| --- | --- | --- |
| 0 — Fondasi | selesai | Monorepo, auth, peran, seed, deploy lokal |
| 1 — Correctness & keamanan | selesai | Zona waktu Jakarta, guard DB, rate limit, validasi unggahan, audit |
| 2 — Alur operasional | selesai | Persetujuan transaksional, QR sesi + enrollment, SLA kendala, laporan harian |
| 3 — UI/UX | selesai | Sistem desain petrol/amber, rail shell, timetable, mobile nav, PWA |
| 4 — QA | selesai | Playwright E2E desktop + mobile, build produksi, dokumentasi |
| 5 — Prodi & periode | selesai | Role kaprodi, prodi, periode akademik, filter per periode |
| 6 — Port API ke Laravel | selesai | `apps/api` (NestJS) diganti `apps/api-laravel` (Laravel 13); parity 124/124 endpoint; frontend tidak berubah |
| 7 — Migrasi Inertia | selesai | Seluruh 38 halaman Next.js dipindahkan ke Laravel + Inertia/React; aplikasi tunggal siap deploy cPanel tanpa runtime Node |
