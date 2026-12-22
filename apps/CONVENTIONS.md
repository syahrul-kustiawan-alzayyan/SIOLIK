# Konvensi Port NestJS → Laravel (SIOLIK API)

Dokumen ini WAJIB dipatuhi saat memodul port dari `apps/api` (NestJS) ke
`apps/api-laravel` (Laravel). Sumber NestJS adalah acuan perilaku; JANGAN
mengarang endpoint, pesan error, atau aturan bisnis baru.

## Konteks

- Backend NestJS lama: `C:\Users\ilkom\Projects\SIOLIK\apps\api\src` (dihapus nanti).
- Database PostgreSQL `labops` (port 5433) SUDAH ADA, dibuat oleh Prisma.
  **JANGAN membuat migrasi.** Skema: tabel PascalCase (`User`, `Booking`,
  `MataKuliah`, `JadwalTambahan`, `AuditLog`, ...), kolom camelCase
  (`deletedAt`, `createdAt`, `jamMulai`, ...).
- Frontend React kini dirender oleh Laravel lewat Inertia
  (`apps/api-laravel/resources/js`): bentuk JSON respons harus tetap sama
  dengan port NestJS (key camelCase, termasuk relasi nested).

## Model

Semua model sudah ada di `app/Models` (PascalCase seperti tabel Prisma):
User, Prodi, Periode, Lab, Schedule, MataKuliah, Booking, Issue,
IssueHistory, Attendance, IncentiveRate, ClassEnrollment, SessionQrToken,
InventoryItem, InventoryMutation, RecruitmentPeriod, Application,
Notification, AuditLog, SystemBug, SiteContent, JadwalTambahan.

Aturan:
- Kolom camelCase di query & mass assignment: `whereNull('deletedAt')`,
  `where('labId', ...)`, `create(['kodePengajuan' => ...])`.
- Kolom `text[]` (subRoles, fotoUrls, asistenNama) pakai cast
  `App\Support\PgTextArray` (sudah terpasang di model).
- Kolom jsonb (oldValue/newValue/value) pakai cast `'array'` (sudah ada).
- Relasi Eloquent meniru `include` Prisma; nama method = nama field Prisma
  (`course`, `sesi`, `period`, `penanggungJawab`, ...).
- Soft delete MANUAL via kolom `deletedAt` (bukan SoftDeletes trait).
  Selalu filter `whereNull('deletedAt')` seperti query Prisma lama.
- `createdAt`/`updatedAt` diurus Otomatis oleh Eloquent (konstanta
  CREATED_AT/UPDATED_AT sudah diset). Tabel tanpa `updatedAt`
  (Notification, AuditLog, IssueHistory, ClassEnrollment,
  InventoryMutation, SessionQrToken) punya `public $timestamps = false`
  dan kolom `createdAt` default now() dari database.

## Helper yang SUDAH ADA (pakai, jangan duplikasi)

- `App\Support\Time` — semua tanggal Jakarta:
  - `Time::startOfJakartaDay($input)` → `\DateTime` UTC tengah malam tanggal
    kalender Jakarta. Terima string/DateTime/null.
  - `Time::todayJakarta()`, `Time::addDays($d, $n)`,
    `Time::dayOfWeekJakarta($d)`, `Time::parseTimeToMinutes('08:00')`,
    `Time::jakartaDayRange($d)` → `['gte' => .., 'lt' => ..]`,
    `Time::dayName($hari)`, `Time::isoDate($d)`.
- `App\Support\ScheduleConflict::findScheduleConflict([...])` →
  `['conflict' => bool, 'type' => 'jadwal'|'peminjaman', 'item' => model]`.
  Juga `timeOverlap()`, `timeToMin()`, `daysOverlap()`.
- `App\Support\UserScope` — `scopeFromRole`, `isPerPeriodeRole`,
  `periodeBerjalan($periode)`, `isPeriodeAkunAktif($user)`.
- `App\Support\PeranPengajar::peran($user)` → 'INSTRUKTUR'|null.
- `App\Services\AuditService::log(['actorId','action','objectType','objectId','oldValue','newValue'])`.
- `App\Services\NotificationsService` — create/listForUser/markRead/
  markAllRead/unreadCount.
- `App\Services\JwtService` — sign/verify.

## Exception

Lempar `App\Exceptions\ApiException`; dirender jadi
`{"message": "...", "statusCode": n}` dengan HTTP status sama:

- `ApiException::badRequest('...')` (400)
- `ApiException::unauthorized('...')` (401)
- `ApiException::forbidden('...')` (403)
- `ApiException::notFound('...')` (404)
- `ApiException::conflict('...')` (409)

Pesan HARUS sama persis dengan pesan `BadRequestException`/dst NestJS.

## Auth & aktor

Middleware rute: `auth.jwt` (setara JwtAuthGuard) dan
`roles:ADMIN_SYSTEM,COORDINATOR` (setara RolesGuard). Aktor dari:

```php
$actor = $request->attributes->get('authUser');
// ['sub','nama','email','role','subRoles','prodiId']
```

Setara `(req as any).user` di NestJS: `user.sub` → `$actor['sub']`.

HANYA pasang middleware bila di NestJS rute itu punya `@UseGuards`.
Rute dengan `@Roles` tanpa `@UseGuards` = PUBLIK (decorator tidak
ber_efek tanpa guard). Lihat `routes/api.php` untuk penempatan akhir;
tugas Anda hanya membuat controller + service.

## Controller & Service

- Controller: `App\Http\Controllers\XxxController extends Controller`,
  method publik per endpoint. Service: `App\Services\XxxService` (class
  biasa, di-inject via constructor controller — container Laravel
  resolve otomatis).
- Response: kembalikan array/Model langsung dari controller
  (`return $this->svc->...`). Laravel otomatis JSON. Status SELALU 200
  (NestJS tidak pakai 201 di modul ini).
- Query string: `$request->query('nama')` atau `$request->all()`.
- Body: `$request->all()` / `$request->input('x')`.
- Format respons harus menyamai Prisma `include`/`select`: bila NestJS
  `select: { kode: true, nama: true }`, gunakan
  `->select(['kode','nama'])` pada relasi atau `->makeVisible`/map.
  Extra field boleh, tapi field yang diharapkan frontend TIDAK boleh hilang.
- Kolom enum (role, status, jenis, ...) disimpan sebagai string.
- Transaksi: `DB::transaction(function () { ... })`.
- Pagination ala NestJS: `skip/take` → `forPage($page, $limit)` atau
  `skip(($page-1)*$limit)->take($limit)`.
- `Number(q.page) || 1` → `max(1, (int)($request->query('page') ?: 1))`.

## Urutan kerja

1. Baca SELURUH file NestJS modul Anda (controller, service, dto, dan
   file pendukung seperti workbook/site-defaults).
2. Port PERILAKU 1:1 termasuk pesan error Indonesia dan efek samping
   (audit log, notifikasi, update baris terkait).
3. Jangan mengubah file di luar modul Anda (models, helpers, routes
   sudah disediakan). Bila butuh helper baru, taruh di `app/Support`.
4. Pastikan tidak ada error sintaks: jalankan
   `C:\laragon\bin\php\php-8.3.36-Win32-vs16-x64\php.exe -l <file>` untuk
   setiap file yang Anda tulis.
