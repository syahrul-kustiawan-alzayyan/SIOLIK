<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Attendance;
use App\Models\ClassEnrollment;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Schedule;
use App\Models\SessionQrToken;
use App\Models\User;
use App\Support\PeranPengajar;
use App\Support\Time;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Port 1:1 dari apps/api/src/attendance/attendance.service.ts (AttendanceService).
 *
 * Konstanta, aturan bisnis, dan pesan error Indonesia identik dengan sumber
 * NestJS. Bentuk respons mengikuti Prisma include/select (key camelCase,
 * objek nested user/sesi/lab dengan field yang dipilih persis).
 */
class AttendanceService
{
    private const TOLERANCE_MIN = 15;

    private const TOKEN_TTL_MIN = 15;

    private const MAX_LIMIT = 500;

    private const ATTENDANCE_STATUSES = ['HADIR', 'TIDAK_HADIR'];

    private const TEAM_MARK = 'INSTRUKTUR';

    public function __construct(
        private AuditService $audit,
        private NotificationsService $notif,
    ) {}

    /**
     * ID periode akademik yang sedang berjalan, dipakai sebagai default filter data absensi.
     *
     * @see AttendanceService.currentPeriodeId
     */
    private function currentPeriodeId(): ?string
    {
        return Periode::idBerjalanSekarang();
    }

    /**
     * Setara `startOfJakartaDay` + pemeriksaan `Number.isNaN(day.getTime())`
     * di TS: kembalikan galat 400 dengan pesan yang sama bila tanggal tak valid.
     */
    private function parseJakartaDay(mixed $input, string $message): \DateTime
    {
        if (is_string($input) && preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $input, $m)) {
            return new \DateTime(
                sprintf('%04d-%02d-%02d 00:00:00', (int) $m[1], (int) $m[2], (int) $m[3]),
                new \DateTimeZone('UTC'),
            );
        }
        try {
            return Time::startOfJakartaDay($input);
        } catch (\Throwable) {
            throw ApiException::badRequest($message);
        }
    }

    /** Konversi tanggal ke string ISO untuk payload audit (kolom jsonb). */
    private static function dt(\DateTimeInterface $d): string
    {
        return Carbon::instance($d)->toJSON();
    }

    /**
     * Daftar tim pengajar selalu menampilkan instruktur di atas asisten dosen.
     * Urutan nama di dalam peran yang sama menjaga hasil tetap stabil.
     *
     * @see sortPengajar
     */
    private function sortPengajar(array $members): array
    {
        $urutan = ['INSTRUKTUR' => 0, 'ASISTEN_DOSEN' => 1];
        usort($members, function (array $a, array $b) use ($urutan) {
            $pa = $urutan[$a['peran'] ?? ''] ?? 2;
            $pb = $urutan[$b['peran'] ?? ''] ?? 2;
            $na = mb_strtolower((string) ($a['nama'] ?? ''));
            $nb = mb_strtolower((string) ($b['nama'] ?? ''));

            return ($pa <=> $pb) ?: strcmp($na, $nb);
        });

        return $members;
    }

    /**
     * @see AttendanceService.scan
     */
    public function scan(?string $qrToken, string $userId)
    {
        if (! $qrToken || trim($qrToken) === '') {
            throw ApiException::badRequest('QR code tidak valid');
        }
        $now = Carbon::now();

        // 1. Token sesi (berotasi, kedaluwarsa 15 menit)
        $sessionToken = SessionQrToken::query()
            ->where('token', trim($qrToken))
            ->with('schedule')
            ->first();
        $active = null;
        if ($sessionToken && $sessionToken->expiresAt && $sessionToken->expiresAt->gt($now) && $sessionToken->schedule) {
            $s = $sessionToken->schedule;
            $today = Time::startOfJakartaDay($now);
            $inRange = $today >= Time::startOfJakartaDay($s->tanggalMulai)
                && $today <= Time::startOfJakartaDay($s->tanggalSelesai);
            if ($s->deletedAt || $s->status !== 'AKTIF' || ! $inRange) {
                throw ApiException::badRequest('QR sesi tidak berlaku hari ini');
            }
            $active = $s;
        }

        if (! $active) {
            throw ApiException::badRequest('QR code tidak valid atau sudah kedaluwarsa');
        }

        // 2. Hanya peserta terdaftar pada sesi tersebut
        $enrollment = ClassEnrollment::query()
            ->where('scheduleId', $active->id)
            ->where('userId', $userId)
            ->first();
        if (! $enrollment || $enrollment->deletedAt) {
            throw ApiException::forbidden('Anda tidak terdaftar pada kelas praktikum ini');
        }

        $today = Time::todayJakarta();
        $existing = Attendance::query()
            ->where('sesiId', $active->id)
            ->where('userId', $userId)
            ->where('tanggal', $today)
            ->whereNull('pertemuanKe')
            ->whereNull('deletedAt')
            ->first();
        if ($existing) {
            throw ApiException::badRequest('Anda sudah melakukan absensi untuk sesi ini');
        }

        // Dengan status biner, setiap pemindaian QR yang valid dalam jendela sesi
        // dicatat sebagai HADIR. Keterlambatan tidak memiliki status tersendiri.
        $status = 'HADIR';

        $att = Attendance::create([
            'sesiId' => $active->id,
            'userId' => $userId,
            'labId' => $active->labId,
            'periodeId' => $active->periodeId,
            'tanggal' => $today,
            'scannedAt' => $now,
            'status' => $status,
            'qrTokenScanned' => trim($qrToken),
        ]);
        $this->audit->log([
            'actorId' => $userId,
            'action' => 'SCAN_ATTENDANCE',
            'objectType' => 'Attendance',
            'objectId' => $att->id,
            'newValue' => $att->toArray(),
        ]);

        return [
            'attendance' => $att,
            'session' => [
                'id' => $active->id,
                'mataKuliah' => $active->mataKuliah,
                'kelas' => $active->kelas,
                'jamMulai' => $active->jamMulai,
                'jamSelesai' => $active->jamSelesai,
            ],
            'status' => $status,
        ];
    }

    /**
     * @see AttendanceService.createSessionToken
     */
    public function createSessionToken(string $sesiId, string $actorId, ?array $scope = null)
    {
        $sesi = Schedule::query()->where('id', $sesiId)->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        $now = Carbon::now();
        $expiresAt = $now->copy()->addMinutes(self::TOKEN_TTL_MIN);
        // bersihkan token kedaluwarsa milik sesi ini
        SessionQrToken::query()
            ->where('scheduleId', $sesiId)
            ->where('expiresAt', '<', $now)
            ->delete();
        $token = rtrim(strtr(base64_encode(random_bytes(9)), '+/', '-_'), '=');
        $created = SessionQrToken::create([
            'scheduleId' => $sesiId,
            'token' => $token,
            'expiresAt' => $expiresAt,
            'createdBy' => $actorId,
            'tanggal' => $scope['tanggal'] ?? null,
            'pertemuanKe' => $scope['pertemuanKe'] ?? null,
        ]);
        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'CREATE_SESSION_QR',
            'objectType' => 'Schedule',
            'objectId' => $sesiId,
            'newValue' => [
                'expiresAt' => self::dt($created->expiresAt),
                'tanggal' => ($scope['tanggal'] ?? null) !== null ? self::dt($scope['tanggal']) : null,
                'pertemuanKe' => $scope['pertemuanKe'] ?? null,
            ],
        ]);

        return [
            'token' => $created->token,
            'expiresAt' => $created->expiresAt,
            'sesi' => [
                'id' => $sesi->id,
                'mataKuliah' => $sesi->mataKuliah,
                'kelas' => $sesi->kelas,
            ],
        ];
    }

    /**
     * @see AttendanceService.activeSessionTokens
     */
    public function activeSessionTokens(string $actorId)
    {
        $now = Carbon::now();

        return SessionQrToken::query()
            ->where('expiresAt', '>', $now)
            ->where('createdBy', $actorId)
            ->with([
                'schedule' => fn ($q) => $q
                    ->select(['id', 'mataKuliah', 'kelas', 'jamMulai', 'jamSelesai'])
                    ->with(['lab' => fn ($lq) => $lq->select(['id', 'kode', 'nama'])]),
            ])
            ->orderByDesc('createdAt')
            ->get();
    }

    /**
     * @see AttendanceService.teamMember
     */
    private function teamMember(array $users, array $attendance, string $userId, string $peran): ?array
    {
        $user = $users[$userId] ?? null;
        if (! $user) {
            return null;
        }
        $att = $attendance['u:'.$userId] ?? null;

        return [
            'id' => $user['id'],
            'nama' => $user['nama'],
            'email' => $user['email'],
            'peran' => $peran,
            'status' => $att['status'] ?? null,
            'attendanceId' => $att['id'] ?? null,
            'scannedAt' => $att['scannedAt'] ?? null,
            'source' => $att['qrTokenScanned'] ?? null,
        ];
    }

    /**
     * Sesi milik instruktur pada tanggal tertentu, lengkap dengan status absensi
     * instruktur dan asisten dosen. Dipakai halaman Absensi tim pengajar.
     *
     * @see AttendanceService.team
     */
    public function team(?string $dateStr, array $actor)
    {
        $day = $dateStr ? $this->parseJakartaDay($dateStr, 'Tanggal absensi tidak valid') : Time::todayJakarta();
        $today = Time::todayJakarta();
        $hari = Time::dayOfWeekJakarta($day);
        $isToday = $day->getTimestamp() === $today->getTimestamp();

        $sessions = Schedule::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->where('hari', $hari)
            ->where('tanggalMulai', '<=', $day)
            ->where('tanggalSelesai', '>=', $day)
            ->whereHas('course', fn ($q) => $q->where('instrukturId', $actor['sub'])->whereNull('deletedAt'))
            ->with([
                'lab' => fn ($q) => $q->select(['id', 'kode', 'nama']),
                'course' => fn ($q) => $q->select(['id', 'kode', 'nama', 'instrukturId', 'asistenNama']),
                'attendances' => fn ($q) => $q->where('tanggal', $day)->whereNull('deletedAt'),
            ])
            ->orderBy('jamMulai')
            ->orderBy('kelas')
            ->get();

        $teamIds = [$actor['sub'] => true];
        foreach ($sessions as $s) {
            if ($s->course?->instrukturId) {
                $teamIds[$s->course->instrukturId] = true;
            }
            // asistenNama adalah nama teks (bukan User ID), tidak ada di tabel user
        }
        $users = User::query()
            ->whereIn('id', array_keys($teamIds))
            ->whereNull('deletedAt')
            ->get(['id', 'nama', 'email']);
        $byId = [];
        foreach ($users as $u) {
            $byId[$u->id] = ['id' => $u->id, 'nama' => $u->nama, 'email' => $u->email];
        }
        $nowMinutes = Time::jakartaParts()['minutes'];

        $out = [];
        foreach ($sessions as $s) {
            $attendance = [];
            foreach ($s->attendances as $a) {
                if ($a->userId) {
                    $attendance['u:'.$a->userId] = $a->toArray();
                }
                if ($a->asistenNama) {
                    $attendance['a:'.$a->asistenNama] = $a->toArray();
                }
            }
            $asistenNama = array_values(array_filter(array_unique(array_merge(
                $s->course?->asistenNama ?? [],
                $s->asistenNama ?? [],
            )), fn ($n) => is_string($n) && trim($n) !== ''));
            $members = [];
            if ($s->course?->instrukturId) {
                $m = $this->teamMember($byId, $attendance, $s->course->instrukturId, 'INSTRUKTUR');
                if ($m) {
                    $members[] = $m;
                }
            }
            foreach ($asistenNama as $nama) {
                $att = $attendance['a:'.$nama] ?? null;
                $members[] = [
                    'id' => $nama,
                    'nama' => $nama,
                    'email' => null,
                    'nim' => null,
                    'peran' => 'ASISTEN_DOSEN',
                    'status' => ! empty($att['status']) ? $att['status'] : null,
                ];
            }

            $start = Time::parseTimeToMinutes((string) $s->jamMulai);
            $end = Time::parseTimeToMinutes((string) $s->jamSelesai);
            $out[] = [
                'id' => $s->id,
                'mataKuliah' => $s->course?->nama ?? $s->mataKuliah,
                'kode' => $s->course?->kode ?? null,
                'kelas' => $s->kelas,
                'semester' => $s->semester,
                'jamMulai' => $s->jamMulai,
                'jamSelesai' => $s->jamSelesai,
                'lab' => $s->lab,
                'members' => $members,
                'complete' => count($members) > 0 && count(array_filter($members, fn ($m) => ! empty($m['status']))) === count($members),
                'ongoing' => $isToday && $nowMinutes >= $start - 10 && $nowMinutes <= $end + self::TOLERANCE_MIN,
            ];
        }

        return [
            'date' => Time::isoDate($day),
            'hari' => $hari,
            'hariNama' => Time::dayName($hari),
            'isToday' => $isToday,
            'canMark' => $day->getTimestamp() <= $today->getTimestamp(),
            'sessions' => $out,
        ];
    }

    /**
     * Instruktur mencatat kehadiran dirinya dan asisten dosen untuk satu pertemuan.
     *
     * @see AttendanceService.markTeam
     */
    public function markTeam(string $sesiId, mixed $records, array $actor, ?string $dateStr = null)
    {
        if (! is_array($records) || count($records) === 0) {
            throw ApiException::badRequest('Tidak ada anggota tim yang dipilih');
        }
        $day = $dateStr ? $this->parseJakartaDay($dateStr, 'Tanggal absensi tidak valid') : Time::todayJakarta();

        $sesi = Schedule::query()
            ->where('id', $sesiId)
            ->with(['course' => fn ($q) => $q->select(['id', 'instrukturId', 'asistenNama'])])
            ->first();
        if (! $sesi || $sesi->deletedAt || $sesi->status !== 'AKTIF') {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && $sesi->course->instrukturId !== $actor['sub']) {
            throw ApiException::forbidden('Hanya instruktur pengampu yang dapat mengisi absensi tim ini');
        }

        $today = Time::todayJakarta();
        if ($day->getTimestamp() > $today->getTimestamp()) {
            throw ApiException::badRequest('Absensi belum dapat diisi sebelum hari pelaksanaan');
        }
        if ($day < Time::startOfJakartaDay($sesi->tanggalMulai) || $day > Time::startOfJakartaDay($sesi->tanggalSelesai)) {
            throw ApiException::badRequest('Tanggal di luar periode sesi praktikum');
        }
        if (Time::dayOfWeekJakarta($day) !== $sesi->hari) {
            throw ApiException::badRequest('Tanggal tidak sesuai hari jadwal sesi');
        }

        $allowed = [];
        if ($sesi->course->instrukturId) {
            $allowed[$sesi->course->instrukturId] = true;
        }
        $asistenNamaList = array_values(array_unique(array_merge(
            $sesi->course?->asistenNama ?? [],
            $sesi->asistenNama ?? [],
        )));
        foreach ($asistenNamaList as $nama) {
            $allowed[$nama] = true;
        }

        $saved = [];
        foreach ($records as $record) {
            $recordUserId = $record['userId'] ?? null;
            $recordAsistenNama = $record['asistenNama'] ?? null;
            $key = $recordUserId ?? $recordAsistenNama;
            if (! $key || ! isset($allowed[$key])) {
                throw ApiException::badRequest('Anggota tim tidak terdaftar pada mata kuliah ini');
            }
            if (! in_array($record['status'] ?? null, self::ATTENDANCE_STATUSES, true)) {
                throw ApiException::badRequest('Status absensi tidak valid');
            }
            $reason = trim((string) ($record['reason'] ?? '')) !== ''
                ? trim((string) $record['reason'])
                : 'Absensi tim pengajar oleh instruktur';
            $existing = Attendance::query()
                ->where('sesiId', $sesiId)
                ->where(function ($q) use ($recordUserId, $recordAsistenNama) {
                    if ($recordUserId) {
                        $q->where('userId', $recordUserId);
                    } else {
                        $q->whereNull('userId')->where('asistenNama', $recordAsistenNama);
                    }
                })
                ->where('tanggal', $day)
                ->whereNull('pertemuanKe')
                ->whereNull('deletedAt')
                ->first();
            if ($existing) {
                $oldStatus = $existing->status;
                $existing->update([
                    'status' => $record['status'],
                    'correctedBy' => $actor['sub'],
                    'correctionReason' => $reason,
                    'oldValue' => $oldStatus,
                ]);
                $this->audit->log([
                    'actorId' => $actor['sub'],
                    'action' => 'TEAM_ATTENDANCE_CORRECTION',
                    'objectType' => 'Attendance',
                    'objectId' => $existing->id,
                    'oldValue' => ['status' => $oldStatus],
                    'newValue' => ['status' => $record['status'], 'sesiId' => $sesiId, 'tanggal' => self::dt($day)],
                ]);
                $saved[] = $existing;
            } else {
                $created = Attendance::create([
                    'sesiId' => $sesiId,
                    'userId' => $recordUserId,
                    'asistenNama' => $recordAsistenNama,
                    'labId' => $sesi->labId,
                    'periodeId' => $sesi->periodeId,
                    'tanggal' => $day,
                    'scannedAt' => Carbon::now(),
                    'status' => $record['status'],
                    'qrTokenScanned' => self::TEAM_MARK,
                    'correctedBy' => $actor['sub'],
                    'correctionReason' => $reason,
                ]);
                $this->audit->log([
                    'actorId' => $actor['sub'],
                    'action' => 'TEAM_ATTENDANCE',
                    'objectType' => 'Attendance',
                    'objectId' => $created->id,
                    'newValue' => ['userId' => $recordUserId, 'asistenNama' => $recordAsistenNama, 'status' => $record['status'], 'sesiId' => $sesiId, 'tanggal' => self::dt($day)],
                ]);
                $saved[] = $created;
            }
        }

        return [
            'ok' => true,
            'date' => Time::isoDate($day),
            'marked' => count($saved),
            'records' => $saved,
        ];
    }

    /**
     * Instruktur membuat sesi absensi: memilih mata kuliah + kelas, menandai siapa hadir,
     * lalu menghasilkan token QR yang akan dipindai KM kelas untuk validasi.
     *
     * @see AttendanceService.createInstrukturSession
     */
    public function createInstrukturSession(array $body, array $actor)
    {
        if (empty($body['mataKuliahId']) || empty($body['kelas'])) {
            throw ApiException::badRequest('Mata kuliah dan kelas wajib diisi');
        }
        if (! is_array($body['records'] ?? null) || count($body['records']) === 0) {
            throw ApiException::badRequest('Tidak ada anggota tim yang dipilih');
        }

        $day = ! empty($body['tanggal'])
            ? $this->parseJakartaDay($body['tanggal'], 'Tanggal absensi tidak valid')
            : Time::todayJakarta();
        $today = Time::todayJakarta();
        if ($day->getTimestamp() > $today->getTimestamp()) {
            throw ApiException::badRequest('Sesi belum dapat dibuat sebelum hari pelaksanaan');
        }

        $hari = Time::dayOfWeekJakarta($day);

        // Cari jadwal yang cocok: mata kuliah + kelas + hari + periode berjalan
        $sesi = Schedule::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->where('mataKuliahId', $body['mataKuliahId'])
            ->where('kelas', $body['kelas'])
            ->where('hari', $hari)
            ->where('tanggalMulai', '<=', $day)
            ->where('tanggalSelesai', '>=', $day)
            ->with([
                'lab' => fn ($q) => $q->select(['id', 'kode', 'nama']),
                'course' => fn ($q) => $q->select(['id', 'kode', 'nama', 'instrukturId', 'asistenNama', 'prodiId']),
            ])
            ->first();
        if (! $sesi) {
            throw ApiException::notFound('Jadwal praktikum tidak ditemukan untuk mata kuliah dan kelas ini pada hari ini');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }
        // Turunkan program studi dari mata kuliah sesi agar rekap insentif (yang
        // memfilter per prodi) dapat menemukan baris pertemuan ini.
        $prodiIdFromCourse = $sesi->course->prodiId;

        // Hanya instruktur pengampu mata kuliah (atau admin) yang boleh membuat sesi
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && $sesi->course->instrukturId !== $actor['sub']) {
            throw ApiException::forbidden('Hanya instruktur pengampu mata kuliah ini yang dapat membuat sesi absensi');
        }

        // Validasi anggota yang diizinkan: instruktur (berdasarkan userId) +
        // asisten dosen (berdasarkan nama teks di asistenNama).
        $allowed = [];
        if ($sesi->course->instrukturId) {
            $allowed[$sesi->course->instrukturId] = true;
        }
        $asistenNamaList = array_values(array_unique(array_merge(
            $sesi->course?->asistenNama ?? [],
            $sesi->asistenNama ?? [],
        )));
        foreach ($asistenNamaList as $nama) {
            $allowed[$nama] = true;
        }

        // Tandai kehadiran setiap anggota. Record boleh bring userId
        // (instruktur, akun pengguna) atau asistenNama (asisten dosen, data teks).
        $saved = [];
        $pertemuanKe = $body['pertemuanKe'] ?? null;
        foreach ($body['records'] as $record) {
            $recordUserId = $record['userId'] ?? null;
            $recordAsistenNama = $record['asistenNama'] ?? null;
            $key = $recordUserId ?? $recordAsistenNama;
            if (! $key || ! isset($allowed[$key])) {
                throw ApiException::badRequest('Anggota tim tidak terdaftar pada mata kuliah ini');
            }
            if (! in_array($record['status'] ?? null, self::ATTENDANCE_STATUSES, true)) {
                throw ApiException::badRequest('Status absensi tidak valid');
            }
            $reason = trim((string) ($record['reason'] ?? '')) !== ''
                ? trim((string) $record['reason'])
                : 'Absensi tim pengajar oleh instruktur';
            $existing = Attendance::query()
                ->where('sesiId', $sesi->id)
                ->where(function ($q) use ($recordUserId, $recordAsistenNama) {
                    if ($recordUserId) {
                        $q->where('userId', $recordUserId);
                    } else {
                        $q->whereNull('userId')->where('asistenNama', $recordAsistenNama);
                    }
                })
                ->where('tanggal', $day)
                ->when(
                    $pertemuanKe === null,
                    fn ($q) => $q->whereNull('pertemuanKe'),
                    fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
                )
                ->whereNull('deletedAt')
                ->first();
            if ($existing) {
                // Lengkapi program studi untuk baris yang dibuat sebelum kolom ini
                // diadopsi (pertemuan lama), agar ikut dihitung di rekap insentif.
                $oldStatus = $existing->status;
                $data = [
                    'status' => $record['status'],
                    'pertemuanKe' => $pertemuanKe,
                    'materi' => $body['materi'] ?? null,
                    'correctedBy' => $actor['sub'],
                    'correctionReason' => $reason,
                    'oldValue' => $oldStatus,
                ];
                if ($existing->prodiId !== $prodiIdFromCourse) {
                    $data['prodiId'] = $prodiIdFromCourse;
                }
                $existing->update($data);
                $this->audit->log([
                    'actorId' => $actor['sub'],
                    'action' => 'INSTRUKTUR_SESSION_CORRECTION',
                    'objectType' => 'Attendance',
                    'objectId' => $existing->id,
                    'oldValue' => ['status' => $oldStatus],
                    'newValue' => [
                        'status' => $record['status'],
                        'sesiId' => $sesi->id,
                        'tanggal' => self::dt($day),
                        'pertemuanKe' => $body['pertemuanKe'],
                    ],
                ]);
                $saved[] = $existing;
            } else {
                $created = Attendance::create([
                    'sesiId' => $sesi->id,
                    'userId' => $recordUserId,
                    'asistenNama' => $recordAsistenNama,
                    'labId' => $sesi->labId,
                    'prodiId' => $prodiIdFromCourse,
                    'periodeId' => $sesi->periodeId,
                    'tanggal' => $day,
                    'pertemuanKe' => $pertemuanKe,
                    'materi' => $body['materi'] ?? null,
                    'scannedAt' => Carbon::now(),
                    'status' => $record['status'],
                    'qrTokenScanned' => 'INSTRUKTUR_SESSION',
                    'correctedBy' => $actor['sub'],
                    'correctionReason' => $reason,
                ]);
                $this->audit->log([
                    'actorId' => $actor['sub'],
                    'action' => 'INSTRUKTUR_SESSION_CREATE',
                    'objectType' => 'Attendance',
                    'objectId' => $created->id,
                    'newValue' => [
                        'userId' => $recordUserId,
                        'asistenNama' => $recordAsistenNama,
                        'status' => $record['status'],
                        'sesiId' => $sesi->id,
                        'tanggal' => self::dt($day),
                        'pertemuanKe' => $body['pertemuanKe'],
                    ],
                ]);
                $saved[] = $created;
            }
        }

        // Buat token QR untuk sesi ini (berlaku 15 menit), terikat pada tanggal + pertemuan
        $tokenResult = $this->createSessionToken($sesi->id, $actor['sub'], [
            'tanggal' => $day,
            'pertemuanKe' => $pertemuanKe,
        ]);

        return [
            'ok' => true,
            'date' => Time::isoDate($day),
            'pertemuanKe' => $body['pertemuanKe'],
            'materi' => $body['materi'],
            'sesi' => [
                'id' => $sesi->id,
                'mataKuliah' => $sesi->course->nama,
                'kode' => $sesi->course->kode,
                'kelas' => $sesi->kelas,
                'semester' => $sesi->semester,
                'jamMulai' => $sesi->jamMulai,
                'jamSelesai' => $sesi->jamSelesai,
                'lab' => $sesi->lab,
            ],
            'qrToken' => $tokenResult['token'],
            'qrExpiresAt' => $tokenResult['expiresAt'],
            'marked' => count($saved),
            'records' => array_map(fn ($r) => [
                'userId' => $r->userId,
                'asistenNama' => $r->asistenNama,
                'status' => $r->status,
            ], $saved),
        ];
    }

    /**
     * Validasi token QR yang dipindai KM kelas. Mengembalikan data sesi dan
     * daftar anggota yang telah ditandai oleh instruktur.
     *
     * @see AttendanceService.validateScan
     */
    public function validateScan(?string $qrToken, string $actorId)
    {
        if (! $qrToken || trim($qrToken) === '') {
            throw ApiException::badRequest('QR code tidak valid');
        }
        $now = Carbon::now();

        $token = SessionQrToken::query()
            ->where('token', trim($qrToken))
            ->with([
                'schedule' => fn ($q) => $q->with([
                    'lab' => fn ($lq) => $lq->select(['id', 'kode', 'nama']),
                    'course' => fn ($cq) => $cq->select(['id', 'kode', 'nama', 'instrukturId', 'asistenNama']),
                ]),
            ])
            ->first();
        if (! $token || ! $token->expiresAt || $token->expiresAt->lte($now)) {
            throw ApiException::badRequest('QR code tidak valid atau sudah kedaluwarsa');
        }
        $s = $token->schedule;
        if (! $s) {
            throw ApiException::badRequest('Sesi praktikum tidak aktif');
        }
        if ($s->deletedAt || $s->status !== 'AKTIF') {
            throw ApiException::badRequest('Sesi praktikum tidak aktif');
        }

        $day = Time::startOfJakartaDay($token->tanggal ?? $token->createdAt);
        $atts = Attendance::query()
            ->where('Attendance.sesiId', $s->id)
            ->where('Attendance.tanggal', $day)
            ->whereNull('Attendance.deletedAt')
            ->when(
                $token->pertemuanKe !== null,
                fn ($q) => $q->where('Attendance.pertemuanKe', $token->pertemuanKe),
            )
            ->orderBy('Attendance.userId', 'asc')
            ->orderBy('Attendance.asistenNama', 'asc')
            ->select('Attendance.*')
            ->get();
        $atts->load(['user' => fn ($q) => $q->select(['id', 'nama', 'email', 'role', 'subRoles'])]);

        $members = [];
        foreach ($atts as $a) {
            if ($a->userId) {
                $members[] = [
                    'id' => $a->user?->id,
                    'nama' => $a->user?->nama,
                    'email' => $a->user?->email,
                    'peran' => PeranPengajar::peran($a->user) ?? 'LAINNYA',
                    'status' => $a->status,
                    'pertemuanKe' => $a->pertemuanKe,
                    'materi' => $a->materi,
                    'validatedBy' => $a->validatedBy,
                    'validatedAt' => $a->validatedAt ? self::dt($a->validatedAt) : null,
                ];
            } else {
                // Baris asisten dosen (userId null, asistenNama terisi).
                $members[] = [
                    'id' => $a->asistenNama,
                    'nama' => $a->asistenNama,
                    'email' => null,
                    'peran' => 'ASISTEN_DOSEN',
                    'status' => $a->status,
                    'pertemuanKe' => $a->pertemuanKe,
                    'materi' => $a->materi,
                    'validatedBy' => $a->validatedBy,
                    'validatedAt' => $a->validatedAt ? self::dt($a->validatedAt) : null,
                ];
            }
        }
        $members = $this->sortPengajar($members);

        // Tandai sudah dipindai (audit only, tidak mengubah status kehadiran)
        try {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'QR_VALIDATE_SCAN',
                'objectType' => 'SessionQrToken',
                'objectId' => $token->id,
                'newValue' => ['sesiId' => $s->id, 'scannedBy' => $actorId, 'scannedAt' => self::dt($now)],
            ]);
        } catch (\Throwable) {
            // audit log tidak boleh mencegah validasi
        }

        $firstMateri = null;
        foreach ($members as $m) {
            if (! empty($m['materi'])) {
                $firstMateri = $m['materi'];
                break;
            }
        }

        return [
            'valid' => true,
            'tokenId' => $token->id,
            'expiresAt' => $token->expiresAt,
            'sesi' => [
                'id' => $s->id,
                'mataKuliah' => $s->course?->nama ?? $s->mataKuliah,
                'kode' => $s->course?->kode ?? null,
                'kelas' => $s->kelas,
                'semester' => $s->semester,
                'jamMulai' => $s->jamMulai,
                'jamSelesai' => $s->jamSelesai,
                'lab' => $s->lab,
            ],
            'scannedAt' => $now,
            'scannedBy' => $actorId,
            'pertemuanKe' => $token->pertemuanKe ?? ($members[0]['pertemuanKe'] ?? null),
            'materi' => $firstMateri,
            'members' => $members,
            'totalHadir' => count(array_filter($members, fn ($m) => $m['status'] === 'HADIR')),
            'totalMembers' => count($members),
        ];
    }

    /**
     * KM kelas mengonfirmasi validasi kehadiran setelah memindai QR.
     * Menandai attendance records sebagai divalidasi oleh petugas scan.
     *
     * @see AttendanceService.confirmValidation
     */
    public function confirmValidation(?string $qrToken, string $actorId)
    {
        if (! $qrToken || trim($qrToken) === '') {
            throw ApiException::badRequest('QR code tidak valid');
        }
        $now = Carbon::now();

        $token = SessionQrToken::query()
            ->where('token', trim($qrToken))
            ->with('schedule')
            ->first();
        if (! $token || ! $token->expiresAt || $token->expiresAt->lte($now)) {
            throw ApiException::badRequest('QR code tidak valid atau sudah kedaluwarsa');
        }
        $s = $token->schedule;
        if (! $s) {
            throw ApiException::badRequest('Sesi praktikum tidak aktif');
        }
        if ($s->deletedAt || $s->status !== 'AKTIF') {
            throw ApiException::badRequest('Sesi praktikum tidak aktif');
        }

        $day = Time::startOfJakartaDay($token->tanggal ?? $token->createdAt);

        $atts = Attendance::query()
            ->where('sesiId', $s->id)
            ->where('tanggal', $day)
            ->whereNull('deletedAt')
            ->when(
                $token->pertemuanKe !== null,
                fn ($q) => $q->where('pertemuanKe', $token->pertemuanKe),
            )
            ->get();

        foreach ($atts as $a) {
            $a->update([
                'validatedBy' => $actorId,
                'validatedAt' => $now,
                'validationSource' => 'QR_KM',
            ]);
            try {
                $this->audit->log([
                    'actorId' => $actorId,
                    'action' => 'QR_VALIDATE_CONFIRM',
                    'objectType' => 'Attendance',
                    'objectId' => $a->id,
                    'newValue' => [
                        'validatedBy' => $actorId,
                        'validatedAt' => self::dt($now),
                        'validationSource' => 'QR_KM',
                    ],
                ]);
            } catch (\Throwable) {
                // audit log tidak boleh mencegah validasi
            }
        }

        return [
            'ok' => true,
            'sesiId' => $s->id,
            'validated' => count($atts),
            'date' => Time::isoDate($day),
        ];
    }

    /**
     * Daftar mata kuliah yang diampu instruktur atau diikuti asisten dosen
     * (untuk dropdown pembuatan sesi).
     *
     * @see AttendanceService.instrukturCourses
     */
    public function instrukturCourses(string $actorId, ?string $periodeId = null)
    {
        $targetPeriode = $periodeId ?? $this->currentPeriodeId();
        $courses = MataKuliah::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->when($targetPeriode, fn ($q, $p) => $q->where('periodeId', $p))
            ->where('instrukturId', $actorId)
            ->orderBy('kode', 'asc')
            ->get(['id', 'kode', 'nama', 'dosenNama', 'asistenNama', 'instrukturId']);

        // Ambil daftar kelas unik dari jadwal aktif hari ini dan mendatang
        $today = Time::todayJakarta();
        $todayDow = Time::dayOfWeekJakarta($today);
        $schedules = Schedule::query()
            ->whereIn('mataKuliahId', $courses->pluck('id')->all())
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->where('tanggalSelesai', '>=', $today)
            ->when($targetPeriode, fn ($q, $p) => $q->where('periodeId', $p))
            ->with(['lab' => fn ($q) => $q->select(['id', 'kode'])])
            ->orderBy('jamMulai', 'asc')
            ->get(['id', 'mataKuliahId', 'labId', 'kelas', 'hari', 'jamMulai', 'jamSelesai', 'jenis', 'tanggalMulai', 'tanggalSelesai']);

        $kelasByCourse = [];
        $kelasDetailByCourse = [];
        $jadwalHariIniByCourse = [];
        foreach ($schedules as $s) {
            // Jadwal sekali pakai bukan kelas rutin; hanya dipakai untuk jadwal hari
            // pelaksanaannya agar tidak muncul sebagai kelas berulang.
            if ($s->jenis !== 'KEGIATAN_KHUSUS') {
                $kelasByCourse[$s->mataKuliahId][$s->kelas] = true;
                $kelasDetailByCourse[$s->mataKuliahId][] = [
                    'id' => $s->id,
                    'kelas' => $s->kelas,
                    'hari' => $s->hari,
                    'jamMulai' => $s->jamMulai,
                    'jamSelesai' => $s->jamSelesai,
                    'labKode' => $s->lab?->kode ?? null,
                ];
            }
            if ($s->hari === $todayDow && $s->tanggalMulai <= $today && $s->tanggalSelesai >= $today) {
                $jadwalHariIniByCourse[$s->mataKuliahId][] = [
                    'kelas' => $s->kelas,
                    'jamMulai' => $s->jamMulai,
                    'jamSelesai' => $s->jamSelesai,
                    'labKode' => $s->lab?->kode ?? null,
                ];
            }
        }

        $results = [];
        foreach ($courses as $c) {
            $userDetails = [];
            if ($c->instrukturId) {
                $u = User::query()
                    ->where('id', $c->instrukturId)
                    ->first(['nama', 'email', 'nim', 'subRoles']);
                if ($u) {
                    $userDetails[$c->instrukturId] = [
                        'nama' => $u->nama,
                        'email' => $u->email,
                        'nim' => $u->nim,
                        'subRoles' => $u->subRoles,
                    ];
                }
            }

            $kelas = isset($kelasByCourse[$c->id]) ? array_keys($kelasByCourse[$c->id]) : [];
            sort($kelas);
            $kelasDetail = $kelasDetailByCourse[$c->id] ?? [];
            usort($kelasDetail, fn ($a, $b) => ($a['hari'] <=> $b['hari'])
                ?: strcmp((string) $a['jamMulai'], (string) $b['jamMulai'])
                ?: strcmp((string) $a['kelas'], (string) $b['kelas']));

            $team = [];
            if ($c->instrukturId) {
                $member = ['id' => $c->instrukturId];
                $detail = $userDetails[$c->instrukturId] ?? null;
                if ($detail) {
                    $member['nama'] = $detail['nama'];
                    $member['email'] = $detail['email'];
                    $member['nim'] = $detail['nim'];
                    $member['subRoles'] = $detail['subRoles'];
                }
                $member['peran'] = 'INSTRUKTUR';
                $team[] = $member;
            }
            foreach (array_filter($c->asistenNama ?? [], fn ($n) => is_string($n) && trim($n) !== '') as $nama) {
                $team[] = ['id' => $nama, 'nama' => $nama, 'email' => null, 'nim' => null, 'peran' => 'ASISTEN_DOSEN'];
            }

            $results[] = [
                'id' => $c->id,
                'kode' => $c->kode,
                'nama' => $c->nama,
                'dosenNama' => $c->dosenNama,
                'instrukturId' => $c->instrukturId,
                'asistenNama' => $c->asistenNama,
                'kelas' => $kelas,
                'kelasDetail' => $kelasDetail,
                'jadwalHariIni' => $jadwalHariIniByCourse[$c->id] ?? [],
                'asistenCount' => count($c->asistenNama ?? []),
                'team' => $team,
            ];
        }

        return $results;
    }

    /**
     * Riwayat sesi absensi yang dibuat oleh instruktur (dikelompokkan per
     * sesi + tanggal + pertemuan).
     *
     * @see AttendanceService.instrukturSessions
     */
    public function instrukturSessions(string $actorId, int $limit = 20, ?string $periodeId = null)
    {
        $take = min(self::MAX_LIMIT, max(1, $limit ?: 20));
        $rows = Attendance::query()
            ->whereNull('deletedAt')
            ->where('qrTokenScanned', 'INSTRUKTUR_SESSION')
            ->whereHas('sesi.course', fn ($q) => $q->where('instrukturId', $actorId))
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->with([
                'sesi' => fn ($q) => $q
                    ->select(['id', 'mataKuliah', 'mataKuliahId', 'kelas', 'jamMulai', 'jamSelesai'])
                    ->with(['lab' => fn ($lq) => $lq->select(['id', 'kode'])]),
                'user' => fn ($q) => $q->select(['id', 'nama', 'role', 'subRoles']),
            ])
            ->orderByDesc('tanggal')
            ->orderByDesc('pertemuanKe')
            ->get();

        $groups = [];
        foreach ($rows as $row) {
            $tanggal = $row->tanggal ? Time::isoDate($row->tanggal) : null;
            $key = $row->sesiId.'|'.($tanggal ?? '-').'|'.($row->pertemuanKe ?? 0);
            if (! isset($groups[$key])) {
                $groups[$key] = [
                    'key' => $key,
                    'sesiId' => $row->sesiId,
                    'mataKuliahId' => $row->sesi?->mataKuliahId,
                    'mataKuliah' => $row->sesi?->mataKuliah,
                    'kelas' => $row->sesi?->kelas,
                    'labKode' => $row->sesi?->lab?->kode ?? null,
                    'jamMulai' => $row->sesi?->jamMulai,
                    'jamSelesai' => $row->sesi?->jamSelesai,
                    'tanggal' => $tanggal,
                    'pertemuanKe' => $row->pertemuanKe,
                    'materi' => $row->materi,
                    'total' => 0,
                    'hadir' => 0,
                    'validated' => 0,
                    'members' => [],
                ];
            }
            $groups[$key]['total'] += 1;
            if ($row->status === 'HADIR') {
                $groups[$key]['hadir'] += 1;
            }
            if ($row->validatedAt) {
                $groups[$key]['validated'] += 1;
            }
            $groups[$key]['members'][] = [
                'id' => $row->user?->id,
                'attendanceId' => $row->id,
                'nama' => $row->user?->nama,
                'peran' => PeranPengajar::peran($row->user),
                'status' => $row->status,
                'validated' => (bool) $row->validatedAt,
            ];
            if (! $groups[$key]['materi'] && $row->materi) {
                $groups[$key]['materi'] = $row->materi;
            }
        }

        $result = [];
        foreach (array_slice(array_values($groups), 0, $take) as $group) {
            $group['members'] = $this->sortPengajar($group['members']);
            // Data hanya boleh dikoreksi selama belum ada satu pun catatan yang divalidasi KM.
            $group['canEdit'] = $group['validated'] === 0;
            $result[] = $group;
        }

        return $result;
    }

    /**
     * Instruktur mengoreksi status kehadiran/materi pada satu sesi selama KM
     * belum memvalidasi. Setelah ada catatan tervalidasi, data bersifat baca-saja.
     *
     * @see AttendanceService.updateInstrukturSession
     */
    public function updateInstrukturSession(string $sesiId, array $body, array $actor)
    {
        if (! is_array($body['records'] ?? null) || count($body['records']) === 0) {
            throw ApiException::badRequest('Tidak ada data absensi yang akan diperbarui');
        }
        if (empty($body['tanggal'])) {
            throw ApiException::badRequest('Tanggal absensi wajib diisi');
        }
        $day = $this->parseJakartaDay($body['tanggal'], 'Tanggal absensi tidak valid');

        $sesi = Schedule::query()
            ->where('id', $sesiId)
            ->with(['course' => fn ($q) => $q->select(['id', 'instrukturId'])])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi absensi tidak ditemukan');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }

        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && $sesi->course->instrukturId !== $actor['sub']) {
            throw ApiException::forbidden('Hanya instruktur pengampu mata kuliah ini yang dapat mengoreksi absensi');
        }

        $pertemuanKe = $body['pertemuanKe'] ?? null;
        $records = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->get();
        if ($records->isEmpty()) {
            throw ApiException::notFound('Catatan absensi tidak ditemukan');
        }
        if ($records->contains(fn ($r) => $r->validatedAt || $r->validatedBy)) {
            throw ApiException::badRequest('Absensi sudah divalidasi KM dan hanya dapat dilihat');
        }

        $allowedIds = [];
        foreach ($records as $r) {
            $allowedIds[$r->id] = true;
        }
        $statusById = [];
        foreach ($body['records'] as $record) {
            $recordId = $record['id'] ?? null;
            if (! $recordId || ! isset($allowedIds[$recordId])) {
                throw ApiException::badRequest('Catatan absensi tidak sesuai dengan sesi ini');
            }
            if (! in_array($record['status'] ?? null, self::ATTENDANCE_STATUSES, true)) {
                throw ApiException::badRequest('Status absensi tidak valid');
            }
            $statusById[$recordId] = $record['status'];
        }

        $materiProvided = array_key_exists('materi', $body);
        $materi = $materiProvided
            ? ((trim((string) ($body['materi'] ?? '')) !== '') ? trim((string) $body['materi']) : null)
            : null;
        foreach ($records as $record) {
            $status = $statusById[$record->id] ?? $record->status;
            $oldStatus = $record->status;
            $oldMateri = $record->materi;
            $data = [
                'status' => $status,
                'correctedBy' => $actor['sub'],
                'correctionReason' => 'Koreksi absensi instruktur sebelum validasi KM',
                'oldValue' => $oldStatus,
            ];
            if ($materiProvided) {
                $data['materi'] = $materi;
            }
            $record->update($data);
            $this->audit->log([
                'actorId' => $actor['sub'],
                'action' => 'INSTRUKTUR_SESSION_UPDATE',
                'objectType' => 'Attendance',
                'objectId' => $record->id,
                'oldValue' => ['status' => $oldStatus, 'materi' => $oldMateri],
                'newValue' => [
                    'status' => $record->status,
                    'materi' => $record->materi,
                    'sesiId' => $sesiId,
                    'tanggal' => self::dt($day),
                    'pertemuanKe' => $pertemuanKe,
                ],
            ]);
        }

        return [
            'ok' => true,
            'sesiId' => $sesiId,
            'date' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
            'updated' => count($records),
        ];
    }

    /**
     * Tampilkan kembali QR validasi KM untuk sesi absensi yang sudah tersimpan.
     * Hanya berlaku selama belum ada catatan yang divalidasi KM.
     *
     * @see AttendanceService.instrukturSessionQr
     */
    public function instrukturSessionQr(string $sesiId, array $body, array $actor)
    {
        if (empty($body['tanggal'])) {
            throw ApiException::badRequest('Tanggal absensi wajib diisi');
        }
        $day = $this->parseJakartaDay($body['tanggal'], 'Tanggal absensi tidak valid');

        $sesi = Schedule::query()
            ->where('id', $sesiId)
            ->with([
                'lab' => fn ($q) => $q->select(['id', 'kode']),
                'course' => fn ($q) => $q->select(['id', 'kode', 'nama', 'instrukturId']),
            ])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi absensi tidak ditemukan');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && $sesi->course->instrukturId !== $actor['sub']) {
            throw ApiException::forbidden('Hanya instruktur pengampu mata kuliah ini yang dapat menampilkan QR sesi');
        }

        $pertemuanKe = $body['pertemuanKe'] ?? null;
        $records = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->get(['id', 'materi', 'validatedAt', 'validatedBy']);
        if ($records->isEmpty()) {
            throw ApiException::notFound('Catatan absensi tidak ditemukan');
        }
        if ($records->contains(fn ($r) => $r->validatedAt || $r->validatedBy)) {
            throw ApiException::badRequest('Absensi sudah divalidasi KM dan hanya dapat dilihat');
        }

        $tokenResult = $this->createSessionToken($sesi->id, $actor['sub'], [
            'tanggal' => $day,
            'pertemuanKe' => $pertemuanKe,
        ]);

        $materi = null;
        foreach ($records as $r) {
            if (! empty($r->materi)) {
                $materi = $r->materi;
                break;
            }
        }

        return [
            'ok' => true,
            'date' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
            'materi' => $materi,
            'sesi' => [
                'id' => $sesi->id,
                'mataKuliah' => $sesi->course->nama,
                'kode' => $sesi->course->kode,
                'kelas' => $sesi->kelas,
                'jamMulai' => $sesi->jamMulai,
                'jamSelesai' => $sesi->jamSelesai,
                'lab' => $sesi->lab,
            ],
            'qrToken' => $tokenResult['token'],
            'qrExpiresAt' => $tokenResult['expiresAt'],
            'marked' => count($records),
        ];
    }

    /**
     * Status ringan untuk memantau validasi KM pada sesi yang baru dibuat.
     *
     * @see AttendanceService.instrukturSessionStatus
     */
    public function instrukturSessionStatus(string $sesiId, array $query, array $actor)
    {
        if (empty($query['tanggal'])) {
            throw ApiException::badRequest('Tanggal absensi wajib diisi');
        }
        $day = $this->parseJakartaDay($query['tanggal'], 'Tanggal absensi tidak valid');
        $rawPertemuan = $query['pertemuanKe'] ?? null;
        $pertemuanKe = ($rawPertemuan === null || $rawPertemuan === '') ? null : (int) $rawPertemuan;

        $sesi = Schedule::query()
            ->where('id', $sesiId)
            ->with(['course' => fn ($q) => $q->select(['id', 'instrukturId', 'asistenNama'])])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi absensi tidak ditemukan');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }

        $isOwner = $sesi->course->instrukturId === $actor['sub'];
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && ! $isOwner) {
            throw ApiException::forbidden('Anda tidak terdaftar pada sesi absensi ini');
        }

        $records = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->get(['status', 'validatedAt', 'validatedBy']);
        $total = count($records);
        $validated = count($records->filter(fn ($r) => $r->validatedAt || $r->validatedBy));
        $hadir = count($records->filter(fn ($r) => $r->status === 'HADIR'));

        return [
            'sesiId' => $sesiId,
            'tanggal' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
            'total' => $total,
            'validated' => $validated,
            'hadir' => $hadir,
            'fullyValidated' => $total > 0 && $validated >= $total,
        ];
    }

    /**
     * Hapus semua catatan absensi pada satu sesi instruktur (sesiId + tanggal +
     * pertemuanKe) yang belum divalidasi KM. Soft delete (deletedAt) agar audit
     * trail tetap tercatat. Hanya instruktur pengampu / admin yang boleh.
     *
     * @see AttendanceService.instrukturSessionDelete
     */
    public function instrukturSessionDelete(string $sesiId, array $query, array $actor)
    {
        if (empty($query['tanggal'])) {
            throw ApiException::badRequest('Tanggal absensi wajib diisi');
        }
        $day = $this->parseJakartaDay($query['tanggal'], 'Tanggal absensi tidak valid');
        $rawPertemuan = $query['pertemuanKe'] ?? null;
        $pertemuanKe = ($rawPertemuan === null || $rawPertemuan === '') ? null : (int) $rawPertemuan;

        $sesi = Schedule::query()
            ->where('id', $sesiId)
            ->with(['course' => fn ($q) => $q->select(['id', 'instrukturId', 'asistenNama'])])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi absensi tidak ditemukan');
        }
        if (! $sesi->course) {
            throw ApiException::badRequest('Sesi belum tertaut dengan mata kuliah');
        }

        $isOwner = $sesi->course->instrukturId === $actor['sub'];
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && ! $isOwner) {
            throw ApiException::forbidden('Anda tidak terdaftar pada sesi absensi ini');
        }

        $records = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->get(['id', 'validatedAt', 'status', 'userId']);
        if ($records->isEmpty()) {
            throw ApiException::notFound('Tidak ada catatan absensi pada sesi ini');
        }

        // Sesi yang sudah divalidasi KM (minimal satu catatan) tidak boleh dihapus.
        if ($records->contains(fn ($r) => $r->validatedAt)) {
            throw ApiException::badRequest(
                'Tidak dapat menghapus sesi yang sudah divalidasi KM. Catatan sudah terkunci.',
            );
        }

        $now = Carbon::now();
        Attendance::query()
            ->whereIn('id', $records->pluck('id')->all())
            ->update(['deletedAt' => $now, 'updatedAt' => $now]);

        $this->audit->log([
            'actorId' => $actor['sub'],
            'action' => 'INSTRUKTUR_SESSION_DELETE',
            'objectType' => 'Attendance',
            'objectId' => $sesiId,
            'oldValue' => [
                'count' => count($records),
                'tanggal' => Time::isoDate($day),
                'pertemuanKe' => $pertemuanKe,
            ],
            'newValue' => ['deletedAt' => self::dt($now)],
        ]);

        return [
            'deleted' => count($records),
            'sesiId' => $sesiId,
            'tanggal' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
        ];
    }

    /**
     * Admin: KPI absensi keseluruhan.
     *
     * @see AttendanceService.adminStats
     */
    public function adminStats(?string $periodeId = null)
    {
        $totalSessions = Attendance::query()
            ->whereNull('deletedAt')
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->groupBy('sesiId')
            ->pluck('sesiId')
            ->count();
        $totalAttendance = Attendance::query()
            ->whereNull('deletedAt')
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->count();
        $hadirCount = Attendance::query()
            ->whereNull('deletedAt')
            ->where('status', 'HADIR')
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->count();

        // Get all attendance records to compute per-course stats
        $allAtts = Attendance::query()
            ->whereNull('deletedAt')
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->with([
                'sesi' => fn ($q) => $q->select(['id', 'mataKuliah', 'kelas', 'mataKuliahId']),
                'user' => fn ($q) => $q->select(['id', 'nama', 'email', 'role', 'subRoles']),
            ])
            ->get();

        // Group by mataKuliahId
        $byCourse = [];
        foreach ($allAtts as $a) {
            $mkId = $a->sesi?->mataKuliahId;
            if (! $mkId) {
                continue;
            }
            if (! isset($byCourse[$mkId])) {
                $byCourse[$mkId] = [
                    'kode' => $a->sesi?->mataKuliah,
                    'nama' => $a->sesi?->mataKuliah,
                    'total' => 0,
                    'hadir' => 0,
                    'pertemuan' => [],
                ];
            }
            $byCourse[$mkId]['total'] += 1;
            if ($a->status === 'HADIR') {
                $byCourse[$mkId]['hadir'] += 1;
            }
            if ($a->pertemuanKe !== null) {
                $byCourse[$mkId]['pertemuan'][$a->pertemuanKe] = true;
            }
        }

        $courses = [];
        foreach ($byCourse as $c) {
            $courses[] = [
                'kode' => $c['kode'],
                'nama' => $c['nama'],
                'total' => $c['total'],
                'hadir' => $c['hadir'],
                'notHadir' => $c['total'] - $c['hadir'],
                'pertemuanCount' => count($c['pertemuan']),
                'hadirRate' => $c['total'] > 0 ? (int) round(($c['hadir'] / $c['total']) * 100) : 0,
            ];
        }

        return [
            'totalSessions' => $totalSessions,
            'totalAttendance' => $totalAttendance,
            'hadirCount' => $hadirCount,
            'notHadirCount' => $totalAttendance - $hadirCount,
            'hadirRate' => $totalAttendance > 0 ? (int) round(($hadirCount / $totalAttendance) * 100) : 0,
            'courses' => $courses,
        ];
    }

    /**
     * Admin: daftar mata kuliah dengan ringkasan absensi.
     *
     * @see AttendanceService.adminCourses
     */
    public function adminCourses(?string $periodeId = null)
    {
        $atts = Attendance::query()
            ->whereNull('deletedAt')
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->with([
                'sesi' => fn ($q) => $q->select(['id', 'mataKuliahId', 'mataKuliah', 'kelas']),
                'user' => fn ($q) => $q->select(['id', 'nama', 'role', 'subRoles']),
            ])
            ->orderByDesc('scannedAt')
            ->get();

        $byCourse = [];
        foreach ($atts as $a) {
            $mkId = $a->sesi?->mataKuliahId;
            if (! $mkId) {
                continue;
            }
            if (! isset($byCourse[$mkId])) {
                $byCourse[$mkId] = [
                    'id' => $mkId,
                    'kode' => $a->sesi?->mataKuliah,
                    'nama' => $a->sesi?->mataKuliah,
                    'total' => 0,
                    'hadir' => 0,
                    'instruktur' => [],
                    'asdos' => [],
                    'pertemuan' => [],
                ];
            }
            $byCourse[$mkId]['total'] += 1;
            if ($a->status === 'HADIR') {
                $byCourse[$mkId]['hadir'] += 1;
            }
            $peran = PeranPengajar::peran($a->user);
            if ($peran === 'INSTRUKTUR') {
                $byCourse[$mkId]['instruktur'][$a->userId] = true;
            }
            if ($a->pertemuanKe !== null) {
                $byCourse[$mkId]['pertemuan'][$a->pertemuanKe] = true;
            }
        }

        $result = [];
        foreach ($byCourse as $c) {
            $result[] = [
                'id' => $c['id'],
                'kode' => $c['kode'],
                'nama' => $c['nama'],
                'total' => $c['total'],
                'hadir' => $c['hadir'],
                'notHadir' => $c['total'] - $c['hadir'],
                'hadirRate' => $c['total'] > 0 ? (int) round(($c['hadir'] / $c['total']) * 100) : 0,
                'instrukturCount' => count($c['instruktur']),
                'asdosCount' => count($c['asdos']),
                'pertemuanCount' => count($c['pertemuan']),
            ];
        }

        return $result;
    }

    /**
     * Admin: detail absensi per mata kuliah per pertemuan (instruktur + asdos).
     *
     * @see AttendanceService.adminCourseDetail
     */
    public function adminCourseDetail(string $courseId, ?string $periodeId = null)
    {
        $atts = Attendance::query()
            ->whereNull('deletedAt')
            ->whereHas('sesi', fn ($q) => $q->where('mataKuliahId', $courseId))
            ->when($periodeId, fn ($q, $p) => $q->where('periodeId', $p))
            ->with([
                'sesi' => fn ($q) => $q
                    ->select(['id', 'mataKuliah', 'kelas', 'hari', 'jamMulai', 'jamSelesai', 'tanggalMulai', 'tanggalSelesai'])
                    ->with(['lab' => fn ($lq) => $lq->select(['id', 'kode'])]),
                'user' => fn ($q) => $q->select(['id', 'nama', 'email', 'role', 'subRoles']),
            ])
            ->orderBy('scannedAt', 'asc')
            ->get();

        // Ringkasan per pertemuan (dipakai tabel utama halaman admin).
        // Satu mata kuliah bisa terdiri dari beberapa kelas dan pengajar yang sama
        // mengajar di lebih dari satu kelas, sehingga anggota digabung per pengguna
        // agar tidak tampil berulang pada pertemuan yang sama.
        $byPertemuan = [];

        // Riwayat per sesi + tanggal (dipakai panel koreksi cadangan admin).
        $riwayatMap = [];

        $courseNama = '';
        $courseKode = '';

        foreach ($atts as $a) {
            if ($courseNama === '') {
                $courseNama = (string) ($a->sesi?->mataKuliah ?? '');
                $courseKode = (string) ($a->sesi?->mataKuliah ?? '');
            }
            $pk = $a->pertemuanKe ?? 0;
            if (! isset($byPertemuan[$pk])) {
                $byPertemuan[$pk] = ['pertemuanKe' => $pk, 'instruktur' => [], 'asdos' => []];
            }
            $peran = PeranPengajar::peran($a->user);
            $bucket = $peran === 'INSTRUKTUR' ? 'instruktur' : null;
            if ($bucket) {
                $kelas = (string) ($a->sesi?->kelas ?? '');
                $uid = $a->userId;
                if (! isset($byPertemuan[$pk][$bucket][$uid])) {
                    $byPertemuan[$pk][$bucket][$uid] = [
                        'id' => $uid,
                        'nama' => $a->user?->nama,
                        'status' => $a->status,
                        'classes' => $kelas !== '' ? [$kelas] : [],
                    ];
                } else {
                    // Hadir di salah satu kelas sudah dianggap hadir pada pertemuan ini.
                    if ($a->status === 'HADIR') {
                        $byPertemuan[$pk][$bucket][$uid]['status'] = 'HADIR';
                    }
                    if ($kelas !== '' && ! in_array($kelas, $byPertemuan[$pk][$bucket][$uid]['classes'], true)) {
                        $byPertemuan[$pk][$bucket][$uid]['classes'][] = $kelas;
                    }
                }
            }

            $tanggal = $a->tanggal ? Time::isoDate($a->tanggal) : null;
            $key = $a->sesiId.'|'.($tanggal ?? '-').'|'.$pk;
            if (! isset($riwayatMap[$key])) {
                $riwayatMap[$key] = [
                    'key' => $key,
                    'sesiId' => $a->sesiId,
                    'tanggal' => $tanggal,
                    'pertemuanKe' => $a->pertemuanKe,
                    'kelas' => $a->sesi?->kelas,
                    'labKode' => $a->sesi?->lab?->kode ?? null,
                    'jamMulai' => $a->sesi?->jamMulai,
                    'jamSelesai' => $a->sesi?->jamSelesai,
                    'materi' => $a->materi,
                    'members' => [],
                ];
            }
            if (! $riwayatMap[$key]['materi'] && $a->materi) {
                $riwayatMap[$key]['materi'] = $a->materi;
            }
            $uid = $a->userId;
            if (! isset($riwayatMap[$key]['members'][$uid])) {
                $riwayatMap[$key]['members'][$uid] = [
                    'attendanceId' => $a->id,
                    'id' => $uid,
                    'nama' => $a->user?->nama,
                    'peran' => $peran,
                    'status' => $a->status,
                    'validated' => (bool) $a->validatedAt,
                    'validatedAt' => $a->validatedAt ? self::dt($a->validatedAt) : null,
                    'validatedBy' => $a->validatedBy,
                    'validationSource' => $a->validationSource,
                    'kaprodiValidated' => (bool) $a->kaprodiValidatedAt,
                    'kaprodiValidatedAt' => $a->kaprodiValidatedAt ? self::dt($a->kaprodiValidatedAt) : null,
                ];
            } else {
                $m = &$riwayatMap[$key]['members'][$uid];
                if ($a->status === 'HADIR') {
                    $m['status'] = 'HADIR';
                }
                if ($a->validatedAt) {
                    $m['validated'] = true;
                    $m['validatedAt'] = self::dt($a->validatedAt);
                    $m['validatedBy'] = $a->validatedBy;
                    $m['validationSource'] = $a->validationSource;
                }
                if ($a->kaprodiValidatedAt) {
                    $m['kaprodiValidated'] = true;
                    $m['kaprodiValidatedAt'] = self::dt($a->kaprodiValidatedAt);
                }
                unset($m);
            }
        }

        // Instruktur selalu tampil di atas asisten di setiap pertemuan.
        $byNama = fn (array $x, array $y) => strcmp((string) ($x['nama'] ?? ''), (string) ($y['nama'] ?? ''));
        $pertemuan = [];
        foreach ($byPertemuan as $p) {
            $instruktur = array_values($p['instruktur']);
            usort($instruktur, $byNama);
            foreach ($instruktur as &$m) {
                sort($m['classes']);
            }
            unset($m);
            $asdos = array_values($p['asdos']);
            usort($asdos, $byNama);
            foreach ($asdos as &$m) {
                sort($m['classes']);
            }
            unset($m);
            $members = array_merge($instruktur, $asdos);
            $allClasses = [];
            foreach ($members as $m) {
                foreach ($m['classes'] as $cl) {
                    $allClasses[$cl] = true;
                }
            }
            $allClasses = array_keys($allClasses);
            sort($allClasses);
            $pertemuan[] = [
                'pertemuanKe' => $p['pertemuanKe'],
                'classes' => $allClasses,
                'total' => count($members),
                'hadir' => count(array_filter($members, fn ($m) => $m['status'] === 'HADIR')),
                'instruktur' => $instruktur,
                'asdos' => $asdos,
            ];
        }
        usort($pertemuan, fn ($a, $b) => $a['pertemuanKe'] <=> $b['pertemuanKe']);

        $riwayat = [];
        foreach ($riwayatMap as $group) {
            $group['members'] = $this->sortPengajar(array_values($group['members']));
            $riwayat[] = $group;
        }
        usort($riwayat, function ($a, $b) {
            $da = (string) ($a['tanggal'] ?? '');
            $db = (string) ($b['tanggal'] ?? '');

            return strcmp($db, $da)
                ?: (((int) ($b['pertemuanKe'] ?? 0)) - ((int) ($a['pertemuanKe'] ?? 0)));
        });

        return [
            'courseId' => $courseId,
            'kode' => $courseKode,
            'nama' => $courseNama,
            'pertemuan' => $pertemuan,
            'riwayat' => $riwayat,
        ];
    }

    /**
     * Cadangan validasi: Admin System boleh mengoreksi status dan menandai
     * validasi KM/kaprodi ketika pengguna berwenang tidak sempat melakukannya.
     * Setiap perubahan menyimpan alasan dan jejak audit.
     *
     * @see AttendanceService.adminAdjustSession
     */
    public function adminAdjustSession(array $body, array $actor)
    {
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM') {
            throw ApiException::forbidden('Hanya admin sistem yang dapat mengoreksi absensi secara cadangan');
        }
        if (empty($body['sesiId'])) {
            throw ApiException::badRequest('Sesi absensi tidak valid');
        }
        if (empty($body['tanggal'])) {
            throw ApiException::badRequest('Tanggal absensi wajib diisi');
        }
        $day = $this->parseJakartaDay($body['tanggal'], 'Tanggal absensi tidak valid');
        $reason = trim((string) ($body['reason'] ?? ''));
        if ($reason === '') {
            throw ApiException::badRequest('Alasan koreksi wajib diisi');
        }

        $sesi = Schedule::query()
            ->where('id', $body['sesiId'])
            ->get(['id', 'deletedAt'])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi absensi tidak ditemukan');
        }

        $sesiId = $body['sesiId'];
        $pertemuanKe = $body['pertemuanKe'] ?? null;
        $rows = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->get();
        if ($rows->isEmpty()) {
            throw ApiException::notFound('Catatan absensi tidak ditemukan');
        }

        $allowedIds = [];
        foreach ($rows as $r) {
            $allowedIds[$r->id] = true;
        }
        $statusById = [];
        foreach ($body['records'] ?? [] as $record) {
            $recordId = $record['id'] ?? null;
            if (! $recordId || ! isset($allowedIds[$recordId])) {
                throw ApiException::badRequest('Catatan absensi tidak sesuai dengan sesi ini');
            }
            if (! in_array($record['status'] ?? null, self::ATTENDANCE_STATUSES, true)) {
                throw ApiException::badRequest('Status absensi tidak valid');
            }
            $statusById[$recordId] = $record['status'];
        }

        $statusOf = fn ($row) => $statusById[$row->id] ?? $row->status;
        $hadirRows = $rows->filter(fn ($row) => $statusOf($row) === 'HADIR')->values();

        $validateKmProvided = array_key_exists('validateKm', $body);
        $validateKm = $body['validateKm'] ?? null;
        $validateKaprodiProvided = array_key_exists('validateKaprodi', $body);
        $validateKaprodi = $body['validateKaprodi'] ?? null;

        $needsKm = $validateKaprodi === true;
        $allHadirValidated = true;
        foreach ($hadirRows as $row) {
            if (! $row->validatedAt) {
                $allHadirValidated = false;
                break;
            }
        }
        $kmAvailable = $allHadirValidated || $validateKm === true;
        if ($needsKm && $hadirRows->isEmpty()) {
            throw ApiException::badRequest('Tidak ada pengajar hadir yang dapat divalidasi kaprodi');
        }
        if ($needsKm && ! $kmAvailable) {
            throw ApiException::badRequest('Validasi KM harus dilakukan sebelum validasi kaprodi');
        }

        $now = Carbon::now();
        $changed = 0;

        foreach ($rows as $row) {
            $status = $statusOf($row);
            $oldAudit = [
                'status' => $row->status,
                'validatedAt' => $row->validatedAt ? self::dt($row->validatedAt) : null,
                'kaprodiValidatedAt' => $row->kaprodiValidatedAt ? self::dt($row->kaprodiValidatedAt) : null,
            ];
            $data = [];
            if ($status !== $row->status) {
                $data['status'] = $status;
                $data['correctedBy'] = $actor['sub'];
                $data['correctionReason'] = $reason;
                $data['oldValue'] = $row->status;
            }

            if ($validateKmProvided) {
                if ($validateKm && $status === 'HADIR') {
                    if (! $row->validatedAt) {
                        $data['validatedBy'] = $actor['sub'];
                        $data['validatedAt'] = $now;
                        $data['validationSource'] = 'ADMIN_BACKUP';
                    }
                }
                if (! $validateKm) {
                    $data['validatedBy'] = null;
                    $data['validatedAt'] = null;
                    $data['validationSource'] = null;
                    $data['kaprodiValidatedBy'] = null;
                    $data['kaprodiValidatedAt'] = null;
                }
            }

            if ($validateKaprodiProvided) {
                if ($validateKaprodi && $status === 'HADIR') {
                    $data['kaprodiValidatedBy'] = $actor['sub'];
                    $data['kaprodiValidatedAt'] = $now;
                }
                if (! $validateKaprodi) {
                    $data['kaprodiValidatedBy'] = null;
                    $data['kaprodiValidatedAt'] = null;
                }
            }

            if (count($data) === 0) {
                continue;
            }
            $changed += 1;
            $row->update($data);
            $newValue = [];
            foreach ($data as $k => $v) {
                $newValue[$k] = $v instanceof \DateTimeInterface ? self::dt($v) : $v;
            }
            $newValue['reason'] = $reason;
            $newValue['sesiId'] = $sesiId;
            $newValue['tanggal'] = self::dt($day);
            $newValue['pertemuanKe'] = $pertemuanKe;
            $this->audit->log([
                'actorId' => $actor['sub'],
                'action' => 'ADMIN_ATTENDANCE_ADJUST',
                'objectType' => 'Attendance',
                'objectId' => $row->id,
                'oldValue' => $oldAudit,
                'newValue' => $newValue,
            ]);
        }

        return [
            'ok' => true,
            'sesiId' => $sesiId,
            'tanggal' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
            'updated' => $changed,
        ];
    }

    /**
     * Kaprodi menyetujui satu baris detail pertemuan untuk dihitung sebagai
     * insentif. Validasi KM tetap menjadi prasyarat dan kaprodi dapat membatalkan
     * persetujuan yang sudah diberikan.
     *
     * @see AttendanceService.kaprodiValidate
     */
    public function kaprodiValidate(string $attendanceId, bool $validated, array $actor)
    {
        if (! $attendanceId || trim($attendanceId) === '') {
            throw ApiException::badRequest('Catatan absensi tidak valid');
        }
        if (($actor['role'] ?? null) !== 'KAPRODI') {
            throw ApiException::forbidden('Hanya kaprodi yang dapat memvalidasi rekap');
        }
        $actorProdiId = $actor['prodiId'] ?? null;
        if (! $actorProdiId) {
            throw ApiException::forbidden('Akun kaprodi belum terhubung dengan prodi');
        }

        $attendance = Attendance::query()
            ->where('id', $attendanceId)
            ->select(['id', 'sesiId', 'deletedAt', 'status', 'qrTokenScanned', 'validatedAt', 'prodiId', 'kaprodiValidatedBy', 'kaprodiValidatedAt'])
            ->with(['sesi.course' => fn ($q) => $q->select(['id', 'prodiId'])])
            ->first();
        if (! $attendance || $attendance->deletedAt) {
            throw ApiException::notFound('Catatan absensi tidak ditemukan');
        }

        // Tolak data prodi lain tanpa membocorkan keberadaannya.
        $prodiId = $attendance->prodiId ?: ($attendance->sesi?->course?->prodiId ?: null);
        if ($prodiId !== $actorProdiId) {
            throw ApiException::notFound('Catatan absensi tidak ditemukan');
        }
        if ($attendance->qrTokenScanned !== 'INSTRUKTUR_SESSION') {
            throw ApiException::badRequest('Hanya catatan sesi instruktur yang dapat divalidasi kaprodi');
        }
        if ($validated) {
            if ($attendance->status !== 'HADIR') {
                throw ApiException::badRequest('Hanya pertemuan dengan status hadir yang dapat divalidasi');
            }
            if (! $attendance->validatedAt) {
                throw ApiException::badRequest('Pertemuan belum divalidasi KM');
            }
        }

        $now = Carbon::now();
        $oldValue = [
            'kaprodiValidatedBy' => $attendance->kaprodiValidatedBy,
            'kaprodiValidatedAt' => $attendance->kaprodiValidatedAt ? self::dt($attendance->kaprodiValidatedAt) : null,
        ];
        $newValue = [
            'kaprodiValidatedBy' => $validated ? $actor['sub'] : null,
            'kaprodiValidatedAt' => $validated ? $now : null,
        ];
        $attendance->update($newValue);
        $this->audit->log([
            'actorId' => $actor['sub'],
            'action' => $validated ? 'KAPRODI_VALIDATE' : 'KAPRODI_UNVALIDATE',
            'objectType' => 'Attendance',
            'objectId' => $attendanceId,
            'oldValue' => $oldValue,
            'newValue' => [
                'kaprodiValidatedBy' => $newValue['kaprodiValidatedBy'],
                'kaprodiValidatedAt' => $validated ? self::dt($now) : null,
            ],
        ]);

        return [
            'ok' => true,
            'attendanceId' => $attendanceId,
            'kaprodiValidated' => $validated,
            'kaprodiValidatedAt' => $newValue['kaprodiValidatedAt'],
        ];
    }

    /**
     * Kaprodi menyetujui atau membatalkan satu pertemuan utuh. Satu pertemuan
     * berisi beberapa baris (instruktur + asisten) sehingga satu aksi harus
     * mencakup semua pengajar yang hadir dan sudah divalidasi KM.
     *
     * @see AttendanceService.kaprodiValidateSession
     */
    public function kaprodiValidateSession(array $body, array $actor)
    {
        $sesiIdRaw = $body['sesiId'] ?? null;
        if (! $sesiIdRaw || trim((string) $sesiIdRaw) === '') {
            throw ApiException::badRequest('Sesi pertemuan tidak valid');
        }
        if (empty($body['tanggal'])) {
            throw ApiException::badRequest('Tanggal pertemuan wajib diisi');
        }
        $day = $this->parseJakartaDay($body['tanggal'], 'Tanggal pertemuan tidak valid');
        if (($actor['role'] ?? null) !== 'KAPRODI') {
            throw ApiException::forbidden('Hanya kaprodi yang dapat memvalidasi rekap');
        }
        $actorProdiId = $actor['prodiId'] ?? null;
        if (! $actorProdiId) {
            throw ApiException::forbidden('Akun kaprodi belum terhubung dengan prodi');
        }

        $sesi = Schedule::query()
            ->where('id', $body['sesiId'])
            ->select(['id', 'mataKuliahId', 'deletedAt'])
            ->with(['course' => fn ($q) => $q->select(['id', 'prodiId'])])
            ->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Pertemuan tidak ditemukan');
        }

        // Tolak data prodi lain tanpa membocorkan keberadaannya.
        $prodiId = $sesi->course?->prodiId ?? null;
        if ($prodiId !== $actorProdiId) {
            throw ApiException::notFound('Pertemuan tidak ditemukan');
        }

        $sesiId = $body['sesiId'];
        $pertemuanKe = $body['pertemuanKe'] ?? null;
        $rows = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('tanggal', $day)
            ->when(
                $pertemuanKe === null,
                fn ($q) => $q->whereNull('pertemuanKe'),
                fn ($q) => $q->where('pertemuanKe', $pertemuanKe),
            )
            ->whereNull('deletedAt')
            ->where('qrTokenScanned', 'INSTRUKTUR_SESSION')
            ->select(['id', 'status', 'validatedAt', 'kaprodiValidatedAt'])
            ->get();
        if ($rows->isEmpty()) {
            throw ApiException::notFound('Catatan pertemuan tidak ditemukan');
        }

        $validated = ($body['validated'] ?? null) !== false;
        $eligible = $rows->filter(fn ($r) => $r->status === 'HADIR' && $r->validatedAt)->values();
        if ($validated && $eligible->isEmpty()) {
            throw ApiException::badRequest('Belum ada pengajar hadir yang divalidasi KM pada pertemuan ini');
        }

        $target = $validated
            ? $eligible->filter(fn ($r) => ! $r->kaprodiValidatedAt)->values()
            : $rows->filter(fn ($r) => $r->kaprodiValidatedAt)->values();

        if ($target->isNotEmpty()) {
            // Simpan nilai lama sebelum update (objek TS tidak berubah setelah update).
            $oldValues = [];
            foreach ($target as $r) {
                $oldValues[$r->id] = $r->kaprodiValidatedAt ? self::dt($r->kaprodiValidatedAt) : null;
            }
            $now = Carbon::now();
            $actorSub = $actor['sub'];
            DB::transaction(function () use ($target, $validated, $actorSub, $now) {
                foreach ($target as $r) {
                    $r->update([
                        'kaprodiValidatedBy' => $validated ? $actorSub : null,
                        'kaprodiValidatedAt' => $validated ? $now : null,
                    ]);
                }
            });
            foreach ($target as $row) {
                $this->audit->log([
                    'actorId' => $actor['sub'],
                    'action' => $validated ? 'KAPRODI_VALIDATE' : 'KAPRODI_UNVALIDATE',
                    'objectType' => 'Attendance',
                    'objectId' => $row->id,
                    'oldValue' => ['kaprodiValidatedAt' => $oldValues[$row->id]],
                    'newValue' => [
                        'sesiId' => $sesiId,
                        'tanggal' => Time::isoDate($day),
                        'pertemuanKe' => $pertemuanKe,
                        'kaprodiValidatedAt' => $validated ? self::dt($now) : null,
                    ],
                ]);
            }
        }

        return [
            'ok' => true,
            'sesiId' => $sesiId,
            'date' => Time::isoDate($day),
            'pertemuanKe' => $pertemuanKe,
            'validated' => $validated,
            'updated' => $target->count(),
            'eligible' => $eligible->count(),
        ];
    }

    /**
     * Kaprodi: rekap kehadiran tim pengajar yang dicatat instruktur, dikelompokkan
     * per mata kuliah milik prodi. Hanya catatan sesi instruktur yang dihitung.
     *
     * @see AttendanceService.kaprodiRecap
     */
    public function kaprodiRecap(array $q, array $actor)
    {
        // Kaprodi selalu terikat prodi dari JWT.
        $prodiId = $actor['prodiId'] ?? null;
        if (! $prodiId) {
            throw ApiException::forbidden('Akun kaprodi belum terhubung dengan prodi');
        }
        $prodi = Prodi::query()->where('id', $prodiId)->first(['id', 'nama']);
        if (! $prodi) {
            throw ApiException::notFound('Prodi tidak ditemukan');
        }

        $periodeId = $q['periodeId'] ?? null;
        $courses = MataKuliah::query()
            ->whereNull('deletedAt')
            ->where('prodiId', $prodiId)
            ->when($periodeId, fn ($x, $p) => $x->where('periodeId', $p))
            ->with([
                'schedules' => fn ($x) => $x
                    ->whereNull('deletedAt')
                    ->where('status', 'AKTIF')
                    ->when($periodeId, fn ($y, $p) => $y->where('periodeId', $p))
                    ->select(['kelas'])
                    ->orderBy('kelas', 'asc'),
            ])
            ->orderBy('kode', 'asc')
            ->get(['id', 'kode', 'nama', 'instrukturId', 'asistenNama']);

        $courseIds = $courses->pluck('id')->all();
        $rows = Attendance::query()
            ->whereNull('deletedAt')
            ->where('qrTokenScanned', 'INSTRUKTUR_SESSION')
            ->whereHas('sesi', fn ($x) => $x->whereIn('mataKuliahId', $courseIds))
            ->when($periodeId, fn ($x, $p) => $x->where('periodeId', $p))
            ->with([
                'sesi' => fn ($x) => $x
                    ->select(['id', 'mataKuliahId', 'labId', 'kelas', 'jamMulai', 'jamSelesai'])
                    ->with(['lab' => fn ($y) => $y->select(['id', 'kode'])]),
                'user' => fn ($x) => $x->select(['id', 'nama', 'email', 'role', 'subRoles']),
            ])
            ->orderByDesc('tanggal')
            ->orderByDesc('pertemuanKe')
            ->orderByDesc('scannedAt')
            ->get();

        $userIds = [];
        foreach ($courses as $c) {
            if ($c->instrukturId) {
                $userIds[$c->instrukturId] = true;
            }
        }
        foreach ($rows as $a) {
            if ($a->correctedBy) {
                $userIds[$a->correctedBy] = true;
            }
        }
        $userById = [];
        if ($userIds) {
            $users = User::query()
                ->whereIn('id', array_keys($userIds))
                ->get(['id', 'nama', 'email']);
            foreach ($users as $u) {
                $userById[$u->id] = ['id' => $u->id, 'nama' => $u->nama, 'email' => $u->email];
            }
        }
        $namaOf = function (?string $id) use ($userById) {
            if (! $id) {
                return '-';
            }
            $nama = $userById[$id]['nama'] ?? '';

            return $nama !== '' ? $nama : '-';
        };

        $emptyClass = function (string $courseId, string $kelas): array {
            return [
                'key' => $courseId.'|'.$kelas,
                'kelas' => $kelas,
                'total' => 0,
                'hadir' => 0,
                'tidakHadir' => 0,
                'validated' => 0,
                'kaprodiValidated' => 0,
                'siapInsentif' => 0,
                'lastTanggal' => null,
                'sessions' => [],
            ];
        };

        $byCourse = [];
        foreach ($courses as $c) {
            $classes = [];
            foreach ($c->schedules as $s) {
                $kelas = ($s->kelas ?: '-');
                $classes[$c->id.'|'.$kelas] = $emptyClass($c->id, $kelas);
            }
            // Mata kuliah tanpa jadwal tetap tampil agar rekap prodi lengkap.
            if (count($classes) === 0) {
                $classes[$c->id.'|-'] = $emptyClass($c->id, '-');
            }
            $byCourse[$c->id] = [
                'id' => $c->id,
                'kode' => $c->kode,
                'nama' => $c->nama,
                'instruktur' => $c->instrukturId ? ['id' => $c->instrukturId, 'nama' => $namaOf($c->instrukturId)] : null,
                'asisten' => array_map(fn ($nama) => ['id' => $nama, 'nama' => $nama], $c->asistenNama ?? []),
                'total' => 0,
                'hadir' => 0,
                'tidakHadir' => 0,
                'validated' => 0,
                'kaprodiValidated' => 0,
                'siapInsentif' => 0,
                'lastTanggal' => null,
                'classes' => $classes,
            ];
        }

        foreach ($rows as $a) {
            $courseId = $a->sesi?->mataKuliahId;
            if (! $courseId || ! isset($byCourse[$courseId])) {
                continue;
            }

            $kelas = ($a->sesi->kelas ?: '-');
            $classKey = $courseId.'|'.$kelas;
            if (! isset($byCourse[$courseId]['classes'][$classKey])) {
                $byCourse[$courseId]['classes'][$classKey] = $emptyClass($courseId, $kelas);
            }

            $tanggal = $a->tanggal ? Time::isoDate($a->tanggal) : null;
            $sessionKey = $a->sesiId.'|'.$kelas.'|'.($tanggal ?? '-').'|'.($a->pertemuanKe ?? 0);
            if (! isset($byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey])) {
                $byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey] = [
                    'key' => $sessionKey,
                    'sesiId' => $a->sesiId,
                    'tanggal' => $tanggal,
                    'pertemuanKe' => $a->pertemuanKe,
                    'kelas' => $kelas,
                    'labKode' => $a->sesi?->lab?->kode ?? null,
                    'jamMulai' => $a->sesi?->jamMulai,
                    'jamSelesai' => $a->sesi?->jamSelesai,
                    'materi' => $a->materi,
                    'dicatatOleh' => $namaOf($a->correctedBy),
                    'total' => 0,
                    'hadir' => 0,
                    'tidakHadir' => 0,
                    'validated' => 0,
                    'kaprodiValidated' => 0,
                    'siapInsentif' => 0,
                    'members' => [],
                ];
            }

            $peran = PeranPengajar::peran($a->user);
            $isAsisten = ! $a->userId && $a->asistenNama;
            $kaprodiValidated = (bool) $a->kaprodiValidatedAt;
            $siapInsentif = $a->status === 'HADIR' && (bool) $a->validatedAt && $kaprodiValidated;
            $byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey]['members'][] = [
                'id' => $isAsisten ? $a->asistenNama : $a->userId,
                'attendanceId' => $a->id,
                'nama' => $isAsisten ? $a->asistenNama : ($a->user?->nama ?? null),
                'peran' => $peran === 'INSTRUKTUR' ? 'Instruktur' : 'Asisten dosen',
                'status' => $a->status,
                'validated' => (bool) $a->validatedAt,
                'kaprodiValidated' => $kaprodiValidated,
            ];

            // Course, class, dan session ikut menghitung baris yang sama.
            foreach ([
                [$courseId, null, null],
                [$courseId, $classKey, null],
                [$courseId, $classKey, $sessionKey],
            ] as [$cid, $ck, $sk]) {
                $target = &$byCourse[$cid];
                if ($ck !== null) {
                    $target = &$target['classes'][$ck];
                }
                if ($sk !== null) {
                    $target = &$target['sessions'][$sk];
                }
                $target['total'] += 1;
                if ($a->status === 'HADIR') {
                    $target['hadir'] += 1;
                }
                if ($a->status === 'TIDAK_HADIR') {
                    $target['tidakHadir'] += 1;
                }
                if ($a->validatedAt) {
                    $target['validated'] += 1;
                }
                if ($kaprodiValidated) {
                    $target['kaprodiValidated'] += 1;
                }
                if ($siapInsentif) {
                    $target['siapInsentif'] += 1;
                }
                unset($target);
            }

            // lastTanggal hanya untuk course dan class.
            if ($tanggal) {
                foreach ([[$courseId, null], [$courseId, $classKey]] as [$cid, $ck]) {
                    $bucket = &$byCourse[$cid];
                    if ($ck !== null) {
                        $bucket = &$bucket['classes'][$ck];
                    }
                    if (! $bucket['lastTanggal'] || $tanggal > $bucket['lastTanggal']) {
                        $bucket['lastTanggal'] = $tanggal;
                    }
                    unset($bucket);
                }
            }
        }

        // Instruktur selalu tampil di atas asisten di setiap detail pertemuan.
        foreach ($byCourse as $cid => $course) {
            foreach ($course['classes'] as $ck => $class) {
                foreach ($class['sessions'] as $sk => $session) {
                    $byCourse[$cid]['classes'][$ck]['sessions'][$sk]['members'] =
                        $this->sortPengajar($session['members']);
                }
            }
        }

        $sortSessions = function (array $sessions): array {
            usort($sessions, function ($a, $b) {
                $byDate = strcmp((string) ($b['tanggal'] ?? ''), (string) ($a['tanggal'] ?? ''));

                return $byDate
                    ?: (((int) ($b['pertemuanKe'] ?? 0)) - ((int) ($a['pertemuanKe'] ?? 0)))
                    ?: strcmp((string) $a['kelas'], (string) $b['kelas']);
            });

            return $sessions;
        };

        $courseList = [];
        foreach ($byCourse as $c) {
            $classes = [];
            foreach ($c['classes'] as $k) {
                $sessions = $sortSessions(array_values($k['sessions']));
                $classes[] = [
                    'key' => $k['key'],
                    'kelas' => $k['kelas'],
                    'total' => $k['total'],
                    'hadir' => $k['hadir'],
                    'tidakHadir' => $k['tidakHadir'],
                    'validated' => $k['validated'],
                    'kaprodiValidated' => $k['kaprodiValidated'],
                    'siapInsentif' => $k['siapInsentif'],
                    'lastTanggal' => $k['lastTanggal'],
                    'pertemuanCount' => count($sessions),
                    'hadirRate' => $k['total'] ? (int) round(($k['hadir'] / $k['total']) * 100) : 0,
                    'sessions' => $sessions,
                ];
            }
            usort($classes, fn ($a, $b) => strnatcmp((string) $a['kelas'], (string) $b['kelas']));
            $pertemuanCount = array_sum(array_column($classes, 'pertemuanCount'));
            // Kompatibilitas dengan konsumen lama yang masih membaca sessions per MK.
            $allSessions = [];
            foreach ($classes as $k) {
                foreach ($k['sessions'] as $s) {
                    $allSessions[] = $s;
                }
            }
            $courseList[] = [
                'id' => $c['id'],
                'kode' => $c['kode'],
                'nama' => $c['nama'],
                'instruktur' => $c['instruktur'],
                'asisten' => $c['asisten'],
                'total' => $c['total'],
                'hadir' => $c['hadir'],
                'tidakHadir' => $c['tidakHadir'],
                'validated' => $c['validated'],
                'kaprodiValidated' => $c['kaprodiValidated'],
                'siapInsentif' => $c['siapInsentif'],
                'lastTanggal' => $c['lastTanggal'],
                'classes' => $classes,
                'kelasCount' => count($classes),
                'kelasTercatat' => count(array_filter($classes, fn ($k) => $k['pertemuanCount'] > 0)),
                'pertemuanCount' => $pertemuanCount,
                'hadirRate' => $c['total'] ? (int) round(($c['hadir'] / $c['total']) * 100) : 0,
                'sessions' => $allSessions,
            ];
        }

        $summary = [
            'mataKuliah' => count($courseList),
            'mataKuliahTercatat' => 0,
            'kelas' => 0,
            'kelasTercatat' => 0,
            'pertemuan' => 0,
            'total' => 0,
            'hadir' => 0,
            'tidakHadir' => 0,
            'kaprodiValidated' => 0,
            'siapInsentif' => 0,
        ];
        foreach ($courseList as $c) {
            $summary['mataKuliahTercatat'] += $c['pertemuanCount'] ? 1 : 0;
            $summary['kelas'] += count($c['classes']);
            $summary['kelasTercatat'] += count(array_filter($c['classes'], fn ($k) => $k['pertemuanCount']));
            $summary['pertemuan'] += $c['pertemuanCount'];
            $summary['total'] += $c['total'];
            $summary['hadir'] += $c['hadir'];
            $summary['tidakHadir'] += $c['tidakHadir'];
            $summary['kaprodiValidated'] += $c['kaprodiValidated'];
            $summary['siapInsentif'] += $c['siapInsentif'];
        }
        $summary['hadirRate'] = $summary['total']
            ? round(($summary['hadir'] / $summary['total']) * 1000) / 10
            : 0;

        return [
            'prodi' => ['id' => $prodi->id, 'nama' => $prodi->nama],
            'summary' => $summary,
            'courses' => $courseList,
        ];
    }

    /**
     * Rekap kehadiran untuk Dekan: seluruh prodi, tidak terikat satu prodi.
     * Data instruktur dan asisten dosen dari semua prodi digabung.
     */
    public function dekanRecap(array $q, array $actor)
    {
        $periodeId = $q['periodeId'] ?? null;

        $prodis = Prodi::query()->whereNull('deletedAt')->orderBy('nama', 'asc')->get(['id', 'nama']);

        $prodiList = [];
        $grandTotal = [
            'mataKuliah' => 0,
            'mataKuliahTercatat' => 0,
            'kelas' => 0,
            'kelasTercatat' => 0,
            'pertemuan' => 0,
            'total' => 0,
            'hadir' => 0,
            'tidakHadir' => 0,
            'kaprodiValidated' => 0,
            'siapInsentif' => 0,
        ];

        foreach ($prodis as $prodi) {
            $prodiId = $prodi->id;

            $courses = MataKuliah::query()
                ->whereNull('deletedAt')
                ->where('prodiId', $prodiId)
                ->when($periodeId, fn ($x, $p) => $x->where('periodeId', $p))
                ->with([
                    'schedules' => fn ($x) => $x
                        ->whereNull('deletedAt')
                        ->where('status', 'AKTIF')
                        ->when($periodeId, fn ($y, $p) => $y->where('periodeId', $p))
                        ->select(['kelas'])
                        ->orderBy('kelas', 'asc'),
                ])
                ->orderBy('kode', 'asc')
                ->get(['id', 'kode', 'nama', 'instrukturId', 'asistenNama']);

            $courseIds = $courses->pluck('id')->all();
            $rows = collect();
            if (count($courseIds) > 0) {
                $rows = Attendance::query()
                    ->whereNull('deletedAt')
                    ->where('qrTokenScanned', 'INSTRUKTUR_SESSION')
                    ->whereHas('sesi', fn ($x) => $x->whereIn('mataKuliahId', $courseIds))
                    ->when($periodeId, fn ($x, $p) => $x->where('periodeId', $p))
                    ->with([
                        'sesi' => fn ($x) => $x
                            ->select(['id', 'mataKuliahId', 'kelas', 'jamMulai', 'jamSelesai'])
                            ->with(['lab' => fn ($y) => $y->select(['id', 'kode'])]),
                        'user' => fn ($x) => $x->select(['id', 'nama', 'email', 'role', 'subRoles']),
                    ])
                    ->orderByDesc('tanggal')
                    ->orderByDesc('pertemuanKe')
                    ->orderByDesc('scannedAt')
                    ->get();
            }

            $userIds = [];
            foreach ($courses as $c) {
                if ($c->instrukturId) {
                    $userIds[$c->instrukturId] = true;
                }
            }
            foreach ($rows as $a) {
                if ($a->correctedBy) {
                    $userIds[$a->correctedBy] = true;
                }
            }
            $userById = [];
            if ($userIds) {
                $users = User::query()
                    ->whereIn('id', array_keys($userIds))
                    ->get(['id', 'nama', 'email']);
                foreach ($users as $u) {
                    $userById[$u->id] = ['id' => $u->id, 'nama' => $u->nama, 'email' => $u->email];
                }
            }
            $namaOf = function (?string $id) use ($userById) {
                if (! $id) {
                    return '-';
                }
                $nama = $userById[$id]['nama'] ?? '';

                return $nama !== '' ? $nama : '-';
            };

            $emptyClass = function (string $courseId, string $kelas): array {
                return [
                    'key' => $courseId.'|'.$kelas,
                    'kelas' => $kelas,
                    'total' => 0,
                    'hadir' => 0,
                    'tidakHadir' => 0,
                    'validated' => 0,
                    'kaprodiValidated' => 0,
                    'siapInsentif' => 0,
                    'lastTanggal' => null,
                    'sessions' => [],
                ];
            };

            $byCourse = [];
            foreach ($courses as $c) {
                $classes = [];
                foreach ($c->schedules as $s) {
                    $kelas = ($s->kelas ?: '-');
                    $classes[$c->id.'|'.$kelas] = $emptyClass($c->id, $kelas);
                }
                if (count($classes) === 0) {
                    $classes[$c->id.'|-'] = $emptyClass($c->id, '-');
                }
                $byCourse[$c->id] = [
                    'id' => $c->id,
                    'kode' => $c->kode,
                    'nama' => $c->nama,
                    'instruktur' => $c->instrukturId ? ['id' => $c->instrukturId, 'nama' => $namaOf($c->instrukturId)] : null,
                    'asisten' => array_map(fn ($nama) => ['id' => $nama, 'nama' => $nama], $c->asistenNama ?? []),
                    'total' => 0,
                    'hadir' => 0,
                    'tidakHadir' => 0,
                    'validated' => 0,
                    'kaprodiValidated' => 0,
                    'siapInsentif' => 0,
                    'lastTanggal' => null,
                    'classes' => $classes,
                ];
            }

            foreach ($rows as $a) {
                $courseId = $a->sesi?->mataKuliahId;
                if (! $courseId || ! isset($byCourse[$courseId])) {
                    continue;
                }

                $kelas = ($a->sesi->kelas ?: '-');
                $classKey = $courseId.'|'.$kelas;
                if (! isset($byCourse[$courseId]['classes'][$classKey])) {
                    $byCourse[$courseId]['classes'][$classKey] = $emptyClass($courseId, $kelas);
                }

                $tanggal = $a->tanggal ? Time::isoDate($a->tanggal) : null;
                $sessionKey = $a->sesiId.'|'.$kelas.'|'.($tanggal ?? '-').'|'.($a->pertemuanKe ?? 0);
                if (! isset($byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey])) {
                    $byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey] = [
                        'key' => $sessionKey,
                        'sesiId' => $a->sesiId,
                        'tanggal' => $tanggal,
                        'pertemuanKe' => $a->pertemuanKe,
                        'kelas' => $kelas,
                        'labKode' => $a->sesi?->lab?->kode ?? null,
                        'jamMulai' => $a->sesi?->jamMulai,
                        'jamSelesai' => $a->sesi?->jamSelesai,
                        'materi' => $a->materi,
                        'dicatatOleh' => $namaOf($a->correctedBy),
                        'total' => 0,
                        'hadir' => 0,
                        'tidakHadir' => 0,
                        'validated' => 0,
                        'kaprodiValidated' => 0,
                        'siapInsentif' => 0,
                        'members' => [],
                    ];
                }

                $peran = PeranPengajar::peran($a->user);
                $isAsisten = ! $a->userId && $a->asistenNama;
                $kaprodiValidated = (bool) $a->kaprodiValidatedAt;
                $siapInsentif = $a->status === 'HADIR' && (bool) $a->validatedAt && $kaprodiValidated;
                $byCourse[$courseId]['classes'][$classKey]['sessions'][$sessionKey]['members'][] = [
                    'id' => $isAsisten ? $a->asistenNama : $a->userId,
                    'attendanceId' => $a->id,
                    'nama' => $isAsisten ? $a->asistenNama : ($a->user?->nama ?? null),
                    'peran' => $peran === 'INSTRUKTUR' ? 'Instruktur' : 'Asisten dosen',
                    'status' => $a->status,
                    'validated' => (bool) $a->validatedAt,
                    'kaprodiValidated' => $kaprodiValidated,
                ];

                foreach ([
                    [$courseId, null, null],
                    [$courseId, $classKey, null],
                    [$courseId, $classKey, $sessionKey],
                ] as [$cid, $ck, $sk]) {
                    $target = &$byCourse[$cid];
                    if ($ck !== null) {
                        $target = &$target['classes'][$ck];
                    }
                    if ($sk !== null) {
                        $target = &$target['sessions'][$sk];
                    }
                    $target['total'] += 1;
                    if ($a->status === 'HADIR') {
                        $target['hadir'] += 1;
                    }
                    if ($a->status === 'TIDAK_HADIR') {
                        $target['tidakHadir'] += 1;
                    }
                    if ($a->validatedAt) {
                        $target['validated'] += 1;
                    }
                    if ($kaprodiValidated) {
                        $target['kaprodiValidated'] += 1;
                    }
                    if ($siapInsentif) {
                        $target['siapInsentif'] += 1;
                    }
                    unset($target);
                }

                if ($tanggal) {
                    foreach ([[$courseId, null], [$courseId, $classKey]] as [$cid, $ck]) {
                        $bucket = &$byCourse[$cid];
                        if ($ck !== null) {
                            $bucket = &$bucket['classes'][$ck];
                        }
                        if (! $bucket['lastTanggal'] || $tanggal > $bucket['lastTanggal']) {
                            $bucket['lastTanggal'] = $tanggal;
                        }
                        unset($bucket);
                    }
                }
            }

            // Sort members: instruktur before asisten
            foreach ($byCourse as $cid => $course) {
                foreach ($course['classes'] as $ck => $class) {
                    foreach ($class['sessions'] as $sk => $session) {
                        $byCourse[$cid]['classes'][$ck]['sessions'][$sk]['members'] =
                            $this->sortPengajar($session['members']);
                    }
                }
            }

            $sortSessions = function (array $sessions): array {
                usort($sessions, function ($a, $b) {
                    $byDate = strcmp((string) ($b['tanggal'] ?? ''), (string) ($a['tanggal'] ?? ''));

                    return $byDate
                        ?: (((int) ($b['pertemuanKe'] ?? 0)) - ((int) ($a['pertemuanKe'] ?? 0)))
                        ?: strcmp((string) $a['kelas'], (string) $b['kelas']);
                });

                return $sessions;
            };

            $courseList = [];
            foreach ($byCourse as $c) {
                $classes = [];
                foreach ($c['classes'] as $k) {
                    $sessions = $sortSessions(array_values($k['sessions']));
                    $classes[] = [
                        'key' => $k['key'],
                        'kelas' => $k['kelas'],
                        'total' => $k['total'],
                        'hadir' => $k['hadir'],
                        'tidakHadir' => $k['tidakHadir'],
                        'validated' => $k['validated'],
                        'kaprodiValidated' => $k['kaprodiValidated'],
                        'siapInsentif' => $k['siapInsentif'],
                        'lastTanggal' => $k['lastTanggal'],
                        'pertemuanCount' => count($sessions),
                        'hadirRate' => $k['total'] ? (int) round(($k['hadir'] / $k['total']) * 100) : 0,
                        'sessions' => $sessions,
                    ];
                }
                usort($classes, fn ($a, $b) => strnatcmp((string) $a['kelas'], (string) $b['kelas']));
                $pertemuanCount = array_sum(array_column($classes, 'pertemuanCount'));
                $allSessions = [];
                foreach ($classes as $k) {
                    foreach ($k['sessions'] as $s) {
                        $allSessions[] = $s;
                    }
                }
                $courseList[] = [
                    'id' => $c['id'],
                    'kode' => $c['kode'],
                    'nama' => $c['nama'],
                    'instruktur' => $c['instruktur'],
                    'asisten' => $c['asisten'],
                    'total' => $c['total'],
                    'hadir' => $c['hadir'],
                    'tidakHadir' => $c['tidakHadir'],
                    'validated' => $c['validated'],
                    'kaprodiValidated' => $c['kaprodiValidated'],
                    'siapInsentif' => $c['siapInsentif'],
                    'lastTanggal' => $c['lastTanggal'],
                    'classes' => $classes,
                    'kelasCount' => count($classes),
                    'kelasTercatat' => count(array_filter($classes, fn ($k) => $k['pertemuanCount'] > 0)),
                    'pertemuanCount' => $pertemuanCount,
                    'hadirRate' => $c['total'] ? (int) round(($c['hadir'] / $c['total']) * 100) : 0,
                    'sessions' => $allSessions,
                    'prodiId' => $prodiId,
                    'prodiNama' => $prodi->nama,
                ];
            }

            $summary = [
                'mataKuliah' => count($courseList),
                'mataKuliahTercatat' => 0,
                'kelas' => 0,
                'kelasTercatat' => 0,
                'pertemuan' => 0,
                'total' => 0,
                'hadir' => 0,
                'tidakHadir' => 0,
                'kaprodiValidated' => 0,
                'siapInsentif' => 0,
            ];
            foreach ($courseList as $c) {
                $summary['mataKuliahTercatat'] += $c['pertemuanCount'] ? 1 : 0;
                $summary['kelas'] += count($c['classes']);
                $summary['kelasTercatat'] += count(array_filter($c['classes'], fn ($k) => $k['pertemuanCount']));
                $summary['pertemuan'] += $c['pertemuanCount'];
                $summary['total'] += $c['total'];
                $summary['hadir'] += $c['hadir'];
                $summary['tidakHadir'] += $c['tidakHadir'];
                $summary['kaprodiValidated'] += $c['kaprodiValidated'];
                $summary['siapInsentif'] += $c['siapInsentif'];
            }
            $summary['hadirRate'] = $summary['total']
                ? round(($summary['hadir'] / $summary['total']) * 1000) / 10
                : 0;

            $prodiList[] = [
                'id' => $prodi->id,
                'nama' => $prodi->nama,
                'summary' => $summary,
                'courses' => $courseList,
            ];

            // Grand total
            $grandTotal['mataKuliah'] += $summary['mataKuliah'];
            $grandTotal['mataKuliahTercatat'] += $summary['mataKuliahTercatat'];
            $grandTotal['kelas'] += $summary['kelas'];
            $grandTotal['kelasTercatat'] += $summary['kelasTercatat'];
            $grandTotal['pertemuan'] += $summary['pertemuan'];
            $grandTotal['total'] += $summary['total'];
            $grandTotal['hadir'] += $summary['hadir'];
            $grandTotal['tidakHadir'] += $summary['tidakHadir'];
            $grandTotal['kaprodiValidated'] += $summary['kaprodiValidated'];
            $grandTotal['siapInsentif'] += $summary['siapInsentif'];
        }

        $grandTotal['hadirRate'] = $grandTotal['total']
            ? round(($grandTotal['hadir'] / $grandTotal['total']) * 1000) / 10
            : 0;

        return [
            'prodis' => $prodiList,
            'summary' => $grandTotal,
        ];
    }

    /**
     * @see AttendanceService.manual
     */
    public function manual(string $sesiId, string $userId, string $status, string $reason, string $actorId, ?string $tanggal = null)
    {
        if ($reason === '' || trim($reason) === '') {
            throw ApiException::badRequest('Alasan wajib diisi');
        }
        if (! in_array($status, self::ATTENDANCE_STATUSES, true)) {
            throw ApiException::badRequest('Status absensi tidak valid');
        }
        $sesi = Schedule::query()->where('id', $sesiId)->first();
        if (! $sesi) {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        $day = $tanggal ? $this->parseJakartaDay($tanggal, 'Tanggal absensi tidak valid') : Time::todayJakarta();
        $existing = Attendance::query()
            ->where('sesiId', $sesiId)
            ->where('userId', $userId)
            ->where('tanggal', $day)
            ->whereNull('pertemuanKe')
            ->whereNull('deletedAt')
            ->first();
        if ($existing) {
            $oldStatus = $existing->status;
            $existing->update([
                'status' => $status,
                'correctedBy' => $actorId,
                'correctionReason' => $reason,
                'oldValue' => $oldStatus,
            ]);
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CORRECT_ATTENDANCE',
                'objectType' => 'Attendance',
                'objectId' => $existing->id,
                'oldValue' => ['status' => $oldStatus],
                'newValue' => ['status' => $status],
            ]);

            return $existing;
        }
        $created = Attendance::create([
            'sesiId' => $sesiId,
            'userId' => $userId,
            'labId' => $sesi->labId,
            'periodeId' => $sesi->periodeId,
            'tanggal' => $day,
            'scannedAt' => Carbon::now(),
            'status' => $status,
            'qrTokenScanned' => 'MANUAL',
            'correctedBy' => $actorId,
            'correctionReason' => $reason,
        ]);
        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'MANUAL_ATTENDANCE',
            'objectType' => 'Attendance',
            'objectId' => $created->id,
            'newValue' => $created->toArray(),
        ]);

        return $created;
    }

    /**
     * Pengguna meminta koreksi absensi pada satu sesi. Alasan wajib diisi.
     *
     * @see AttendanceService.requestCorrection
     */
    public function requestCorrection(string $sesiId, string $reason)
    {
        $sesi = Schedule::query()->where('id', $sesiId)->first();
        if (! $sesi) {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        if ($reason === '' || trim($reason) === '') {
            throw ApiException::badRequest('Alasan wajib diisi');
        }
        $coords = User::query()
            ->whereIn('role', ['COORDINATOR', 'ADMIN_SYSTEM'])
            ->where('status', 'ACTIVE')
            ->whereNull('deletedAt')
            ->get();
        foreach ($coords as $c) {
            $this->notif->create(
                $c->id,
                'KOREKSI_ABSENSI',
                "Permintaan koreksi absensi untuk sesi {$sesi->mataKuliah} ({$sesi->kelas}): {$reason}",
            );
        }

        return ['ok' => true];
    }

    /**
     * @see AttendanceService.list
     */
    public function list(array $q, ?array $actor = null)
    {
        $query = Attendance::query()->whereNull('deletedAt');
        if (! empty($q['periodeId'])) {
            $query->where('periodeId', $q['periodeId']);
        }
        $isTeamViewer = ($actor['role'] ?? null) === 'INSTRUKTUR';
        if ($isTeamViewer && ! empty($actor['sub'])) {
            $sub = $actor['sub'];
            $query->where(function ($w) use ($sub) {
                $w->where('userId', $sub)
                    ->orWhereHas('sesi.course', fn ($cq) => $cq->where('instrukturId', $sub));
            });
        } elseif (! empty($q['userId'])) {
            $query->where('userId', $q['userId']);
        }
        if (! empty($q['sesiId'])) {
            $query->where('sesiId', $q['sesiId']);
        }
        if (! empty($q['labId'])) {
            $query->where('labId', $q['labId']);
        }
        if (! empty($q['from']) || ! empty($q['to'])) {
            if (! empty($q['from'])) {
                $query->where('tanggal', '>=', Time::startOfJakartaDay($q['from']));
            }
            if (! empty($q['to'])) {
                $query->where('tanggal', '<=', Time::startOfJakartaDay($q['to']));
            }
        }
        $page = max(1, (int) ($q['page'] ?? 0) ?: 1);
        $limit = min(self::MAX_LIMIT, max(1, (int) ($q['limit'] ?? 0) ?: 200));

        $rows = $query
            ->with([
                'user' => fn ($x) => $x->select(['id', 'nama', 'email', 'role', 'subRoles']),
                'sesi' => fn ($x) => $x->select(['id', 'mataKuliah', 'kelas', 'jamMulai', 'jamSelesai']),
                'lab' => fn ($x) => $x->select(['id', 'kode']),
            ])
            ->orderByDesc('scannedAt')
            ->forPage($page, $limit)
            ->get();

        return $rows->map(function (Attendance $row) {
            $data = $row->toArray();
            $data['user'] = array_merge($data['user'] ?? [], ['peran' => PeranPengajar::peran($row->user)]);

            return $data;
        })->all();
    }

    /**
     * @see AttendanceService.recap
     */
    public function recap(string $sesiId)
    {
        $sesi = Schedule::query()->where('id', $sesiId)->first();
        if (! $sesi) {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        $atts = Attendance::query()
            ->where('sesiId', $sesiId)
            ->with(['user' => fn ($x) => $x->select(['id', 'nama', 'email'])])
            ->get();
        $enrolled = ClassEnrollment::query()
            ->where('scheduleId', $sesiId)
            ->whereNull('deletedAt')
            ->count();
        $counts = ['HADIR' => 0, 'TIDAK_HADIR' => 0];
        foreach ($atts as $a) {
            $counts[$a->status] = ($counts[$a->status] ?? 0) + 1;
        }

        return [
            'sesi' => $sesi,
            'total' => count($atts),
            'enrolled' => $enrolled,
            'counts' => $counts,
            'records' => $atts,
        ];
    }

    /**
     * @see AttendanceService.enrollments
     */
    public function enrollments(string $sesiId)
    {
        $enrolled = ClassEnrollment::query()
            ->where('scheduleId', $sesiId)
            ->whereNull('deletedAt')
            ->with(['user' => fn ($x) => $x->select(['id', 'nama', 'email'])])
            ->orderBy('createdAt', 'asc')
            ->get();
        $users = User::query()
            ->whereNull('deletedAt')
            ->where('status', 'ACTIVE')
            ->orderBy('nama', 'asc')
            ->get(['id', 'nama', 'email', 'subRoles', 'role']);

        return ['enrolled' => $enrolled, 'users' => $users];
    }

    /**
     * @see AttendanceService.addEnrollment
     */
    public function addEnrollment(string $sesiId, string $userId, string $actorId)
    {
        if (! $sesiId || ! $userId) {
            throw ApiException::badRequest('Sesi dan pengguna wajib diisi');
        }
        $sesi = Schedule::query()->where('id', $sesiId)->first();
        $user = User::query()->where('id', $userId)->first();
        if (! $sesi || $sesi->deletedAt) {
            throw ApiException::notFound('Sesi tidak ditemukan');
        }
        if (! $user || $user->deletedAt) {
            throw ApiException::notFound('Pengguna tidak ditemukan');
        }
        $enrollment = ClassEnrollment::query()
            ->where('scheduleId', $sesiId)
            ->where('userId', $userId)
            ->first();
        if ($enrollment) {
            $enrollment->deletedAt = null;
            $enrollment->save();
        } else {
            $enrollment = ClassEnrollment::create([
                'scheduleId' => $sesiId,
                'userId' => $userId,
            ]);
        }
        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'ENROLL_STUDENT',
            'objectType' => 'ClassEnrollment',
            'objectId' => $enrollment->id,
            'newValue' => ['sesiId' => $sesiId, 'userId' => $userId],
        ]);

        return $enrollment;
    }

    /**
     * @see AttendanceService.removeEnrollment
     */
    public function removeEnrollment(string $id, string $actorId)
    {
        $existing = ClassEnrollment::query()->where('id', $id)->first();
        if (! $existing) {
            throw ApiException::notFound('Peserta tidak ditemukan');
        }
        $oldValue = $existing->toArray();
        $existing->update(['deletedAt' => Carbon::now()]);
        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UNENROLL_STUDENT',
            'objectType' => 'ClassEnrollment',
            'objectId' => $id,
            'oldValue' => $oldValue,
        ]);

        return ['ok' => true];
    }
}
