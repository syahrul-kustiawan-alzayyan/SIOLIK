# SIOLIK Theme Redesign — Task Breakdown

Status: **selesai — T00–T14, T16–T18 dikerjakan; T15 opsional tidak dikerjakan**  
Branch: `main`  
Baseline: `3c02168`  
Assets: `Assets/SIOLIK Full.png`, `Assets/SIOLIK.png`

> Catatan: file ini adalah daftar tugas. Jangan mengubah file asli di `Assets/`; semua aset web disalin dan dioptimasi ke `apps/web/public/brand/`.

---

## 1. Tujuan

Mengganti identitas dan tema visual aplikasi dari **LabOps** menjadi **SIOLIK — Sistem Informasi Operasional Laboratorium Ilmu Komputer**, dengan:

- nuansa biru terang yang konsisten dengan logo;
- bahasa visual ilmu komputer yang tetap rapi untuk aplikasi operasional;
- diagram/metrik di setiap dashboard peran;
- tidak mengubah aturan bisnis, scope akses, status absensi, atau alur validasi QR.

---

## 2. Prinsip yang dipertahankan

- `KAPRODI` tetap hanya melihat prodi dari JWT.
- `DEKAN` tetap read-only lintas prodi.
- Validasi absensi tetap hanya lewat QR yang dipindai KM kelas.
- Status absensi tetap `HADIR` / `TIDAK_HADIR`.
- `ApplicationStatus` tetap `PROSES` / `DITERIMA` / `DITOLAK`.
- Jangan menyentuh tiga file pengguna:
  - `Data Instruktur dan Asisten.xlsx`
  - `Inventaris Labkom ITG 2026.docx`
  - `Jadwal Penggunaan Ruang Praktikum 2026-2027-1.xlsx`
- Jangan push ke remote.

---

## 3. Arah visual

**Keywords:** Terang, Biru Sistem, Presisi Teknis, Ringkas, Terpercaya.

- Canvas terang, kartu putih, border biru muda.
- Navy untuk identitas, biru electric untuk aksi, cyan untuk aksen/aktif.
- Grid/circuit pattern hanya di area brand, bukan di tabel/chart.
- Label teknis memakai `--font-mono` secara terbatas.
- Tidak memakai glassmorphism, bento generik, gradient ungu, atau dekorasi berlebihan.

### Palet usulan

| Token | Nilai | Fungsi |
|---|---:|---|
| `--ink` | `#102A54` | teks utama |
| `--ink-soft` | `#405879` | teks sekunder |
| `--paper` | `#F4F8FE` | canvas |
| `--surface` | `#FFFFFF` | kartu |
| `--surface-2` | `#EEF5FF` | surface sekunder |
| `--line` | `#D8E5F5` | border |
| `--line-strong` | `#B6CDEF` | border aktif |
| `--petrol` | `#071F4D` | navy brand |
| `--petrol-600` | `#0B63D6` | biru utama |
| `--petrol-050` | `#EAF3FF` | biru sangat muda |
| `--signal` | `#D97706` | perhatian |
| `--danger` | `#C0342B` | error/destruktif |
| `--ok` | `#0F7A5A` | sukses/hadir |
| `--brand-cyan` | `#12B8C6` | aksen chart/aktif |
| `--chart-grid` | `#E3EDF9` | garis chart |
| `--chart-muted` | `#9CB6D9` | data netral |

---

## 4. Urutan eksekusi

```text
T00 Baseline
  -> T01 Assets
  -> T02 Identity
  -> T03 Brand placement
  -> T04 Tokens
  -> T05 Component skin
  -> T06 Texture/type
  -> T07 Icons
  -> T08 Chart primitives
  -> T09 Data adapters
  -> T10 Dashboard /dashboard
  -> T11 Dashboard /koordinator
  -> T12 Dashboard /kaprodi
  -> T13 Dashboard /dekan
  -> T14 Dashboard /instruktur
  -> T15 Optional secondary charts
  -> T16 E2E
  -> T17 Accessibility/responsive
  -> T18 Final verification
```

---

## T00 — Baseline dan guardrail

**Tujuan:** memastikan pekerjaan tema tidak mencampur perubahan bisnis yang belum terkait.

**Langkah:**
- Catat commit aktif dan status kerja.
- Pastikan `Assets/` dan tiga file dokumen pengguna tidak diubah.
- Jalankan baseline:
  - `npx tsc --noEmit` di `apps/web`
  - `npx tsc --noEmit` di `apps/api`
  - `npx next build`
  - `npx playwright test --reporter=line`
- Simpan hasil baseline untuk pembanding.

**Files:** tidak ada perubahan kode.

**Acceptance:**
- Baseline lolos atau kegagalan yang sudah ada tercatat.
- Tidak ada file pengguna yang masuk staging.

---

## T01 — Pipeline aset brand

**Tujuan:** menyediakan aset web yang ringan dan tajam tanpa mengubah file asli.

**Langkah:**
- Copy `Assets/SIOLIK.png` ke `apps/web/public/brand/siolik-icon.png`.
- Copy `Assets/SIOLIK Full.png` ke `apps/web/public/brand/siolik-full.png`.
- Optimasi ukuran:
  - icon: 512×512 dan 192×192;
  - full logo: lebar maksimal 960px, format PNG/WebP;
  - apple touch icon: 180×180;
  - maskable icon: 512×512 dengan padding aman.
- Generate ulang:
  - `apps/web/public/icon-192.png`
  - `apps/web/public/icon-512.png`
  - `apps/web/public/icon-maskable-512.png`
  - `apps/web/public/apple-touch-icon.png`
  - `apps/web/src/app/icon.png`
- Ganti `apps/web/src/app/icon.svg` dengan mark SIOLIK sederhana, atau hapus referensinya secara konsisten.

**Acceptance:**
- Tidak ada file di `Assets/` yang berubah.
- Ukuran halaman tidak membengkak; full logo tidak dimuat di rail collapsed.
- Semua ikon tampil tajam di 16/32/192/512px.

---

## T02 — Rename identitas aplikasi

**Tujuan:** nama SIOLIK muncul konsisten di metadata, navigasi, login, halaman publik, manifest, dan E2E.

**Files:**
- `apps/web/src/app/layout.tsx`
- `apps/web/public/manifest.webmanifest`
- `apps/web/src/components/Chrome.tsx`
- `apps/web/src/components/PublicShell.tsx`
- `apps/web/src/app/login/page.tsx`
- `apps/web/src/app/page.tsx`
- `README.md`
- `PRD SIOLIK Ilkom ITG.md` (dahulu `PRD LabOps Ilkom ITG.md`)
- `e2e/public.spec.ts`
- `e2e/auth.spec.ts`

**Langkah:**
- Judul default: `SIOLIK — Sistem Informasi Operasional Laboratorium Ilmu Komputer ITG`.
- Template: `%s · SIOLIK Ilkom ITG`.
- `applicationName`: `SIOLIK`.
- Manifest `name` / `short_name`: `SIOLIK`.
- Rail: `SIOLIK` + sub `Ilkom ITG`.
- Login: `Masuk ke SIOLIK`.
- Footer publik: `SIOLIK · sistem operasional laboratorium`.
- Update assertion E2E yang masih mencari `LabOps`.

**Acceptance:**
- Tidak ada teks `LabOps` yang terlihat pengguna.
- Metadata, manifest, tab title, dan login konsisten.
- E2E lama diperbarui, bukan dihapus.

---

## T03 — Penempatan logo dan brand responsif

**Tujuan:** logo dipakai di tempat yang tepat tanpa merusak layout rail.

**Langkah:**
- Rail collapsed: icon SIOLIK 32–40px.
- Rail expanded: icon + wordmark `SIOLIK`.
- Login aside: full logo atau icon + wordmark, dengan kontras memadai.
- Landing/hero: full logo secukupnya; jangan mengulang logo di setiap section.
- Public nav/mobile: icon + teks.
- Tambahkan `alt` yang bermakna; logo dekoratif memakai `alt=""`.

**Acceptance:**
- Logo tidak gepeng/terpotong di 100px, 252px, 768px, dan 390px.
- Rasio asli dipertahankan.
- Full logo tidak menyebabkan horizontal overflow.

---

## T04 — Token warna dan foundation CSS

**Tujuan:** mengganti tema tanpa rename token yang dipakai banyak komponen.

**Files:**
- `apps/web/src/app/globals.css`

**Langkah:**
- Ubah nilai `:root` sesuai palet.
- Pertahankan nama token lama sebagai alias kompatibilitas.
- Tambahkan token chart di blok yang sama.
- Sesuaikan `::selection`, `:focus-visible`, `body`, link, dan skip-link.
- Pastikan kontras teks utama minimal WCAG AA.

**Acceptance:**
- Tidak ada komponen yang kehilangan warna karena token hilang.
- Fokus keyboard terlihat jelas.
- Teks di atas biru/navy tetap terbaca.

---

## T05 — Skin komponen inti

**Tujuan:** seluruh komponen terasa satu sistem, bukan hanya halaman depan.

**Cakupan:**
- rail dan topbar;
- tombol primer/sekunder/ghost;
- kartu, card-head, divider;
- form, input, select, textarea;
- tabel, header tabel, zebra/hover;
- badge status;
- alert success/warning/danger/info;
- modal dan dialog konfirmasi;
- pagination;
- skeleton/loading;
- empty state;
- chip dan link aksi.

**Acceptance:**
- Hover, focus, active, disabled, loading, error, dan empty state konsisten.
- Tidak ada `window.confirm` baru.
- Modal tetap memakai komponen bersama.
- Pagination tetap memakai `onChange(page, pageSize)`.

---

## T06 — Tekstur dan tipografi ilmu komputer

**Tujuan:** nuansa komputer terasa halus, bukan tema "hacker" yang mengganggu.

**Langkah:**
- Tambahkan grid/circuit pattern tipis pada rail, auth aside, dan hero publik.
- Gunakan `--font-mono` untuk label teknis, kode MK, nomor tiket, dan nilai chart.
- Gunakan eyebrow style seperti `> SIOLIK / OPERASIONAL LAB` secara terbatas.
- Gunakan nomor section `01`, `02`, `03` hanya di landing/panel, bukan di tabel.
- Pastikan pola tidak menurunkan kontras teks.

**Acceptance:**
- Tidak ada pola di belakang tabel atau chart yang mengganggu.
- Tidak ada efek neon/glow berlebihan.
- Tampilan tetap terang dan profesional.

---

## T07 — Sistem ikon

**Tujuan:** ikon mendukung tema ilmu komputer tanpa memecah komponen lama.

**Files:**
- `apps/web/src/components/Icon.tsx`
- `apps/web/src/components/Chrome.tsx`

**Ikon baru:**
- `terminal`
- `code`
- `cpu`
- `database`
- `network`
- `server`
- `binary`
- `circuit`
- `scan-line`

**Remap NAV:**
- Dasbor → `terminal`
- Mata Kuliah → `code`
- Lab → `cpu`
- Inventaris → `database`
- Prodi/Laporan → `network`
- Absensi → `scan-line` (keputusan implementasi: lebih jelas sebagai aksi pindai; menyimpang dari catatan awal `qr`)
- Insentif → `binary`
- Jejak Audit → tetap `shield`

**Acceptance:**
- Semua ikon memakai `viewBox="0 0 24 24"`, stroke 1.75, dan `aria-hidden`.
- Ikon lama tetap tersedia agar tidak ada import yang rusak.
- Ukuran 14/16/18/22px tetap tajam.

---

## T08 — Chart primitives

**Tujuan:** membuat chart ringan, accessible, dan konsisten tanpa dependency baru.

**Files baru:**
- `apps/web/src/components/charts/ChartCard.tsx`
- `apps/web/src/components/charts/DonutGauge.tsx`
- `apps/web/src/components/charts/BarChart.tsx`
- `apps/web/src/components/charts/StackedBar.tsx`
- `apps/web/src/components/charts/TrendChart.tsx`
- `apps/web/src/components/charts/ProgressTrack.tsx`

**Spesifikasi:**
- `ChartCard`: judul, catatan, legend, slot aksi, `min-height` 260px.
- `DonutGauge`: 132px, stroke 14px, nilai tengah mono.
- `BarChart`: bar 10–12px, gap 8px, label nilai di ujung.
- `StackedBar`: segmen HADIR/TIDAK_HADIR atau kondisi aset.
- `TrendChart`: hanya dipakai jika data per hari tersedia.
- `ProgressTrack`: rasio kelas tercatat/validasi/tarif.

**State wajib:**
- loading skeleton;
- empty `BELUM ADA DATA`;
- error + retry;
- hover/focus tooltip;
- `role="img"` + `aria-label`;
- legend teks, bukan warna saja.

**Acceptance:**
- Chart tidak menggunakan data palsu.
- Chart bisa dirender tanpa `window`.
- Tidak ada horizontal overflow pada 390px.
- Semua nilai dapat dibaca screen reader lewat label/tabel alternatif bila perlu.

---

## T09 — Data adapter dashboard

**Tujuan:** memisahkan pemetaan API dari komponen visual.

**File baru:**
- `apps/web/src/lib/dashboard-charts.ts`

**Langkah:**
- Definisikan tipe series: `donut`, `bar`, `stacked`, `trend`, `progress`.
- Map data existing:
  - `/reports/dashboard`
  - `/reports/weekly`
  - `/attendance/kaprodi/recap`
  - data koordinator yang sudah dimuat
  - data instruktur yang sudah dimuat
- Jangan memanggil `/reports/dashboard` untuk `USER`; endpoint itu tidak mengizinkan role `USER`.
- Untuk `USER`, hitung chart dari `/bookings` dan `/schedules/mine`.
- Pastikan periode berjalan ikut terbawa.

**Acceptance:**
- Adapter tidak melakukan fetch sendiri.
- Semua angka bisa ditelusuri ke response API.
- `0` dan `null/tidak ada data` dibedakan.

---

## T10 — Dashboard `/dashboard`

**Role:** `ADMIN_SYSTEM`, `USER`, `LEADER`.

**Diagram:**
- Donut status peminjaman: diajukan/disetujui/ditolak/dibatalkan.
- Bar status kendala.
- Progress cakupan absensi pekan ini.
- Untuk `USER`: ringkasan peminjaman dan jadwal pribadi.

**Sumber:**
- admin/leader: `/reports/dashboard`, `/reports/weekly`;
- user: `/bookings`, `/schedules/mine`.

**Acceptance:**
- Manager dan non-manager melihat chart yang relevan, bukan chart kosong.
- Chart tidak memunculkan data di luar scope pengguna.
- Layout tetap rapi saat data kosong.

---

## T11 — Dashboard `/koordinator`

**Diagram:**
- Stacked bar kondisi aset per lab: baik/perlu perawatan/rusak/dihapuskan.
- Donut status peminjaman.
- Bar status lamaran rekrutmen.
- Ringkasan beban lab/ruangan bila data tersedia.

**Sumber:** `dashboard`, `rooms`, `applications`, `today`.

**Acceptance:**
- Angka chart sama dengan tabel/ringkasan yang sudah ada.
- Tidak ada chart yang menghitung ulang dengan rumus berbeda.
- Legenda aset dapat dipindai cepat.

---

## T12 — Dashboard `/kaprodi`

**Diagram:**
- Donut kehadiran tim pengajar: hadir/tidak hadir.
- Horizontal bar kehadiran per mata kuliah.
- Stacked bar hadir/tidak hadir per lab.
- Progress kelas tercatat dan validasi KM.

**Sumber:** `recap.summary`, `recap.courses`, `attByLab`.

**Acceptance:**
- Hanya data prodi dari JWT.
- Chart tetap benar saat `attendance = 0`.
- Tidak ada query `prodiId` dari klien untuk kaprodi.

---

## T13 — Dashboard `/dekan`

**Diagram:**
- Grouped bar tingkat kehadiran per prodi.
- Stacked bar komposisi hadir/tidak hadir per prodi.
- Donut total catatan lintas prodi.
- Bar jumlah mata kuliah per prodi.

**Sumber:** `rows[].recap.summary`, `totals`.

**Acceptance:**
- Tetap read-only.
- Filter prodi memengaruhi chart dan tabel secara konsisten.
- Tidak ada tombol tulis baru.
- Hanya satu `h1` di halaman.

---

## T14 — Dashboard `/instruktur`

**Diagram:**
- Donut kehadiran kelas sendiri.
- Bar kehadiran per mata kuliah.
- Progress sesi tervalidasi / belum divalidasi.
- Ringkasan sesi hari ini.

**Sumber:** `courses`, `sessions`, `totals`, `todaySchedules`.

**Acceptance:**
- Hanya data pengajar yang login.
- Asisten dosen melihat data yang sama dengan instruktur, tanpa akses tulis baru.
- Chart tidak menduplikasi timeline jadwal secara berlebihan.

---

## T15 — Chart sekunder opsional

**Kandidat:**
- `/attendance/admin`: donut kehadiran dan bar per MK.
- `/insentif`: bar nominal per pengajar, progress tarif belum diatur.
- `/reports`: trend penggunaan lab.
- `/bugs`: donut status bug.

**Aturan:** kerjakan hanya setelah lima dashboard utama stabil. Jangan menambah chart ke halaman yang datanya belum siap.

---

## T16 — E2E dan test baru

**Files:**
- `e2e/public.spec.ts`
- `e2e/auth.spec.ts`
- `e2e/theme.spec.ts` (baru)
- `e2e/dashboard-charts.spec.ts` (baru)

**Test wajib:**
- Landing menampilkan `SIOLIK`.
- Login menampilkan `Masuk ke SIOLIK`.
- Tidak ada teks `LabOps` pada halaman publik/login.
- Rail memakai brand SIOLIK.
- Setiap dashboard peran menampilkan minimal satu chart `role="img"`.
- Chart punya `aria-label`.
- Tidak ada horizontal overflow di 390px.
- Empty state chart tampil saat data kosong.
- Alur QR dan validasi absensi tetap lolos.

**Acceptance:**
- `npx playwright test --reporter=line` lolos.
- Tidak ada selector yang bergantung pada warna/ikon saja.

---

## T17 — Accessibility dan responsive audit

**Checklist:**
- Kontras teks minimal 4.5:1.
- Focus ring terlihat di rail, tombol, input, chart, dan modal.
- Semua chart punya label teks.
- Warna tidak menjadi satu-satunya pembeda status.
- Navigasi keyboard modal dan dialog konfirmasi tetap benar.
- Layout 390px, 768px, 1024px, 1440px tidak overflow.
- Reduced motion: animasi reveal tidak wajib.
- `prefers-reduced-motion` dihormati.

---

## T18 — Verifikasi akhir dan commit

**Commands:**
```powershell
cd apps/web
npx tsc --noEmit
npx next build

cd ../api
npx tsc --noEmit

cd ../..
npx playwright test --reporter=line
```

**Cek tambahan:**
- `git diff --check`
- grep `LabOps` untuk memastikan tidak ada teks yang tampil.
- cek file pengguna tetap untracked dan tidak berubah.
- bersihkan data uji.
- commit tanpa push.

**Acceptance:**
- Build dan typecheck bersih.
- E2E penuh lolos.
- Tidak ada file pengguna yang ikut ter-commit.
- Commit message jelas: `feat(ui): terapkan tema SIOLIK dan diagram dashboard`.

---

## 5. Skill pendukung yang ditemukan

Kandidat dari `deep-skill-finder`:

1. `frontend` — panduan React/Next.js, dashboard, responsive, accessible UI.
2. `react` — debugging komponen, state, render, performa.
3. `ui-ux-pro-max-2` — 20 pola chart, dashboard, design system, accessibility.
4. `accessibility` — WCAG 2.1 AA, ARIA, fokus, screen reader.
5. `svg` — SVG yang accessible dan optimasi path untuk chart/ikon.

Catatan: `svg` berasal dari pencarian khusus diagram; empat lainnya berasal dari pencarian utama UI/frontend.

---

## 6. Definition of Done

- [x] Nama SIOLIK konsisten di seluruh UI dan metadata.
- [x] Logo tampil tajam dan proporsional.
- [x] Tema biru terang konsisten di semua halaman.
- [x] Ikon ilmu komputer dipakai secara konsisten.
- [x] Lima dashboard peran punya diagram yang relevan.
- [x] Chart accessible, punya empty/loading state; error ditangani retry di level halaman.
- [x] Tidak ada perubahan aturan akses/bisnis.
- [x] Typecheck, build, dan E2E lolos (70 test; health api 200 / web 200).
- [x] Tidak ada file pengguna yang tersentuh.
- [x] Commit dibuat tanpa push.
