<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Application;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\RecruitmentPeriod;
use App\Models\Schedule;
use App\Models\User;
use App\Support\UserScope;

/**
 * Port dari apps/api/src/recruitment/recruitment.service.ts: periode
 * rekrutmen instruktur/asisten dosen, lamaran internal (akun kampus) dan
 * lamaran publik (tanpa akun), beserta pemrosesan status DITERIMA.
 */
class RecruitmentService
{
    private const APPLICATION_STATUSES = ['PROSES', 'DITERIMA', 'DITOLAK'];

    private const APPLICATION_STATUS_LABEL = [
        'PROSES' => 'Proses',
        'DITERIMA' => 'Diterima',
        'DITOLAK' => 'Ditolak',
    ];

    public function __construct(
        private AuditService $audit,
        private NotificationsService $notif,
    ) {}

    private static function positionLabel(string $tipe): string
    {
        return $tipe === 'INSTRUKTUR' ? 'Instruktur' : 'Asisten Dosen';
    }

    /**
     * Truthiness ala JavaScript untuk port 1:1 (`nilai: data.nilai ? ... : null`).
     * Yang falsy: null, false, 0/0.0, dan string kosong "". Berbeda dengan
     * `empty()` PHP, string "0" di JS bernilai truthy.
     */
    private static function jsTruthy(mixed $value): bool
    {
        if ($value === null || $value === false || $value === '') {
            return false;
        }
        if (is_int($value) || is_float($value)) {
            return $value != 0;
        }

        return true;
    }

    // ── Periods ──────────────────────────────────────────────────────────────

    public function findPeriods(?string $status = null, ?string $periodeId = null): array
    {
        $query = RecruitmentPeriod::query();
        if ($status) {
            $query->where('status', $status);
        }
        if ($periodeId) {
            $query->where('periodeId', $periodeId);
        }

        return $query
            ->orderByDesc('createdAt')
            ->withCount('applications')
            ->get()
            ->map(function (RecruitmentPeriod $period) {
                $data = $period->toArray();
                $count = $data['applications_count'] ?? 0;
                unset($data['applications_count']);
                $data['_count'] = ['applications' => $count];

                return $data;
            })
            ->all();
    }

    /** Periode yang masih dibuka dan belum lewat tenggat, untuk halaman informasi publik. */
    public function findOpenPeriods(): array
    {
        return RecruitmentPeriod::query()
            ->where('status', 'DIBUKA')
            ->where('tenggat', '>=', now())
            ->orderBy('tenggat')
            ->withCount('applications')
            ->get(['id', 'posisi', 'tipe', 'mataKuliah', 'kuota', 'persyaratan', 'tenggat'])
            ->map(function (RecruitmentPeriod $period) {
                $data = $period->toArray();
                $count = $data['applications_count'] ?? 0;
                unset($data['applications_count']);
                $data['_count'] = ['applications' => $count];

                return $data;
            })
            ->all();
    }

    public function findPeriod(string $id)
    {
        return RecruitmentPeriod::query()
            ->where('id', $id)
            ->with(['applications.pelamar:id,nama,email'])
            ->first();
    }

    public function createPeriod(array $data, string $actorId): RecruitmentPeriod
    {
        $tipe = ($data['tipe'] ?? null) === 'INSTRUKTUR' ? 'INSTRUKTUR' : 'ASISTEN_DOSEN';
        $periodeId = self::jsTruthy($data['periodeId'] ?? null) ? $data['periodeId'] : $this->currentPeriodeId();

        $period = RecruitmentPeriod::create([
            'posisi' => self::positionLabel($tipe),
            'tipe' => $tipe,
            'mataKuliah' => $data['mataKuliah'] ?? null,
            'kuota' => (int) ($data['kuota'] ?? 0),
            'persyaratan' => $data['persyaratan'] ?? null,
            'tenggat' => $data['tenggat'] ?? null,
            'status' => 'DIBUKA',
            'periodeId' => $periodeId,
        ]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'CREATE_RECRUITMENT_PERIOD',
            'objectType' => 'RecruitmentPeriod',
            'objectId' => $period->id,
            'newValue' => $period->toArray(),
        ]);

        return $period;
    }

    /** ID periode akademik yang sedang berjalan, dipakai sebagai default rekrutmen baru. */
    private function currentPeriodeId(): ?string
    {
        return Periode::idBerjalanSekarang();
    }

    public function updatePeriod(string $id, array $data, string $actorId): RecruitmentPeriod
    {
        $period = RecruitmentPeriod::find($id);
        if (! $period) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        $before = $period->toArray();

        $tipe = self::jsTruthy($data['tipe'] ?? null)
            ? ($data['tipe'] === 'INSTRUKTUR' ? 'INSTRUKTUR' : 'ASISTEN_DOSEN')
            : null;

        // Prisma mengabaikan field `undefined`; hanya key yang benar-benar
        // ada di body yang diperbarui.
        $attributes = [];
        if ($tipe !== null) {
            $attributes['posisi'] = self::positionLabel($tipe);
            $attributes['tipe'] = $tipe;
        }
        if (array_key_exists('mataKuliah', $data)) {
            $attributes['mataKuliah'] = $data['mataKuliah'];
        }
        if (self::jsTruthy($data['kuota'] ?? null)) {
            $attributes['kuota'] = (int) $data['kuota'];
        }
        if (array_key_exists('persyaratan', $data)) {
            $attributes['persyaratan'] = $data['persyaratan'];
        }
        if (self::jsTruthy($data['tenggat'] ?? null)) {
            $attributes['tenggat'] = $data['tenggat'];
        }
        if (array_key_exists('status', $data)) {
            $attributes['status'] = $data['status'];
        }
        if (array_key_exists('periodeId', $data)) {
            $attributes['periodeId'] = $data['periodeId'];
        }
        if ($attributes !== []) {
            $period->update($attributes);
        }

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_RECRUITMENT_PERIOD',
            'objectType' => 'RecruitmentPeriod',
            'objectId' => $id,
            'oldValue' => $before,
            'newValue' => $period->toArray(),
        ]);

        return $period;
    }

    public function closePeriod(string $id, string $actorId): RecruitmentPeriod
    {
        return $this->updatePeriod($id, ['status' => 'DITUTUP'], $actorId);
    }

    // ── Applications ─────────────────────────────────────────────────────────

    public function apply(array $data, string $pelamarId): Application
    {
        $period = RecruitmentPeriod::find($data['periodId'] ?? null);
        if (! $period) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        if ($period->status !== 'DIBUKA') {
            throw ApiException::badRequest('Periode rekrutmen sudah ditutup');
        }
        if (now()->gt($period->tenggat)) {
            throw ApiException::badRequest('Tenggat lamaran sudah lewat');
        }
        $existing = Application::query()
            ->where('periodId', $data['periodId'])
            ->where('pelamarId', $pelamarId)
            ->first();
        if ($existing) {
            throw ApiException::badRequest('Anda sudah melamar pada periode ini');
        }

        $app = Application::create([
            'periodId' => $data['periodId'],
            'pelamarId' => $pelamarId,
            'mataKuliahDilamar' => $data['mataKuliahDilamar'] ?? null,
            'motivasi' => $data['motivasi'] ?? null,
            'nilai' => self::jsTruthy($data['nilai'] ?? null) ? (float) $data['nilai'] : null,
            'ketersediaan' => $data['ketersediaan'] ?? null,
            'cvUrl' => $data['cvUrl'] ?? null,
            'transkripUrl' => $data['transkripUrl'] ?? null,
            'status' => 'PROSES',
        ]);

        $this->audit->log([
            'actorId' => $pelamarId,
            'action' => 'APPLY_RECRUITMENT',
            'objectType' => 'Application',
            'objectId' => $app->id,
            'newValue' => $app->toArray(),
        ]);

        $this->notifyCoordinators("Lamaran baru untuk {$period->posisi}");

        return $app;
    }

    public function findApplications(array $q)
    {
        $query = Application::query()->whereNull('deletedAt');
        if (! empty($q['periodId'])) {
            $query->where('periodId', $q['periodId']);
        }
        if (! empty($q['status'])) {
            $query->where('status', $q['status']);
        }
        if (! empty($q['periodeId'])) {
            $query->whereHas('period', fn ($p) => $p->where('periodeId', $q['periodeId']));
        }

        return $query
            ->with([
                'pelamar:id,nama,email',
                'period:id,posisi,mataKuliah,periodeId',
            ])
            ->orderByDesc('createdAt')
            ->get();
    }

    public function findMyApplications(string $userId)
    {
        return Application::query()
            ->where('pelamarId', $userId)
            ->whereNull('deletedAt')
            ->with(['period:id,posisi,mataKuliah,tenggat,status'])
            ->orderByDesc('createdAt')
            ->get();
    }

    /**
     * Lamaran dari halaman informasi publik (tanpa akun kampus).
     * Semua berkas wajib diunggah dan pernyataan kebenaran data wajib dicentang.
     */
    public function applyPublic(array $data): array
    {
        $period = RecruitmentPeriod::find($data['periodId'] ?? null);
        if (! $period) {
            throw ApiException::notFound('Periode rekrutmen tidak ditemukan');
        }
        if ($period->status !== 'DIBUKA') {
            throw ApiException::badRequest('Periode rekrutmen sudah ditutup');
        }
        if (now()->gt($period->tenggat)) {
            throw ApiException::badRequest('Tenggat lamaran sudah lewat');
        }

        $tipe = $period->tipe;
        $namaLengkap = trim((string) ($data['namaLengkap'] ?? ''));
        $email = mb_strtolower(trim((string) ($data['emailKontak'] ?? '')));
        $noWhatsapp = preg_replace('/[^\d+]/', '', (string) ($data['noWhatsapp'] ?? ''));
        $mataKuliahDilamar = $period->mataKuliah;
        $nim = self::jsTruthy($data['nim'] ?? null) ? trim((string) $data['nim']) : '';
        $gelar = self::jsTruthy($data['gelar'] ?? null) ? trim((string) $data['gelar']) : '';

        if ($namaLengkap === '') {
            throw ApiException::badRequest('Nama lengkap wajib diisi');
        }
        if (! preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email)) {
            throw ApiException::badRequest('Format email tidak valid');
        }
        if (! preg_match('/^\+?\d{9,15}$/', $noWhatsapp)) {
            throw ApiException::badRequest('Nomor WhatsApp tidak valid');
        }
        if (! self::jsTruthy($mataKuliahDilamar)) {
            throw ApiException::badRequest('Mata kuliah praktikum wajib diisi');
        }
        if ($tipe === 'ASISTEN_DOSEN' && $nim === '') {
            throw ApiException::badRequest('NIM wajib diisi untuk asisten dosen');
        }
        if ($tipe === 'INSTRUKTUR' && $gelar === '') {
            throw ApiException::badRequest('Gelar wajib diisi untuk instruktur');
        }

        $suratLamaranUrl = trim((string) ($data['suratLamaranUrl'] ?? ''));
        $cvUrl = trim((string) ($data['cvUrl'] ?? ''));
        $transkripUrl = trim((string) ($data['transkripUrl'] ?? ''));
        if ($suratLamaranUrl === '' || $cvUrl === '' || $transkripUrl === '') {
            throw ApiException::badRequest('Surat lamaran, CV, dan transkrip nilai wajib diunggah');
        }
        if (($data['pernyataan'] ?? null) !== true) {
            throw ApiException::badRequest('Anda harus menyetujui pernyataan kebenaran data');
        }

        $existing = Application::query()
            ->where('periodId', $data['periodId'])
            ->where('emailKontak', $email)
            ->whereNull('deletedAt')
            ->first();
        if ($existing) {
            throw ApiException::badRequest('Email ini sudah melamar pada periode tersebut');
        }

        $app = Application::create([
            'periodId' => $data['periodId'],
            'pelamarId' => null,
            'tipe' => $tipe,
            'namaLengkap' => $namaLengkap,
            'emailKontak' => $email,
            'nim' => $nim !== '' ? $nim : null,
            'gelar' => $gelar !== '' ? $gelar : null,
            'noWhatsapp' => $noWhatsapp,
            'mataKuliahDilamar' => $mataKuliahDilamar,
            'motivasi' => self::jsTruthy($data['motivasi'] ?? null) ? (string) $data['motivasi'] : null,
            'suratLamaranUrl' => $suratLamaranUrl,
            'cvUrl' => $cvUrl,
            'transkripUrl' => $transkripUrl,
            'pernyataan' => true,
            'status' => 'PROSES',
        ]);

        $this->notifyCoordinators("Lamaran publik baru untuk {$period->posisi} — {$namaLengkap}");

        return [
            'id' => $app->id,
            'status' => $app->status,
            'message' => 'Lamaran berhasil dikirim',
        ];
    }

    /** Cek status lamaran publik memakai email atau NIM (pencocokan persis, case-insensitive). */
    public function findPublicApplicationStatus(string $emailOrNim): array
    {
        $key = mb_strtolower(trim($emailOrNim));
        if ($key === '') {
            throw ApiException::badRequest('Email atau NIM wajib diisi.');
        }
        if (mb_strlen($key) > 150) {
            throw ApiException::badRequest('Email atau NIM terlalu panjang.');
        }

        // Pencocokan harus persis: wildcard SQL (% / _) atau potongan teks
        // tidak boleh dipakai untuk mengenumerasi lamaran orang lain.
        $apps = Application::query()
            ->whereNull('deletedAt')
            ->where(function ($q) use ($key) {
                $q->whereRaw('LOWER(`emailKontak`) = ?', [$key])
                    ->orWhereRaw('LOWER(`nim`) = ?', [$key]);
            })
            ->with(['period:id,posisi,mataKuliah,tenggat,status'])
            ->orderByDesc('createdAt')
            ->get();

        // Respons publik hanya memuat informasi status; identitas pelamar
        // (email, NIM, nama) dan catatan penilaian internal tidak dikirim.
        return $apps
            ->map(fn (Application $a) => [
                'id' => $a->id,
                'status' => $a->status,
                'posisi' => $a->period?->posisi,
                'mataKuliah' => $a->period?->mataKuliah,
                'tenggat' => $a->period?->tenggat,
                'periodeStatus' => $a->period?->status,
                'createdAt' => $a->createdAt,
                'updatedAt' => $a->updatedAt,
            ])
            ->all();
    }

    public function updateStatus(string $id, ?string $rawStatus, ?string $catatan, string $actorId): ?Application
    {
        $app = Application::query()->with('period')->find($id);
        if (! $app) {
            throw ApiException::notFound('Lamaran tidak ditemukan');
        }

        $normalized = strtoupper(trim((string) $rawStatus));
        if (! in_array($normalized, self::APPLICATION_STATUSES, true)) {
            throw ApiException::badRequest('Status tidak valid. Gunakan: '.implode(', ', self::APPLICATION_STATUSES));
        }
        $status = $normalized;

        $oldStatus = $app->status;

        // Saat menerima lamaran, pastikan kuota periode belum tercapai.
        if ($status === 'DITERIMA' && $oldStatus !== 'DITERIMA') {
            $periode = $app->period;
            if ($periode) {
                $kuota = (int) ($periode->kuota ?? 0);
                if ($kuota > 0) {
                    $sudahDiterima = Application::query()
                        ->where('periodId', $periode->id)
                        ->where('status', 'DITERIMA')
                        ->where('id', '!=', $id)
                        ->count();
                    if ($sudahDiterima >= $kuota) {
                        throw ApiException::badRequest(
                            "Kuota periode {$periode->posisi} - {$periode->mataKuliah} sudah penuh ({$kuota}). Tidak dapat menerima lamaran baru."
                        );
                    }
                }
            }
        }

        $app->update(['status' => $status, 'catatanPenilaian' => $catatan]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_APPLICATION_STATUS',
            'objectType' => 'Application',
            'objectId' => $id,
            'oldValue' => ['status' => $oldStatus],
            'newValue' => ['status' => $status],
        ]);

        if ($app->pelamarId) {
            $label = mb_strtolower(self::APPLICATION_STATUS_LABEL[$status]);
            $this->notif->create($app->pelamarId, 'LAMARAN_STATUS', "Lamaran Anda berstatus {$label}");
        }

        // Terima lamaran: instruktur menjadi akun pengguna; asisten dosen hanya
        // dicatat sebagai data teks pada mata kuliah & jadwal (bukan akun login).
        if ($status === 'DITERIMA') {
            $this->processAcceptedApplication($app);
        }

        // Kembalikan data terbaru agar pelamarId hasil pembuatan akun ikut terlihat.
        return Application::find($id);
    }

    public function markProcess(string $id, ?string $catatan, string $actorId): Application
    {
        $app = Application::find($id);
        if (! $app) {
            throw ApiException::notFound('Lamaran tidak ditemukan');
        }

        $oldStatus = $app->status;
        $app->update(['status' => 'PROSES', 'catatanPenilaian' => $catatan]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_APPLICATION_STATUS',
            'objectType' => 'Application',
            'objectId' => $id,
            'oldValue' => ['status' => $oldStatus],
            'newValue' => ['status' => 'PROSES'],
        ]);

        if ($app->pelamarId) {
            $this->notif->create($app->pelamarId, 'LAMARAN_STATUS', 'Lamaran Anda berstatus proses');
        }

        return $app;
    }

    // ── Internal: pemrosesan lamaran DITERIMA ────────────────────────────────

    private function processAcceptedApplication(Application $app): void
    {
        $tipe = $app->tipe ?? $app->period?->tipe;
        $courseName = ! empty($app->period?->mataKuliah) ? $app->period->mataKuliah : $app->mataKuliahDilamar;
        $course = $this->findCourseByName($courseName);

        if ($tipe === 'INSTRUKTUR') {
            $this->acceptInstruktur($app, $course);
        } elseif ($tipe === 'ASISTEN_DOSEN' && $course) {
            $this->acceptAsistenDosen($app, $course);
        }
    }

    /**
     * Cari mata kuliah berdasarkan nama. Cocok secara tepat (case-insensitive)
     * terlebih dahulu; jika tidak ada, gunakan pencarian fuzzy pada kata-kata
     * signifikan (melewati awalan umum seperti "Praktikum"/"Prak.") karena nama
     * mata kuliah pada periode rekrutmen tidak selalu sama persis dengan nama
     * yang tersimpan di tabel MataKuliah.
     */
    private function findCourseByName(?string $courseName): ?MataKuliah
    {
        if (! $courseName) {
            return null;
        }

        // 1. Cocok tepat, case-insensitive.
        $course = MataKuliah::query()
            ->whereRaw('LOWER(`nama`) = LOWER(?)', [$courseName])
            ->whereNull('deletedAt')
            ->first();

        if ($course) {
            return $course;
        }

        // 2. Fuzzy: kursus harus mengandung semua kata signifikan dari nama.
        $stopWords = ['praktikum', 'prak.', 'prak', '&', 'dan', 'di', 'the', 'of'];
        $words = array_unique(array_filter(
            explode(' ', $courseName),
            fn ($w) => ! in_array(mb_strtolower(trim($w, '.,-&')), $stopWords, true)
        ));

        if (count($words) === 0) {
            return null;
        }

        $query = MataKuliah::query()->whereNull('deletedAt');
        foreach ($words as $word) {
            $safe = addcslashes(trim($word), '%_\\');
            $query->whereRaw('LOWER(`nama`) LIKE LOWER(?) ESCAPE ?', ["%{$safe}%", '\\']);
        }

        return $query->first();
    }

    private function acceptInstruktur(Application $app, ?MataKuliah $course): void
    {
        $role = 'INSTRUKTUR';
        $userId = $app->pelamarId;

        // Pelamar publik belum punya akun. Buat akun otomatis agar data yang
        // diterima langsung tersambung ke halaman instruktur dan absensi.
        if (! $userId && $app->namaLengkap) {
            $nama = trim((string) $app->namaLengkap);
            $emailKontak = mb_strtolower(trim((string) ($app->emailKontak ?: '')));
            $email = $emailKontak ?: null;

            // Generate username otomatis dari nama: spasi jadi titik, tambahkan domain.
            $username = mb_strtolower(preg_replace('/[^a-z0-9]+/i', '.', trim($nama))).'@labops.local';
            $username = preg_replace('/\.+/', '.', $username);
            $username = trim($username, '.');

            // Cek existing user berdasarkan email atau username.
            $existingUser = User::query()
                ->where(function ($q) use ($emailKontak, $username) {
                    if ($emailKontak) {
                        $q->where('email', $emailKontak);
                    }
                    $q->orWhere('username', $username);
                })
                ->first();
            if ($existingUser) {
                $userId = $existingUser->id;
                if ($existingUser->deletedAt) {
                    $existingUser->update(['deletedAt' => null, 'status' => 'ACTIVE']);
                }
            } else {
                $passwordHash = password_hash('itg@garut', PASSWORD_BCRYPT);
                $periodeAwal = $this->periodeAwalUntukAkun($app);
                $created = User::create([
                    'nama' => $nama,
                    'email' => $email,
                    'username' => $username,
                    'passwordHash' => $passwordHash,
                    'role' => $role,
                    'subRoles' => [],
                    'scope' => UserScope::scopeFromRole($role),
                    'periodeId' => UserScope::isPerPeriodeRole($role) && $periodeAwal && UserScope::periodeBerjalan($periodeAwal)
                        ? $periodeAwal->id
                        : null,
                ]);
                $userId = $created->id;
                $this->notif->create($userId, 'AKUN_DIBUAT', 'Akun Anda dibuat otomatis dari hasil rekrutmen. Username: '.$username.', kata sandi awal: itg@garut');
            }
            $app->update(['pelamarId' => $userId]);
        }

        if (! $userId) {
            return;
        }

        $user = User::find($userId);
        if (! $user) {
            return;
        }

        $periodeRekrutmen = $app->period?->periodeId ?? $user->periodeId ?? null;
        $periodeId = null;
        if (UserScope::isPerPeriodeRole($role) && $periodeRekrutmen) {
            $periode = Periode::find($periodeRekrutmen);
            if ($periode && UserScope::periodeBerjalan($periode)) {
                $periodeId = $periode->id;
            }
        }
        $user->update([
            'role' => $role,
            'subRoles' => [],
            'scope' => UserScope::scopeFromRole($role),
            'periodeId' => $periodeId,
        ]);

        if ($course) {
            $course->update(['instrukturId' => $userId]);
            $schedules = Schedule::query()
                ->where('mataKuliahId', $course->id)
                ->whereNull('deletedAt')
                ->where('status', 'AKTIF')
                ->get();
            foreach ($schedules as $s) {
                if ($s->pengampuNama !== $user->nama) {
                    $s->update(['pengampuNama' => $user->nama]);
                }
            }
        }
    }

    /** Periode awal untuk akun instruktur baru (meniru query Prisma di service). */
    private function periodeAwalUntukAkun(Application $app): ?Periode
    {
        if ($app->period?->periodeId) {
            return Periode::query()
                ->where('id', $app->period->periodeId)
                ->whereNull('deletedAt')
                ->get(['id', 'status', 'tanggalMulai', 'tanggalSelesai'])
                ->first();
        }

        return Periode::berjalanSekarang();
    }

    private function acceptAsistenDosen(Application $app, MataKuliah $course): void
    {
        $namaAsisten = trim((string) ($app->namaLengkap ?? ''));
        if ($namaAsisten === '') {
            return;
        }

        $asistenKuliah = $course->asistenNama ?? [];
        if (! in_array($namaAsisten, $asistenKuliah, true)) {
            $course->asistenNama = [...$asistenKuliah, $namaAsisten];
            $course->save();
        }

        $schedules = Schedule::query()
            ->where('mataKuliahId', $course->id)
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->get();
        foreach ($schedules as $s) {
            $existing = $s->asistenNama ?: [];
            if (! in_array($namaAsisten, $existing, true)) {
                $s->asistenNama = [...$existing, $namaAsisten];
                $s->save();
            }
        }
    }

    /** Beri notifikasi lamaran baru ke semua koordinator/admin aktif. */
    private function notifyCoordinators(string $isi): void
    {
        $coordinators = User::query()
            ->whereIn('role', ['COORDINATOR', 'ADMIN_SYSTEM'])
            ->where('status', 'ACTIVE')
            ->whereNull('deletedAt')
            ->get();
        foreach ($coordinators as $coordinator) {
            $this->notif->create($coordinator->id, 'LAMARAN_BARU', $isi);
        }
    }
}
