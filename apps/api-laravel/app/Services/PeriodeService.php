<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Attendance;
use App\Models\Booking;
use App\Models\IncentiveRate;
use App\Models\Issue;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\RecruitmentPeriod;
use App\Models\Schedule;
use Illuminate\Support\Facades\DB;

/**
 * Port dari apps/api/src/periode/periode.service.ts.
 */
class PeriodeService
{
    public function __construct(
        private AuditService $audit,
        private UsersPeriodeSyncService $usersSync,
    ) {
    }

    /** Semua periode yang belum dihapus, diurutkan status lalu nama. */
    public function findAll(): array
    {
        $rows = Periode::query()
            ->whereNull('deletedAt')
            ->withCount(['schedules', 'mataKuliah', 'attendance'])
            ->orderByDesc('status')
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
        if (!$periode) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        return $periode->toArray();
    }

    public function create(array $data, ?array $actor = null): array
    {
        $exists = Periode::query()->where('kode', $data['kode'] ?? null)->first();
        if ($exists) {
            throw ApiException::badRequest('Kode periode sudah ada');
        }

        $mulai = $this->parseTanggal($data['tanggalMulai'] ?? null, 'Tanggal periode tidak valid');
        $selesai = $this->parseTanggal($data['tanggalSelesai'] ?? null, 'Tanggal periode tidak valid');
        if ($selesai <= $mulai) {
            throw ApiException::badRequest('Tanggal selesai harus setelah tanggal mulai');
        }

        // Nonaktifkan current lama dan buat periode baru dalam satu transaksi agar
        // tidak pernah ada dua periode aktif akibat dua permintaan bersamaan.
        $isCurrent = (bool) ($data['isCurrent'] ?? false);
        $periode = DB::transaction(function () use ($data, $mulai, $selesai, $isCurrent) {
            if ($isCurrent) {
                Periode::query()
                    ->where('isCurrent', true)
                    ->whereNull('deletedAt')
                    ->update(['isCurrent' => false]);
            }
            return Periode::create([
                'nama' => $data['nama'] ?? null,
                'kode' => $data['kode'] ?? null,
                'tanggalMulai' => $mulai,
                'tanggalSelesai' => $selesai,
                'status' => ($data['status'] ?? null) ?: 'AKTIF',
                'isCurrent' => $isCurrent,
            ]);
        });

        $result = array_intersect_key(
            $periode->toArray(),
            array_flip(['id', 'nama', 'kode', 'tanggalMulai', 'tanggalSelesai', 'status', 'isCurrent']),
        );
        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'CREATE_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $periode->id,
                'newValue' => $result,
            ]);
        }
        return $result;
    }

    public function update(string $id, array $data, ?array $actor = null): array
    {
        $before = Periode::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        $oldData = $before->toArray();

        $updateData = [];
        if (array_key_exists('nama', $data)) {
            $updateData['nama'] = $data['nama'];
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
            $updateData['status'] = $data['status'];
        }
        if (array_key_exists('isCurrent', $data) && $data['isCurrent'] === true) {
            $updateData['isCurrent'] = true;
        }

        $periode = DB::transaction(function () use ($id, $updateData) {
            if (!empty($updateData['isCurrent'])) {
                Periode::query()
                    ->where('isCurrent', true)
                    ->whereNull('deletedAt')
                    ->where('id', '!=', $id)
                    ->update(['isCurrent' => false]);
            }
            $p = Periode::query()->find($id);
            $p->fill($updateData)->save();
            return $p;
        });

        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'UPDATE_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $id,
                'oldValue' => $oldData,
                'newValue' => $periode->toArray(),
            ]);
        }
        // Perubahan status/tanggal dapat membuat periode berakhir atau berjalan
        // kembali: sesuaikan akun per-periode miliknya.
        if (
            array_key_exists('status', $data) ||
            array_key_exists('tanggalSelesai', $data) ||
            ($data['isCurrent'] ?? null) === true
        ) {
            $this->usersSync->sinkronPeriode($id, 'update-periode');
        }
        return $periode->toArray();
    }

    public function remove(string $id, ?array $actor = null): array
    {
        $before = Periode::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        if ($before->deletedAt) {
            throw ApiException::badRequest('Periode sudah dihapus');
        }
        // Periode aktif tidak boleh dihapus agar data baru tidak menempel ke
        // periode yang sudah tidak terlihat oleh pengguna.
        if ($before->isCurrent) {
            throw ApiException::badRequest('Periode aktif tidak dapat dihapus. Aktifkan periode lain terlebih dahulu.');
        }

        // Semua relasi yang menyimpan data akademik/operasional harus kosong.
        // Lab, inventaris, dan akun pengguna bersifat global (tidak di-scope
        // periode), sehingga tidak dihitung sebagai penghalang.
        $schedules = Schedule::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        $courses = MataKuliah::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        $attendance = Attendance::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        $bookings = Booking::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        $issues = Issue::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        $recruitmentPeriods = RecruitmentPeriod::query()->where('periodeId', $id)->count();
        $incentiveRates = IncentiveRate::query()->where('periodeId', $id)->whereNull('deletedAt')->count();
        if (
            $schedules > 0 ||
            $courses > 0 ||
            $attendance > 0 ||
            $bookings > 0 ||
            $issues > 0 ||
            $recruitmentPeriods > 0 ||
            $incentiveRates > 0
        ) {
            throw ApiException::badRequest('Periode masih memiliki data terkait, tidak dapat dihapus');
        }

        $oldData = $before->toArray();
        $before->fill(['deletedAt' => now(), 'status' => 'NONAKTIF', 'isCurrent' => false])->save();
        if (!empty($actor['id'])) {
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

    public function setCurrent(string $id, ?array $actor = null): array
    {
        $periode = Periode::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->first();
        if (!$periode) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        $updated = DB::transaction(function () use ($id) {
            Periode::query()
                ->where('isCurrent', true)
                ->whereNull('deletedAt')
                ->update(['isCurrent' => false]);
            $p = Periode::query()->find($id);
            $p->fill(['isCurrent' => true, 'status' => 'AKTIF'])->save();
            return $p;
        });

        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'SET_CURRENT_PERIODE',
                'objectType' => 'Periode',
                'objectId' => $id,
                'newValue' => ['isCurrent' => true],
            ]);
        }
        // Periode yang dijadikan aktif berjalan kembali: aktifkan akun
        // per-periodenya yang sempat nonaktif otomatis.
        $this->usersSync->sinkronPeriode($id, 'set-current-periode');
        return $updated->toArray();
    }

    /**
     * Parse tanggal input; bila kosong/tidak valid lempar ApiException dengan
     * pesan yang sama dengan validasi `new Date(...)` + isNaN di NestJS.
     */
    private function parseTanggal(mixed $value, string $message): \DateTime
    {
        if ($value === null || $value === '' || $value === false) {
            throw ApiException::badRequest($message);
        }
        try {
            return new \DateTime((string) $value);
        } catch (\Exception $e) {
            throw ApiException::badRequest($message);
        }
    }
}