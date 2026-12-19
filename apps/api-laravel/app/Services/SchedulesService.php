<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Lab;
use App\Models\Periode;
use App\Models\Schedule;
use App\Models\User;
use App\Support\ScheduleConflict;
use App\Support\Time;

/**
 * Port dari apps/api/src/schedules/schedules.service.ts.
 */
class SchedulesService
{
    public function __construct(private AuditService $audit)
    {
    }

    /**
     * Jadwal sekali pakai (mis. jadwal tambahan yang disetujui) hanya berlaku
     * pada tanggal pelaksanaannya. Setelah tanggal itu lewat, jadwal tidak
     * boleh lagi tampil seolah berulang setiap minggu.
     */
    private static function masihBerlaku(): \Closure
    {
        $today = Time::todayJakarta();
        return static function ($q) use ($today) {
            $q->where('jenis', 'PRAKTIKUM_RUTIN')
                ->orWhere('tanggalSelesai', '>=', $today);
        };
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
                // NestJS: startOfJakartaDay(undefined) memakai default `new Date()`.
                return Time::startOfJakartaDay(null);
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

    /** `(data.asistenNama || []).filter(Boolean)`. */
    private static function filterAsistenNama(mixed $input): array
    {
        if (!is_array($input)) {
            return [];
        }
        return array_values(array_filter($input, static fn ($v) => self::jsTruthy($v)));
    }

    /** Attach asisten nama (teks, bukan User). */
    private function attachAsisten(array $schedules): array
    {
        return array_map(static function (Schedule $s) {
            $data = $s->toArray();
            $data['asisten'] = array_map(
                static fn ($nama) => ['nama' => $nama],
                $s->asistenNama ?? [],
            );
            return $data;
        }, $schedules);
    }

    private function scheduleIncludes(): array
    {
        return [
            'lab' => static fn ($q) => $q->select('id', 'kode', 'nama'),
            'course' => static fn ($q) => $q
                ->select('id', 'kode', 'nama', 'dosenNama', 'asistenNama', 'instrukturId')
                ->with(['instruktur' => static fn ($iq) => $iq->select('id', 'nama', 'email', 'nim')]),
        ];
    }

    public function findAll(array $q): array
    {
        $query = Schedule::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF');

        if (self::jsTruthy($q['labId'] ?? null)) {
            $query->where('labId', $q['labId']);
        }
        if (self::jsTruthy($q['pengampuId'] ?? null)) {
            $query->whereHas('course', function ($c) use ($q) {
                $c->where('instrukturId', $q['pengampuId'])->whereNull('deletedAt');
            });
        }
        $hari = $q['hari'] ?? null;
        if ($hari !== null && $hari !== '') {
            $query->where('hari', (int) $hari);
        }
        if (self::jsTruthy($q['semester'] ?? null)) {
            $query->where('semester', $q['semester']);
        }
        if (self::jsTruthy($q['periodeId'] ?? null)) {
            $query->where('periodeId', $q['periodeId']);
        }
        // Sembunyikan jadwal sekali pakai yang tanggalnya sudah lewat.
        $query->where(self::masihBerlaku());

        $page = max(1, (int) ($q['page'] ?? 0) ?: 1);
        $limit = min(500, max(1, (int) ($q['limit'] ?? 0) ?: 200));

        $schedules = $query
            ->with($this->scheduleIncludes())
            ->orderBy('hari')
            ->orderBy('jamMulai')
            ->skip(($page - 1) * $limit)
            ->take($limit)
            ->get();

        return $this->attachAsisten($schedules->all());
    }

    public function findOne(string $id): ?array
    {
        $s = Schedule::query()
            ->with([
                'lab',
                'course' => static fn ($q) => $q->with([
                    'instruktur' => static fn ($iq) => $iq->select('id', 'nama'),
                ]),
            ])
            ->find($id);
        if (!$s) {
            return null;
        }
        return $this->attachAsisten([$s])[0];
    }

    /**
     * Jadwal yang relevan untuk satu pengguna: sebagai pengampu, asisten,
     * instruktur mata kuliah, atau peserta terdaftar.
     */
    public function findMine(string $userId, ?string $periodeId = null): array
    {
        // Default ke periode aktif agar jadwal periode lama tidak tercampur.
        $targetPeriode = $periodeId ?? $this->currentPeriodeId();

        $schedules = Schedule::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->when($targetPeriode, fn ($query) => $query->where('periodeId', $targetPeriode))
            // Jadwal sekali pakai yang sudah lewat tidak ditampilkan lagi.
            ->where(self::masihBerlaku())
            ->where(function ($w) use ($userId) {
                $w->whereHas('course', function ($c) use ($userId) {
                    $c->where('instrukturId', $userId)->whereNull('deletedAt');
                })->orWhereHas('enrollments', function ($e) use ($userId) {
                    $e->where('userId', $userId)->whereNull('deletedAt');
                });
            })
            ->with($this->scheduleIncludes())
            ->orderBy('hari')
            ->orderBy('jamMulai')
            ->get();

        return $this->attachAsisten($schedules->all());
    }

    /** ID periode akademik aktif, dipakai sebagai default jadwal baru. */
    private function currentPeriodeId(): ?string
    {
        return Periode::query()
            ->where('isCurrent', true)
            ->whereNull('deletedAt')
            ->value('id');
    }

    public function create(array $data, ?string $actorId = null): Schedule
    {
        $tanggalMulai = self::startOfJakartaDayOrNull($data['tanggalMulai'] ?? null);
        $tanggalSelesai = self::startOfJakartaDayOrNull($data['tanggalSelesai'] ?? null);
        if ($tanggalMulai === null || $tanggalSelesai === null) {
            throw ApiException::badRequest('Tanggal tidak valid');
        }
        if ($tanggalMulai > $tanggalSelesai) {
            throw ApiException::badRequest('Tanggal mulai harus sebelum tanggal selesai');
        }
        $jamMulai = (string) ($data['jamMulai'] ?? '');
        $jamSelesai = (string) ($data['jamSelesai'] ?? '');
        if (ScheduleConflict::timeToMin($jamMulai) >= ScheduleConflict::timeToMin($jamSelesai)) {
            throw ApiException::badRequest('Jam mulai harus sebelum jam selesai');
        }
        $hariNum = self::jsNumber($data['hari'] ?? null, array_key_exists('hari', $data));
        if ($hariNum === null || $hariNum != (int) $hariNum || $hariNum < 0 || $hariNum > 6) {
            throw ApiException::badRequest('Hari tidak valid');
        }
        $hari = (int) $hariNum;

        $c = ScheduleConflict::findScheduleConflict([
            'labId' => $data['labId'] ?? null,
            'hari' => $hari,
            'jamMulai' => $jamMulai,
            'jamSelesai' => $jamSelesai,
            'tanggalMulai' => $tanggalMulai,
            'tanggalSelesai' => $tanggalSelesai,
        ]);
        if ($c['conflict']) {
            throw ApiException::badRequest(
                'Bentrok dengan ' . ($c['type'] === 'jadwal' ? 'jadwal' : 'peminjaman') . ' lain pada lab & jam yang sama',
            );
        }

        $periodeId = self::jsTruthy($data['periodeId'] ?? null) ? $data['periodeId'] : $this->currentPeriodeId();

        $sch = Schedule::create([
            'labId' => $data['labId'] ?? null,
            'mataKuliahId' => self::jsTruthy($data['mataKuliahId'] ?? null) ? $data['mataKuliahId'] : null,
            'mataKuliah' => $data['mataKuliah'] ?? null,
            'kelas' => $data['kelas'] ?? null,
            'pengampuNama' => self::jsTruthy($data['pengampuNama'] ?? null) ? $data['pengampuNama'] : null,
            'asistenNama' => self::filterAsistenNama($data['asistenNama'] ?? null),
            'hari' => $hari,
            'jamMulai' => $jamMulai,
            'jamSelesai' => $jamSelesai,
            'tanggalMulai' => $tanggalMulai,
            'tanggalSelesai' => $tanggalSelesai,
            'semester' => $data['semester'] ?? null,
            'jenis' => self::jsTruthy($data['jenis'] ?? null) ? $data['jenis'] : 'PRAKTIKUM_RUTIN',
            'status' => 'AKTIF',
            'periodeId' => $periodeId,
        ]);
        $sch->refresh();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_SCHEDULE',
                'objectType' => 'Schedule',
                'objectId' => $sch->id,
                'newValue' => $sch->toArray(),
            ]);
        }
        return $sch;
    }

    public function update(string $id, array $data, ?string $actorId = null): Schedule
    {
        $existing = Schedule::query()->find($id);
        if (!$existing || $existing->deletedAt) {
            throw ApiException::notFound('Jadwal tidak ditemukan');
        }

        $tanggalMulai = self::jsTruthy($data['tanggalMulai'] ?? null)
            ? self::startOfJakartaDayOrNull($data['tanggalMulai'])
            : $existing->tanggalMulai;
        $tanggalSelesai = self::jsTruthy($data['tanggalSelesai'] ?? null)
            ? self::startOfJakartaDayOrNull($data['tanggalSelesai'])
            : $existing->tanggalSelesai;
        $hariNum = array_key_exists('hari', $data)
            ? self::jsNumber($data['hari'], true)
            : (float) $existing->hari;
        if ($hariNum === null || $hariNum != (int) $hariNum || $hariNum < 0 || $hariNum > 6) {
            throw ApiException::badRequest('Hari tidak valid');
        }
        $hari = (int) $hariNum;
        $jamMulai = self::jsTruthy($data['jamMulai'] ?? null) ? (string) $data['jamMulai'] : $existing->jamMulai;
        $jamSelesai = self::jsTruthy($data['jamSelesai'] ?? null) ? (string) $data['jamSelesai'] : $existing->jamSelesai;
        $labId = self::jsTruthy($data['labId'] ?? null) ? $data['labId'] : $existing->labId;

        if (ScheduleConflict::timeToMin($jamMulai) >= ScheduleConflict::timeToMin($jamSelesai)) {
            throw ApiException::badRequest('Jam mulai harus sebelum jam selesai');
        }
        $c = ScheduleConflict::findScheduleConflict([
            'labId' => $labId,
            'hari' => $hari,
            'jamMulai' => $jamMulai,
            'jamSelesai' => $jamSelesai,
            'tanggalMulai' => $tanggalMulai,
            'tanggalSelesai' => $tanggalSelesai,
            'excludeId' => $id,
        ]);
        if ($c['conflict']) {
            throw ApiException::badRequest(
                'Bentrok dengan ' . ($c['type'] === 'jadwal' ? 'jadwal' : 'peminjaman') . ' lain',
            );
        }

        $oldValue = $existing->toArray();
        $existing->fill([
            'labId' => $labId,
            'mataKuliahId' => array_key_exists('mataKuliahId', $data)
                ? (self::jsTruthy($data['mataKuliahId']) ? $data['mataKuliahId'] : null)
                : $existing->mataKuliahId,
            'mataKuliah' => $data['mataKuliah'] ?? $existing->mataKuliah,
            'kelas' => $data['kelas'] ?? $existing->kelas,
            'pengampuNama' => array_key_exists('pengampuNama', $data)
                ? (self::jsTruthy($data['pengampuNama']) ? $data['pengampuNama'] : null)
                : $existing->pengampuNama,
            'asistenNama' => array_key_exists('asistenNama', $data)
                ? self::filterAsistenNama($data['asistenNama'])
                : $existing->asistenNama,
            'hari' => $hari,
            'jamMulai' => $jamMulai,
            'jamSelesai' => $jamSelesai,
            'tanggalMulai' => $tanggalMulai,
            'tanggalSelesai' => $tanggalSelesai,
            'semester' => $data['semester'] ?? $existing->semester,
            'jenis' => $data['jenis'] ?? $existing->jenis,
            'status' => $data['status'] ?? $existing->status,
            'periodeId' => array_key_exists('periodeId', $data) ? $data['periodeId'] : $existing->periodeId,
        ])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_SCHEDULE',
                'objectType' => 'Schedule',
                'objectId' => $id,
                'oldValue' => $oldValue,
                'newValue' => $existing->toArray(),
            ]);
        }
        return $existing;
    }

    public function remove(string $id, ?string $actorId = null): array
    {
        $existing = Schedule::query()->find($id);
        if (!$existing) {
            throw ApiException::notFound('Jadwal tidak ditemukan');
        }
        $oldValue = $existing->toArray();
        $existing->forceFill(['deletedAt' => now(), 'status' => 'DIBATALKAN'])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'DELETE_SCHEDULE',
                'objectType' => 'Schedule',
                'objectId' => $id,
                'oldValue' => $oldValue,
            ]);
        }
        return ['ok' => true];
    }

    public function duplicate(string $id, array $params, ?string $actorId = null): Schedule
    {
        $src = Schedule::query()->find($id);
        if (!$src) {
            throw ApiException::notFound('Jadwal tidak ditemukan');
        }
        // Catatan: seperti NestJS, duplicate tidak membawa daftar asisten.
        return $this->create([
            'labId' => $src->labId,
            'mataKuliahId' => $src->mataKuliahId,
            'mataKuliah' => $src->mataKuliah,
            'kelas' => $src->kelas,
            'pengampuNama' => $src->pengampuNama,
            'hari' => $src->hari,
            'jamMulai' => $src->jamMulai,
            'jamSelesai' => $src->jamSelesai,
            'tanggalMulai' => $params['tanggalMulai'] ?? null,
            'tanggalSelesai' => $params['tanggalSelesai'] ?? null,
            'semester' => self::jsTruthy($params['semester'] ?? null) ? $params['semester'] : $src->semester,
            'jenis' => $src->jenis,
        ], $actorId);
    }

    public function importCsv(array $rows, ?string $actorId = null): array
    {
        $results = [];
        foreach (array_values($rows) as $i => $raw) {
            $r = is_array($raw) ? $raw : [];
            try {
                $lab = Lab::query()->where('kode', $r['labKode'] ?? null)->first();
                if (!$lab) {
                    throw ApiException::badRequest('Lab tidak ditemukan');
                }
                $pengampuNama = null;
                if (self::jsTruthy($r['pengampuEmail'] ?? null)) {
                    $u = User::query()->where('email', $r['pengampuEmail'])->first();
                    if ($u) {
                        $pengampuNama = $u->nama;
                    }
                }
                $createData = [
                    'labId' => $lab->id,
                    'mataKuliah' => $r['mataKuliah'] ?? null,
                    'kelas' => $r['kelas'] ?? null,
                    'pengampuNama' => $pengampuNama,
                    'jamMulai' => $r['jamMulai'] ?? null,
                    'jamSelesai' => $r['jamSelesai'] ?? null,
                    'tanggalMulai' => $r['tanggalMulai'] ?? null,
                    'tanggalSelesai' => $r['tanggalSelesai'] ?? null,
                    'semester' => $r['semester'] ?? null,
                    'jenis' => $r['jenis'] ?? null,
                ];
                if (array_key_exists('hari', $r)) {
                    $createData['hari'] = $r['hari'];
                }
                $this->create($createData, $actorId);
                $results[] = ['row' => $i + 1, 'status' => 'ok'];
            } catch (\Throwable $e) {
                $message = $e->getMessage();
                $results[] = ['row' => $i + 1, 'status' => 'error', 'message' => $message !== '' ? $message : 'Gagal'];
            }
        }
        return $results;
    }
}