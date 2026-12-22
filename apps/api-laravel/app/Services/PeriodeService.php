<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Attendance;
use App\Models\Booking;
use App\Models\IncentiveRate;
use App\Models\InventoryItem;
use App\Models\Issue;
use App\Models\JadwalTambahan;
use App\Models\Lab;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\RecruitmentPeriod;
use App\Models\Schedule;
use App\Support\UserScope;
use Illuminate\Support\Facades\DB;

/**
 * Port dari apps/api/src/periode/periode.service.ts.
 *
 * Telah dihapus penanda periode aktif manual (isCurrent). Periode yang dipakai
 * sebagai acuan data baru adalah periode berjalan: status AKTIF dan rentang
 * tanggal mencakup kalender Jakarta hari ini.
 */
class PeriodeService
{
    public function __construct(
        private AuditService $audit,
        private UsersPeriodeSyncService $usersSync,
    ) {}

    /** Semua periode yang belum dihapus, diurutkan tanggal mulai terbaru lalu nama. */
    public function findAll(): array
    {
        $rows = Periode::query()
            ->whereNull('deletedAt')
            ->withCount(['schedules', 'mataKuliah', 'attendance'])
            ->orderByDesc('tanggalMulai')
            ->orderBy('nama')
            ->get();

        return $rows->map(function (Periode $p) {
            $data = $p->toArray();
            $data['_count'] = [
                'schedules' => (int) $p->schedules_count,
                'mataKuliah' => (int) $p->mata_kuliah_count,
                'attendance' => (int) $p->attendance_count,
            ];
            unset($data['schedules_count'], $data['mata_kuliah_count'], $data['attendance_count']);
            $data['berjalan'] = UserScope::periodeBerjalan($p);

            return $data;
        })->all();
    }

    public function findOne(string $id): array
    {
        $periode = Periode::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->with([
                'schedules:id,mataKuliah,kelas,status',
                'mataKuliah:id,kode,nama,status',
            ])
            ->first();
        if (! $periode) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }

        $data = $periode->toArray();
        $data['berjalan'] = UserScope::periodeBerjalan($periode);

        return $data;
    }

    public function create(array $data, ?array $actor = null): array
    {
        $nama = $this->requireString($data['nama'] ?? null, 'Nama periode wajib diisi');
        $kode = $this->requireString($data['kode'] ?? null, 'Kode periode wajib diisi');
        $status = $this->parseStatus($data['status'] ?? null, 'AKTIF');

        $mulai = $this->parseTanggal($data['tanggalMulai'] ?? null, 'Tanggal mulai tidak valid');
        $selesai = $this->parseTanggal($data['tanggalSelesai'] ?? null, 'Tanggal selesai tidak valid');
        if ($selesai <= $mulai) {
            throw ApiException::badRequest('Tanggal selesai harus setelah tanggal mulai');
        }

        // Kolom kode unik di database mencakup periode yang sudah dihapus.
        $exists = Periode::query()->where('kode', $kode)->exists();
        if ($exists) {
            throw ApiException::badRequest('Kode periode sudah ada');
        }

        $periode = Periode::query()->create([
            'nama' => $nama,
            'kode' => $kode,
            'tanggalMulai' => $mulai,
            'tanggalSelesai' => $selesai,
            'status' => $status,
        ]);

        $result = $this->serializeWithBerjalan($periode);
        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'CREATE_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $periode->id,
                'newValue' => $result,
            ]);
        }

        $this->usersSync->sinkronPeriode($periode->id, 'buat-periode');

        return $result;
    }

    public function update(string $id, array $data, ?array $actor = null): array
    {
        $before = Periode::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->first();
        if (! $before) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        $oldData = $before->toArray();

        $updateData = [];
        if (array_key_exists('nama', $data)) {
            $updateData['nama'] = $this->requireString($data['nama'], 'Nama periode wajib diisi');
        }
        if (array_key_exists('kode', $data)) {
            $kode = $this->requireString($data['kode'], 'Kode periode wajib diisi');
            if ($kode !== $before->kode) {
                throw ApiException::badRequest('Kode periode tidak dapat diubah');
            }
        }
        if (array_key_exists('tanggalMulai', $data)) {
            $updateData['tanggalMulai'] = $this->parseTanggal($data['tanggalMulai'], 'Tanggal mulai tidak valid');
        }
        if (array_key_exists('tanggalSelesai', $data)) {
            $updateData['tanggalSelesai'] = $this->parseTanggal($data['tanggalSelesai'], 'Tanggal selesai tidak valid');
        }
        // Validasi dilakukan pada nilai gabungan (baru + lama) agar perubahan salah
        // satu sisi tidak menghasilkan rentang tanggal terbalik.
        $mulai = $updateData['tanggalMulai'] ?? $before->tanggalMulai;
        $selesai = $updateData['tanggalSelesai'] ?? $before->tanggalSelesai;
        if ($selesai <= $mulai) {
            throw ApiException::badRequest('Tanggal selesai harus setelah tanggal mulai');
        }
        if (array_key_exists('status', $data)) {
            $updateData['status'] = $this->parseStatus($data['status']);
        }

        $periode = DB::transaction(function () use ($id, $updateData) {
            $p = Periode::query()
                ->where('id', $id)
                ->whereNull('deletedAt')
                ->lockForUpdate()
                ->first();
            if (! $p) {
                throw ApiException::notFound('Periode tidak ditemukan');
            }
            $p->fill($updateData)->save();

            return $p->refresh();
        });

        $newData = $this->serializeWithBerjalan($periode);
        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'UPDATE_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $id,
                'oldValue' => $oldData,
                'newValue' => $newData,
            ]);
        }
        // Perubahan status/tanggal dapat membuat periode berakhir atau berjalan
        // kembali: sesuaikan akun per-periode miliknya.
        if (
            array_key_exists('status', $data) ||
            array_key_exists('tanggalMulai', $data) ||
            array_key_exists('tanggalSelesai', $data)
        ) {
            $this->usersSync->sinkronPeriode($id, 'update-periode');
        }

        return $newData;
    }

    public function remove(string $id, ?array $actor = null): array
    {
        $oldData = DB::transaction(function () use ($id) {
            $before = Periode::query()
                ->where('id', $id)
                ->lockForUpdate()
                ->first();
            if (! $before) {
                throw ApiException::notFound('Periode tidak ditemukan');
            }
            if ($before->deletedAt) {
                throw ApiException::badRequest('Periode sudah dihapus');
            }

            // Semua relasi yang menyimpan data akademik/operasional harus kosong.
            // Akun pengguna per-periode tidak menghalangi penghapusan karena
            // akan dinonaktifkan otomatis oleh sinkronisasi setelahnya.
            $checks = [
                Schedule::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                MataKuliah::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                Attendance::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                Booking::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                Issue::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                RecruitmentPeriod::query()->where('periodeId', $id)->exists(),
                IncentiveRate::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                JadwalTambahan::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                Lab::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
                InventoryItem::query()->where('periodeId', $id)->whereNull('deletedAt')->exists(),
            ];
            if (in_array(true, $checks, true)) {
                throw ApiException::badRequest('Periode masih memiliki data terkait, tidak dapat dihapus');
            }

            $oldData = $before->toArray();
            $before->fill(['deletedAt' => now(), 'status' => 'NONAKTIF'])->save();

            return $oldData;
        });

        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'DELETE_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $id,
                'oldValue' => $oldData,
            ]);
        }
        // Periode yang dihapus otomatis membuat akun per-periodenya nonaktif.
        $this->usersSync->sinkronPeriode($id, 'hapus-periode');

        return ['ok' => true];
    }

    /** @return array<string, mixed> */
    private function serializeWithBerjalan(Periode $periode): array
    {
        $data = $periode->toArray();
        $data['berjalan'] = UserScope::periodeBerjalan($periode);

        return $data;
    }

    private function requireString(mixed $value, string $message): string
    {
        if (! is_string($value) || trim($value) === '') {
            throw ApiException::badRequest($message);
        }

        return trim($value);
    }

    private function parseStatus(mixed $value, ?string $default = null): string
    {
        if ($value === null || $value === '') {
            if ($default !== null) {
                return $default;
            }
            throw ApiException::badRequest('Status periode tidak valid');
        }
        if (! is_string($value) || ! in_array($value, ['AKTIF', 'NONAKTIF'], true)) {
            throw ApiException::badRequest('Status periode tidak valid');
        }

        return $value;
    }

    /**
     * Parse tanggal input (`YYYY-MM-DD` atau ISO-8601 berawalan tanggal yang
     * sama) menjadi tengah malam UTC untuk tanggal kalender tersebut.
     */
    private function parseTanggal(mixed $value, string $message): \DateTime
    {
        if (! is_string($value)) {
            throw ApiException::badRequest($message);
        }
        $value = trim($value);
        if (! preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$)/', $value, $m)) {
            throw ApiException::badRequest($message);
        }
        if (! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            throw ApiException::badRequest($message);
        }

        return new \DateTime(
            sprintf('%04d-%02d-%02d 00:00:00', (int) $m[1], (int) $m[2], (int) $m[3]),
            new \DateTimeZone('UTC'),
        );
    }
}
