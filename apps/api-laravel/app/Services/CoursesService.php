<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Lab;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\Schedule;
use App\Models\User;
use App\Support\ScheduleConflict;
use App\Support\Time;
use App\Support\UserScope;
use Illuminate\Support\Facades\DB;

/**
 * Port dari apps/api/src/courses/courses.service.ts.
 */
class CoursesService
{
    /** Hanya instruktur yang merupakan akun pengguna; dosen & asisten berupa data teks. */
    private const PERSONEL_ROLES = ['INSTRUKTUR'];

    public function __construct(private AuditService $audit)
    {
    }

    /** Semu-truthy ala JavaScript (null, false, '' = falsy; '0' = truthy). */
    private static function jsTruthy(mixed $v): bool
    {
        if ($v === null || $v === false || $v === '') {
            return false;
        }
        if (is_int($v) && $v === 0) {
            return false;
        }
        if (is_float($v) && (is_nan($v) || $v === 0.0)) {
            return false;
        }
        return true;
    }

    /** Setara Number() JavaScript: bilangan floats, atau null untuk NaN. */
    private static function jsNumber(mixed $v, bool $present = true): ?float
    {
        if (!$present) {
            return null; // Number(undefined) = NaN
        }
        if ($v === null) {
            return 0.0; // Number(null) = 0
        }
        if (is_bool($v)) {
            return $v ? 1.0 : 0.0;
        }
        if (is_int($v) || is_float($v)) {
            return (float) $v;
        }
        if (is_string($v)) {
            $t = trim($v);
            if ($t === '') {
                return 0.0; // Number('') = 0
            }
            return is_numeric($t) ? (float) $t : null;
        }
        return null;
    }

    /**
     * startOfJakartaDay yang mengembalikan null untuk input tidak valid
     * (NaN di JavaScript), bukan melempar exception.
     */
    private static function startOfJakartaDayOrNull(mixed $input): ?\DateTime
    {
        try {
            if ($input instanceof \DateTimeInterface) {
                return Time::startOfJakartaDay($input);
            }
            if ($input === null) {
                // JavaScript: String(null || '') = '' → Invalid Date (NaN).
                return null;
            }
            $v = self::jsTruthy($input) ? trim((string) $input) : '';
            if ($v === '') {
                // JavaScript: new Date('') = Invalid Date (NaN).
                return null;
            }
            return Time::startOfJakartaDay($v);
        } catch (\Throwable) {
            return null;
        }
    }

    /** Batasi pembacaan kaprodi hanya pada mata kuliah prodi yang dipegangnya. */
    private function kaprodiProdiId(?array $actor): ?string
    {
        if (($actor['role'] ?? null) !== 'KAPRODI') {
            return null; // undefined di NestJS: tanpa batasan prodi
        }
        if (!self::jsTruthy($actor['prodiId'] ?? null)) {
            throw ApiException::forbidden('Akun kaprodi belum terhubung dengan prodi');
        }
        return $actor['prodiId'];
    }

    private function courseIncludes(): array
    {
        return [
            'instruktur' => static fn ($q) => $q->select('id', 'nama', 'email'),
            'prodi' => static fn ($q) => $q->select('id', 'kode', 'nama', 'status'),
            'schedules' => function ($q) {
                // Kelas hanya berasal dari praktikum rutin. Jadwal sekali pakai
                // (kegiatan khusus/jadwal tambahan) bukan kelas mata kuliah.
                $q->whereNull('deletedAt')
                    ->where('status', 'AKTIF')
                    ->where('jenis', 'PRAKTIKUM_RUTIN')
                    ->with(['lab' => static fn ($lq) => $lq->select('id', 'kode', 'nama')])
                    ->orderBy('hari')
                    ->orderBy('jamMulai');
            },
        ];
    }

    /** Daftar mata kuliah beserta tim pengajar dan kelas jadwalnya. */
    public function findAll(array $q = [], ?array $actor = null): array
    {
        $scopedProdiId = $this->kaprodiProdiId($actor);

        $query = MataKuliah::query()->whereNull('deletedAt');
        if (self::jsTruthy($q['status'] ?? null)) {
            $query->where('status', $q['status']);
        }
        if (self::jsTruthy($q['semester'] ?? null)) {
            $query->where('semester', (int) $q['semester']);
        }
        if ($scopedProdiId) {
            $query->where('prodiId', $scopedProdiId);
        } elseif (self::jsTruthy($q['prodiId'] ?? null)) {
            $query->where('prodiId', $q['prodiId']);
        }
        if (self::jsTruthy($q['periodeId'] ?? null)) {
            $query->where('periodeId', $q['periodeId']);
        }
        $search = trim((string) ($q['search'] ?? ''));
        if ($search !== '') {
            $query->where(function ($w) use ($search) {
                $w->where('kode', 'ilike', '%' . $search . '%')
                    ->orWhere('nama', 'ilike', '%' . $search . '%');
            });
        }

        $courses = $query
            ->with($this->courseIncludes())
            ->orderBy('status')
            ->orderBy('kode')
            ->get()
            ->all();

        return $this->attachAsisten($courses);
    }

    public function findOne(string $id, ?array $actor = null): array
    {
        $scopedProdiId = $this->kaprodiProdiId($actor);
        $course = MataKuliah::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->when($scopedProdiId, fn ($q) => $q->where('prodiId', $scopedProdiId))
            ->with($this->courseIncludes())
            ->first();
        if (!$course) {
            throw ApiException::notFound('Mata kuliah tidak ditemukan');
        }
        return $this->attachAsisten([$course])[0];
    }

    public function create(array $data, ?string $actorId = null): array
    {
        $kode = trim((string) (self::jsTruthy($data['kode'] ?? null) ? $data['kode'] : ''));
        $nama = trim((string) (self::jsTruthy($data['nama'] ?? null) ? $data['nama'] : ''));
        if ($kode === '') {
            throw ApiException::badRequest('Kode mata kuliah wajib diisi');
        }
        if ($nama === '') {
            throw ApiException::badRequest('Nama mata kuliah wajib diisi');
        }

        $duplicate = MataKuliah::query()->where('kode', $kode)->first();
        if ($duplicate) {
            throw ApiException::badRequest("Kode {$kode} sudah dipakai mata kuliah lain");
        }

        $sks = $this->intInRange($data['sks'] ?? null, 3, 1, 12, 'SKS');
        $semester = $this->intInRange($data['semester'] ?? null, 1, 1, 14, 'Semester');
        $dosenNama = self::jsTruthy($data['dosenNama'] ?? null) ? $data['dosenNama'] : null;
        $instrukturId = self::jsTruthy($data['instrukturId'] ?? null) ? $data['instrukturId'] : null;
        $asistenNama = $this->cleanIds($data['asistenNama'] ?? null);
        $this->validatePersonel($instrukturId);

        $kelas = $this->normalizeKelas(is_array($data['kelas'] ?? null) ? $data['kelas'] : []);
        foreach ($kelas as $k) {
            $this->assertNoConflict($k);
        }

        $periodeId = self::jsTruthy($data['periodeId'] ?? null) ? $data['periodeId'] : $this->currentPeriodeId();
        $prodiId = self::jsTruthy($data['prodiId'] ?? null) ? $data['prodiId'] : null;
        $instrukturNama = $this->instrukturName($instrukturId);

        $id = DB::transaction(function () use ($data, $kode, $nama, $sks, $semester, $dosenNama, $instrukturId, $asistenNama, $prodiId, $periodeId, $instrukturNama, $kelas) {
            $course = MataKuliah::create([
                'kode' => $kode,
                'nama' => $nama,
                'sks' => $sks,
                'semester' => $semester,
                'dosenNama' => $dosenNama,
                'instrukturId' => $instrukturId,
                'asistenNama' => $asistenNama,
                'prodiId' => $prodiId,
                'deskripsi' => self::jsTruthy($data['deskripsi'] ?? null) ? (string) $data['deskripsi'] : null,
                'periodeId' => $periodeId,
            ]);
            foreach ($kelas as $k) {
                Schedule::create($this->toSchedule($course, $k, $periodeId, $instrukturNama));
            }
            return $course->id;
        });

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_MATA_KULIAH',
                'objectType' => 'MataKuliah',
                'objectId' => $id,
                'newValue' => [
                    'kode' => $kode,
                    'nama' => $nama,
                    'dosenNama' => $dosenNama,
                    'instrukturId' => $instrukturId,
                    'asistenNama' => $asistenNama,
                    'kelas' => array_map(static fn ($k) => $k['nama'], $kelas),
                ],
            ]);
        }

        return $this->findOne($id);
    }

    public function update(string $id, array $data, ?string $actorId = null): array
    {
        $existing = MataKuliah::query()->where('id', $id)->whereNull('deletedAt')->first();
        if (!$existing) {
            throw ApiException::notFound('Mata kuliah tidak ditemukan');
        }

        $kode = array_key_exists('kode', $data) ? trim((string) $data['kode']) : $existing->kode;
        if ($kode === '') {
            throw ApiException::badRequest('Kode mata kuliah wajib diisi');
        }
        if ($kode !== $existing->kode) {
            $duplicate = MataKuliah::query()->where('kode', $kode)->first();
            if ($duplicate) {
                throw ApiException::badRequest("Kode {$kode} sudah dipakai mata kuliah lain");
            }
        }

        $nama = array_key_exists('nama', $data) ? trim((string) $data['nama']) : $existing->nama;
        if ($nama === '') {
            throw ApiException::badRequest('Nama mata kuliah wajib diisi');
        }
        $sks = array_key_exists('sks', $data)
            ? $this->intInRange($data['sks'], $existing->sks, 1, 12, 'SKS')
            : $existing->sks;
        $semester = array_key_exists('semester', $data)
            ? $this->intInRange($data['semester'], $existing->semester, 1, 14, 'Semester')
            : $existing->semester;
        $dosenNama = array_key_exists('dosenNama', $data)
            ? (self::jsTruthy($data['dosenNama']) ? $data['dosenNama'] : null)
            : $existing->dosenNama;
        $instrukturId = array_key_exists('instrukturId', $data)
            ? (self::jsTruthy($data['instrukturId']) ? $data['instrukturId'] : null)
            : $existing->instrukturId;
        $asistenNama = array_key_exists('asistenNama', $data)
            ? $this->cleanIds($data['asistenNama'])
            : $existing->asistenNama;
        $status = array_key_exists('status', $data) ? $data['status'] : $existing->status;
        if (!in_array($status, ['AKTIF', 'NONAKTIF'], true)) {
            throw ApiException::badRequest('Status mata kuliah tidak valid');
        }
        $prodiId = array_key_exists('prodiId', $data)
            ? (self::jsTruthy($data['prodiId']) ? $data['prodiId'] : null)
            : $existing->prodiId;
        $this->validatePersonel($instrukturId);

        $instrukturNama = $this->instrukturName($instrukturId);
        $oldValue = $existing->toArray();

        DB::transaction(function () use ($existing, $id, $kode, $nama, $sks, $semester, $dosenNama, $instrukturId, $asistenNama, $prodiId, $status, $data, $instrukturNama) {
            $existing->fill([
                'kode' => $kode,
                'nama' => $nama,
                'sks' => $sks,
                'semester' => $semester,
                'dosenNama' => $dosenNama,
                'instrukturId' => $instrukturId,
                'asistenNama' => $asistenNama,
                'prodiId' => $prodiId,
                'status' => $status,
                'deskripsi' => array_key_exists('deskripsi', $data)
                    ? (self::jsTruthy($data['deskripsi']) ? $data['deskripsi'] : null)
                    : $existing->deskripsi,
            ])->save();

            // Tim pengajar dan nama mata kuliah dipakai bersama oleh semua kelas.
            // Pengampu sesi praktikum adalah instruktur; dosen hanya menjadi
            // cadangan bila mata kuliah belum memiliki instruktur.
            foreach (Schedule::query()->where('mataKuliahId', $id)->whereNull('deletedAt')->get() as $sch) {
                $sch->mataKuliah = $nama;
                $sch->pengampuNama = $instrukturNama ?? $dosenNama ?? null;
                $sch->asistenNama = $asistenNama;
                $sch->status = $status === 'NONAKTIF' ? 'DIBATALKAN' : 'AKTIF';
                $sch->save();
            }
        });

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_MATA_KULIAH',
                'objectType' => 'MataKuliah',
                'objectId' => $id,
                'oldValue' => $oldValue,
                'newValue' => [
                    'kode' => $kode,
                    'nama' => $nama,
                    'sks' => $sks,
                    'semester' => $semester,
                    'dosenNama' => $dosenNama,
                    'instrukturId' => $instrukturId,
                    'asistenNama' => $asistenNama,
                    'status' => $status,
                ],
            ]);
        }

        return $this->findOne($id);
    }

    public function remove(string $id, ?string $actorId = null): array
    {
        $existing = MataKuliah::query()->where('id', $id)->whereNull('deletedAt')->first();
        if (!$existing) {
            throw ApiException::notFound('Mata kuliah tidak ditemukan');
        }

        $oldValue = $existing->toArray();
        $now = new \DateTime();

        // Prisma's updateMany/update automatically sets `updatedAt`; mirror that
        // here because the query builder does not.
        DB::transaction(function () use ($id, $now) {
            Schedule::query()
                ->where('mataKuliahId', $id)
                ->whereNull('deletedAt')
                ->update(['status' => 'DIBATALKAN', 'deletedAt' => $now, 'updatedAt' => $now]);
            MataKuliah::query()
                ->where('id', $id)
                ->update(['status' => 'NONAKTIF', 'deletedAt' => $now, 'updatedAt' => $now]);
        });

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'DELETE_MATA_KULIAH',
                'objectType' => 'MataKuliah',
                'objectId' => $id,
                'oldValue' => $oldValue,
            ]);
        }
        return ['ok' => true];
    }

    // ------------------------------------------------------------- kelas

    public function createKelas(string $courseId, array $data, ?string $actorId = null): Schedule
    {
        $course = $this->requireCourse($courseId);
        $kelas = $this->normalizeKelas([$data])[0];
        $this->assertKelasNameFree($courseId, $kelas['nama']);
        $this->assertNoConflict($kelas);

        $instrukturNama = $this->instrukturName($course->instrukturId);
        $created = Schedule::create($this->toSchedule(
            $course,
            $kelas,
            self::jsTruthy($course->periodeId) ? $course->periodeId : $this->currentPeriodeId(),
            $instrukturNama,
        ));
        $created->refresh();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_KELAS',
                'objectType' => 'Schedule',
                'objectId' => $created->id,
                'newValue' => [
                    'mataKuliahId' => $courseId,
                    'kelas' => $kelas['nama'],
                    'labId' => $kelas['labId'],
                ],
            ]);
        }
        return $created;
    }

    public function updateKelas(string $courseId, string $scheduleId, array $data, ?string $actorId = null): Schedule
    {
        $this->requireCourse($courseId);
        $existing = Schedule::query()
            ->where('id', $scheduleId)
            ->where('mataKuliahId', $courseId)
            ->whereNull('deletedAt')
            ->first();
        if (!$existing) {
            throw ApiException::notFound('Kelas tidak ditemukan pada mata kuliah ini');
        }

        $kelas = $this->normalizeKelas([[
            'nama' => $data['nama'] ?? $existing->kelas,
            'labId' => $data['labId'] ?? $existing->labId,
            'hari' => $data['hari'] ?? $existing->hari,
            'jamMulai' => $data['jamMulai'] ?? $existing->jamMulai,
            'jamSelesai' => $data['jamSelesai'] ?? $existing->jamSelesai,
            'tanggalMulai' => $data['tanggalMulai'] ?? $existing->tanggalMulai,
            'tanggalSelesai' => $data['tanggalSelesai'] ?? $existing->tanggalSelesai,
            'semester' => $data['semester'] ?? $existing->semester,
        ]])[0];
        $this->assertKelasNameFree($courseId, $kelas['nama'], $scheduleId);
        $this->assertNoConflict($kelas, $scheduleId);

        $oldValue = $existing->toArray();
        $existing->fill([
            'kelas' => $kelas['nama'],
            'labId' => $kelas['labId'],
            'hari' => $kelas['hari'],
            'jamMulai' => $kelas['jamMulai'],
            'jamSelesai' => $kelas['jamSelesai'],
            'tanggalMulai' => $kelas['tanggalMulai'],
            'tanggalSelesai' => $kelas['tanggalSelesai'],
            'semester' => $kelas['semester'],
        ])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_KELAS',
                'objectType' => 'Schedule',
                'objectId' => $scheduleId,
                'oldValue' => $oldValue,
                'newValue' => $existing->toArray(),
            ]);
        }
        return $existing;
    }

    public function removeKelas(string $courseId, string $scheduleId, ?string $actorId = null): array
    {
        $existing = Schedule::query()
            ->where('id', $scheduleId)
            ->where('mataKuliahId', $courseId)
            ->whereNull('deletedAt')
            ->first();
        if (!$existing) {
            throw ApiException::notFound('Kelas tidak ditemukan pada mata kuliah ini');
        }
        $oldValue = $existing->toArray();
        $existing->forceFill(['status' => 'DIBATALKAN', 'deletedAt' => new \DateTime()])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'DELETE_KELAS',
                'objectType' => 'Schedule',
                'objectId' => $scheduleId,
                'oldValue' => $oldValue,
            ]);
        }
        return ['ok' => true];
    }

    // ---------------------------------------------------------- personel

    /** Tambah akun instruktur langsung dari form mata kuliah. Dosen & asisten bukan akun. */
    public function createPersonel(array $data, ?string $actorId = null): array
    {
        $nama = trim((string) (self::jsTruthy($data['nama'] ?? null) ? $data['nama'] : ''));
        $email = strtolower(trim((string) (self::jsTruthy($data['email'] ?? null) ? $data['email'] : '')));
        $tipe = trim((string) (self::jsTruthy($data['tipe'] ?? null) ? $data['tipe'] : ''));
        if ($nama === '') {
            throw ApiException::badRequest('Nama personel wajib diisi');
        }
        if ($email === '') {
            throw ApiException::badRequest('Email personel wajib diisi');
        }
        if (!in_array($tipe, self::PERSONEL_ROLES, true)) {
            throw ApiException::badRequest('Hanya instruktur yang dapat dibuat sebagai akun pengguna');
        }

        $duplicate = User::query()->where('email', $email)->first();
        if ($duplicate) {
            throw ApiException::badRequest('Email sudah terdaftar');
        }

        $password = (string) (self::jsTruthy($data['password'] ?? null) ? $data['password'] : 'Labops123');
        if (mb_strlen($password) < 6) {
            throw ApiException::badRequest('Kata sandi minimal 6 karakter');
        }
        $passwordHash = password_hash($password, PASSWORD_BCRYPT);

        $role = 'INSTRUKTUR';
        $periodeId = UserScope::isPerPeriodeRole($role) ? $this->currentPeriodeId() : null;
        if (UserScope::isPerPeriodeRole($role) && !$periodeId) {
            throw ApiException::badRequest('Belum ada periode akademik yang sedang berjalan');
        }

        $user = User::create([
            'nama' => $nama,
            'email' => $email,
            'passwordHash' => $passwordHash,
            'role' => $role,
            'subRoles' => [],
            'scope' => UserScope::scopeFromRole($role),
            'periodeId' => $periodeId,
        ]);
        $user->refresh();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_USER',
                'objectType' => 'User',
                'objectId' => $user->id,
                'newValue' => [
                    'nama' => $nama,
                    'email' => $email,
                    'role' => $role,
                    'sumber' => 'mata kuliah',
                ],
            ]);
        }

        return [
            'id' => $user->id,
            'nama' => $user->nama,
            'email' => $user->email,
            'role' => $user->role,
            'subRoles' => $user->subRoles ?? [],
            'status' => $user->status,
            'scope' => $user->scope,
            'periodeId' => $user->periodeId,
        ];
    }

    // ------------------------------------------------------------ helper

    private function requireCourse(string $id): MataKuliah
    {
        $course = MataKuliah::query()->where('id', $id)->whereNull('deletedAt')->first();
        if (!$course) {
            throw ApiException::notFound('Mata kuliah tidak ditemukan');
        }
        return $course;
    }

    private function attachAsisten(array $courses): array
    {
        return array_map(static function (MataKuliah $course) {
            $data = $course->toArray();
            $schedules = $data['schedules'] ?? [];
            unset($data['schedules']);
            $data['asisten'] = array_map(
                static fn ($nama) => ['nama' => $nama, 'email' => null, 'nim' => null],
                $course->asistenNama ?? [],
            );
            // Urutkan kelas A, B, C, ... agar tampilan konsisten
            usort($schedules, static function ($a, $b) {
                return strnatcasecmp(
                    (string) ($a['kelas'] ?? ''),
                    (string) ($b['kelas'] ?? ''),
                );
            });
            $data['kelas'] = array_values($schedules);
            return $data;
        }, $courses);
    }

    private function cleanIds(mixed $input): array
    {
        if (!is_array($input)) {
            return [];
        }
        $out = [];
        foreach ($input as $x) {
            if (is_array($x)) {
                continue;
            }
            $s = (string) $x;
            if ($s !== '') {
                $out[] = $s;
            }
        }
        return array_values(array_unique($out));
    }

    private function intInRange(mixed $value, int $fallback, int $min, int $max, string $label): int
    {
        if ($value === null || $value === '') {
            return $fallback;
        }
        $n = is_numeric($value) ? $value + 0 : null;
        if ($n === null || $n != (int) $n || $n < $min || $n > $max) {
            throw ApiException::badRequest("{$label} harus berupa angka {$min} sampai {$max}");
        }
        return (int) $n;
    }

    private function validatePersonel(?string $instrukturId): void
    {
        // dosenNama & asistenNama adalah teks data (bukan User), skip validasi user
        if (!$instrukturId) {
            return;
        }
        $user = User::query()
            ->where('id', $instrukturId)
            ->whereNull('deletedAt')
            ->exists();
        if (!$user) {
            throw ApiException::badRequest('Instruktur tidak ditemukan atau sudah nonaktif');
        }
    }

    private function normalizeKelas(array $rows): array
    {
        $out = [];
        $names = [];

        foreach (array_values($rows) as $i => $rawRow) {
            $row = is_array($rawRow) ? $rawRow : [];
            $line = $i + 1;
            $nama = trim((string) (self::jsTruthy($row['nama'] ?? null) ? $row['nama'] : ''));
            if ($nama === '') {
                throw ApiException::badRequest("Nama kelas pada baris {$line} wajib diisi");
            }
            if (isset($names[strtolower($nama)])) {
                throw ApiException::badRequest("Kelas {$nama} dicantumkan lebih dari sekali");
            }
            $names[strtolower($nama)] = true;

            $labId = trim((string) (self::jsTruthy($row['labId'] ?? null) ? $row['labId'] : ''));
            if ($labId === '') {
                throw ApiException::badRequest("Lab untuk kelas {$nama} wajib dipilih");
            }
            $lab = Lab::query()->where('id', $labId)->whereNull('deletedAt')->exists();
            if (!$lab) {
                throw ApiException::badRequest("Lab untuk kelas {$nama} tidak ditemukan");
            }

            $hari = self::jsNumber($row['hari'] ?? null, array_key_exists('hari', $row));
            if ($hari === null || $hari != (int) $hari || $hari < 0 || $hari > 6) {
                throw ApiException::badRequest("Hari kelas {$nama} tidak valid");
            }
            $hari = (int) $hari;

            $jamMulai = trim((string) (self::jsTruthy($row['jamMulai'] ?? null) ? $row['jamMulai'] : ''));
            $jamSelesai = trim((string) (self::jsTruthy($row['jamSelesai'] ?? null) ? $row['jamSelesai'] : ''));
            if (!preg_match('/^\d{1,2}:\d{2}$/', $jamMulai) || !preg_match('/^\d{1,2}:\d{2}$/', $jamSelesai)) {
                throw ApiException::badRequest("Jam kelas {$nama} tidak valid");
            }
            if (ScheduleConflict::timeToMin($jamMulai) >= ScheduleConflict::timeToMin($jamSelesai)) {
                throw ApiException::badRequest("Jam mulai kelas {$nama} harus sebelum jam selesai");
            }

            $tanggalMulai = self::startOfJakartaDayOrNull($row['tanggalMulai'] ?? '');
            $tanggalSelesai = self::startOfJakartaDayOrNull($row['tanggalSelesai'] ?? '');
            if ($tanggalMulai === null || $tanggalSelesai === null) {
                throw ApiException::badRequest("Tanggal kelas {$nama} tidak valid");
            }
            if ($tanggalMulai > $tanggalSelesai) {
                throw ApiException::badRequest("Tanggal mulai kelas {$nama} harus sebelum tanggal selesai");
            }

            $semester = trim((string) (self::jsTruthy($row['semester'] ?? null) ? $row['semester'] : ''));
            if ($semester === '') {
                throw ApiException::badRequest("Semester akademik kelas {$nama} wajib diisi");
            }

            $out[] = [
                'nama' => $nama,
                'labId' => $labId,
                'hari' => $hari,
                'jamMulai' => $jamMulai,
                'jamSelesai' => $jamSelesai,
                'tanggalMulai' => $tanggalMulai,
                'tanggalSelesai' => $tanggalSelesai,
                'semester' => $semester,
            ];
        }

        // Kelas dalam satu permintaan juga tidak boleh saling bentrok.
        foreach ($out as $i => $a) {
            for ($j = $i + 1; $j < count($out); $j++) {
                $b = $out[$j];
                if (
                    $a['labId'] === $b['labId'] &&
                    $a['hari'] === $b['hari'] &&
                    ScheduleConflict::daysOverlap($a['tanggalMulai'], $a['tanggalSelesai'], $b['tanggalMulai'], $b['tanggalSelesai']) &&
                    ScheduleConflict::timeOverlap($a['jamMulai'], $a['jamSelesai'], $b['jamMulai'], $b['jamSelesai'])
                ) {
                    throw ApiException::badRequest("Kelas {$a['nama']} dan {$b['nama']} memakai lab dan jam yang sama");
                }
            }
        }
        return $out;
    }

    private function assertKelasNameFree(string $courseId, string $nama, ?string $excludeId = null): void
    {
        $duplicate = Schedule::query()
            ->where('mataKuliahId', $courseId)
            ->where('kelas', $nama)
            // Jadwal sekali pakai tidak dihitung sebagai kelas rutin.
            ->where('jenis', 'PRAKTIKUM_RUTIN')
            ->whereNull('deletedAt')
            ->when($excludeId, fn ($q) => $q->where('id', '!=', $excludeId))
            ->exists();
        if ($duplicate) {
            throw ApiException::badRequest("Kelas {$nama} sudah ada pada mata kuliah ini");
        }
    }

    private function assertNoConflict(array $kelas, ?string $excludeId = null): void
    {
        $conflict = ScheduleConflict::findScheduleConflict([
            'labId' => $kelas['labId'],
            'hari' => $kelas['hari'],
            'jamMulai' => $kelas['jamMulai'],
            'jamSelesai' => $kelas['jamSelesai'],
            'tanggalMulai' => $kelas['tanggalMulai'],
            'tanggalSelesai' => $kelas['tanggalSelesai'],
            'excludeId' => $excludeId,
        ]);
        if ($conflict['conflict']) {
            $lawan = $conflict['type'] === 'jadwal' ? 'jadwal praktikum' : 'peminjaman';
            throw ApiException::badRequest(
                "Kelas {$kelas['nama']} bentrok dengan {$lawan} lain pada lab, hari, dan jam yang sama",
            );
        }
    }

    private function toSchedule(MataKuliah $course, array $kelas, ?string $periodeId, ?string $instrukturNama): array
    {
        return [
            'labId' => $kelas['labId'],
            'mataKuliahId' => $course->id,
            'mataKuliah' => $course->nama,
            'kelas' => $kelas['nama'],
            // Pengampu sesi praktikum berupa nama instruktur (fallback dosen pengampu).
            'pengampuNama' => $instrukturNama ?? $course->dosenNama ?? null,
            'asistenNama' => $course->asistenNama ?? [],
            'hari' => $kelas['hari'],
            'jamMulai' => $kelas['jamMulai'],
            'jamSelesai' => $kelas['jamSelesai'],
            'tanggalMulai' => $kelas['tanggalMulai'],
            'tanggalSelesai' => $kelas['tanggalSelesai'],
            'semester' => $kelas['semester'],
            'jenis' => 'PRAKTIKUM_RUTIN',
            'status' => 'AKTIF',
            'periodeId' => $periodeId ?? null,
        ];
    }

    /** Nama instruktur (akun pengguna) berdasarkan ID, atau null. */
    private function instrukturName(?string $id): ?string
    {
        if (!$id) {
            return null;
        }
        return User::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->value('nama');
    }

    /** ID periode akademik yang sedang berjalan, dipakai sebagai default data baru. */
    private function currentPeriodeId(): ?string
    {
        $candidates = Periode::query()
            ->where('status', 'AKTIF')
            ->whereNull('deletedAt')
            ->orderByDesc('isCurrent')
            ->orderByDesc('createdAt')
            ->get(['id', 'status', 'tanggalSelesai', 'deletedAt']);
        foreach ($candidates as $p) {
            if (UserScope::periodeBerjalan($p)) {
                return $p->id;
            }
        }
        return null;
    }
}