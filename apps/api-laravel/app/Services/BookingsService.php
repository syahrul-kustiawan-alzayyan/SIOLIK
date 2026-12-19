<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Booking;
use App\Models\Lab;
use App\Models\Periode;
use App\Models\Schedule;
use App\Models\User;
use App\Support\ScheduleConflict;
use App\Support\Time;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Port dari apps/api/src/bookings/bookings.service.ts.
 *
 * Peminjaman lab: cek ketersediaan, pengajuan (terautentikasi & publik),
 * persetujuan/reject/batal/selesai beserta audit log dan notifikasi.
 */
class BookingsService
{
    private const MAX_LIMIT = 500;

    private const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

    public function __construct(
        private AuditService $audit,
        private NotificationsService $notif,
    ) {
    }

    /**
     * Cek ketersediaan lab untuk slot tanggal/jam tertentu.
     *
     * @return array{ok:bool, reason?:string}
     */
    public function checkAvailability(?string $labId, mixed $tanggal, ?string $jamMulai, ?string $jamSelesai, ?string $excludeId = null): array
    {
        if (!$labId) {
            return ['ok' => false, 'reason' => 'Lab wajib dipilih'];
        }
        if (Time::parseTimeToMinutes($jamMulai ?? '') >= Time::parseTimeToMinutes($jamSelesai ?? '')) {
            return ['ok' => false, 'reason' => 'Jam mulai harus sebelum jam selesai'];
        }

        try {
            $day = Time::startOfJakartaDay($tanggal);
        } catch (\Throwable) {
            return ['ok' => false, 'reason' => 'Tanggal tidak valid'];
        }

        $lab = Lab::find($labId);
        if (!$lab || $lab->deletedAt || $lab->status !== 'AKTIF') {
            return ['ok' => false, 'reason' => 'Lab tidak tersedia'];
        }

        // peminjaman disetujui pada hari yang sama
        $range = Time::jakartaDayRange($day);
        $bookings = Booking::query()
            ->where('labId', $labId)
            ->where('tanggal', '>=', $range['gte'])
            ->where('tanggal', '<', $range['lt'])
            ->where('status', 'DISETUJUI')
            ->whereNull('deletedAt')
            ->when($excludeId, fn (Builder $q) => $q->where('id', '!=', $excludeId))
            ->get();
        foreach ($bookings as $b) {
            if (ScheduleConflict::timeOverlap($b->jamMulai, $b->jamSelesai, $jamMulai ?? '', $jamSelesai ?? '')) {
                return ['ok' => false, 'reason' => 'Slot sudah dibooking (peminjaman disetujui)'];
            }
        }

        // jadwal praktikum pada hari yang sama dalam rentang semester
        $hari = Time::dayOfWeekJakarta($day);
        $schedules = Schedule::query()
            ->where('labId', $labId)
            ->where('hari', $hari)
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF')
            ->get();
        foreach ($schedules as $s) {
            $mulai = Time::startOfJakartaDay($s->tanggalMulai);
            $selesai = Time::startOfJakartaDay($s->tanggalSelesai);
            if ($day >= $mulai && $day <= $selesai) {
                if (ScheduleConflict::timeOverlap($s->jamMulai, $s->jamSelesai, $jamMulai ?? '', $jamSelesai ?? '')) {
                    return ['ok' => false, 'reason' => 'Slot bentrok dengan jadwal praktikum'];
                }
            }
        }

        return ['ok' => true];
    }

    public function findAll(array $q, ?array $actor = null)
    {
        $query = Booking::query()->whereNull('deletedAt');

        $role = $actor['role'] ?? null;
        $sub = $actor['sub'] ?? null;
        if ($role === 'INSTRUKTUR' && $sub) {
            $query->where('peminjamId', $sub);
        } elseif (!empty($q['peminjamId'])) {
            $query->where('peminjamId', $q['peminjamId']);
        }
        if (!empty($q['labId'])) {
            $query->where('labId', $q['labId']);
        }
        if (!empty($q['status'])) {
            $query->where('status', $q['status']);
        }
        if (!empty($q['periodeId'])) {
            $query->where('periodeId', $q['periodeId']);
        }
        if (!empty($q['from']) || !empty($q['to'])) {
            if (!empty($q['from'])) {
                $query->where('tanggal', '>=', Time::startOfJakartaDay($q['from']));
            }
            if (!empty($q['to'])) {
                $query->where('tanggal', '<=', Time::addDays(Time::startOfJakartaDay($q['to']), 1));
            }
        }

        $page = max(1, (int) ($q['page'] ?? 0) ?: 1);
        $limit = min(self::MAX_LIMIT, max(1, (int) ($q['limit'] ?? 0) ?: 200));

        return $query
            ->with([
                'peminjam:id,nama,email',
                'lab:id,kode,nama',
                'pemroses:id,nama',
            ])
            ->orderByDesc('createdAt')
            ->forPage($page, $limit)
            ->get();
    }

    public function findOne(string $id, ?array $actor = null)
    {
        $booking = Booking::query()
            ->with([
                'peminjam:id,nama,email',
                'lab:id,kode,nama',
                'pemroses:id,nama',
            ])
            ->find($id);
        if (!$booking || $booking->deletedAt) {
            throw ApiException::notFound('Peminjaman tidak ditemukan');
        }
        $role = $actor['role'] ?? null;
        $sub = $actor['sub'] ?? null;
        if ($role === 'INSTRUKTUR' && $sub && $booking->peminjamId !== $sub) {
            throw ApiException::forbidden('Tidak berhak melihat peminjaman ini');
        }

        return $booking;
    }

    public function create(array $data, string $actorId, string $actorRole)
    {
        $tanggal = Time::startOfJakartaDay($data['tanggal'] ?? null);
        if (empty($data['labId']) || empty($data['keperluan'])) {
            throw ApiException::badRequest('Lab dan keperluan wajib diisi');
        }
        $av = $this->checkAvailability($data['labId'], $tanggal, $data['jamMulai'] ?? null, $data['jamSelesai'] ?? null);
        if (!$av['ok']) {
            throw ApiException::badRequest($av['reason']);
        }

        $isManager = $actorRole === 'ADMIN_SYSTEM' || $actorRole === 'COORDINATOR';
        $peminjamId = $isManager && !empty($data['peminjamId']) ? $data['peminjamId'] : $actorId;
        $status = $isManager && !empty($data['status']) ? $data['status'] : 'DIAJUKAN';
        if (!in_array($status, ['DIAJUKAN', 'DISETUJUI'], true)) {
            throw ApiException::badRequest('Status awal tidak valid');
        }

        $booking = Booking::create([
            'peminjamId' => $peminjamId,
            'periodeId' => !empty($data['periodeId']) ? $data['periodeId'] : $this->currentPeriodeId(),
            'labId' => $data['labId'],
            'tanggal' => $tanggal,
            'jamMulai' => $data['jamMulai'],
            'jamSelesai' => $data['jamSelesai'],
            'keperluan' => $data['keperluan'],
            'jumlahPeserta' => !empty($data['jumlahPeserta']) ? (int) $data['jumlahPeserta'] : null,
            'kebutuhanKhusus' => !empty($data['kebutuhanKhusus']) ? $data['kebutuhanKhusus'] : null,
            'lampiranUrl' => !empty($data['lampiranUrl']) ? $data['lampiranUrl'] : null,
            'status' => $status,
            'pemrosesId' => $status === 'DISETUJUI' ? $actorId : null,
        ]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'CREATE_BOOKING',
            'objectType' => 'Booking',
            'objectId' => $booking->id,
            'newValue' => $booking->toArray(),
        ]);

        if ($status === 'DIAJUKAN') {
            foreach ($this->coordinatorIds() as $coordinatorId) {
                $this->notif->create($coordinatorId, 'PEMINJAMAN_BARU', 'Pengajuan peminjaman baru: ' . $data['keperluan']);
            }
        }
        if ($status === 'DISETUJUI') {
            $this->notif->create($peminjamId, 'PEMINJAMAN_DISETUJUI', 'Peminjaman lab Anda disetujui');
        }

        return $booking;
    }

    private function genKodePengajuan(): string
    {
        $p = Time::jakartaParts();
        $stamp = sprintf('%02d%02d%02d', $p['year'] % 100, $p['month'], $p['day']);
        for ($i = 0; $i < 6; $i++) {
            $suffix = '';
            for ($j = 0; $j < 6; $j++) {
                $suffix .= self::BASE36[random_int(0, 35)];
            }
            $kode = 'PJM-' . $stamp . '-' . strtoupper($suffix);
            $exists = Booking::query()->where('kodePengajuan', $kode)->exists();
            if (!$exists) {
                return $kode;
            }
        }

        throw ApiException::badRequest('Gagal membuat kode pengajuan, coba lagi');
    }

    /** ID periode akademik aktif, dipakai sebagai default peminjaman baru. */
    private function currentPeriodeId(): ?string
    {
        return Periode::query()
            ->where('isCurrent', true)
            ->whereNull('deletedAt')
            ->value('id');
    }

    /** ID akun koordinator/admin aktif (penerima notifikasi pengajuan baru). */
    private function coordinatorIds(): array
    {
        return User::query()
            ->whereIn('role', ['COORDINATOR', 'ADMIN_SYSTEM'])
            ->where('status', 'ACTIVE')
            ->whereNull('deletedAt')
            ->pluck('id')
            ->all();
    }

    /** Trim nilai opsional; string kosong/null menjadi null (setara `x?.trim() || null`). */
    private function nullableTrim(mixed $value): ?string
    {
        $trimmed = trim((string) ($value ?? ''));

        return $trimmed !== '' ? $trimmed : null;
    }

    /** Pengajuan dari halaman publik: tanpa akun, dilacak lewat kode + email. */
    public function createPublic(array $data)
    {
        $tanggal = Time::startOfJakartaDay($data['tanggal'] ?? null);
        if ($tanggal < Time::todayJakarta()) {
            throw ApiException::badRequest('Tanggal pemakaian sudah lewat');
        }
        $av = $this->checkAvailability($data['labId'] ?? null, $tanggal, $data['jamMulai'] ?? null, $data['jamSelesai'] ?? null);
        if (!$av['ok']) {
            throw ApiException::badRequest($av['reason']);
        }

        $kodePengajuan = $this->genKodePengajuan();
        $booking = Booking::create([
            'peminjamId' => null,
            'kodePengajuan' => $kodePengajuan,
            'namaPeminjam' => trim((string) ($data['namaPeminjam'] ?? '')),
            'emailPeminjam' => strtolower(trim((string) ($data['emailPeminjam'] ?? ''))),
            'noWhatsapp' => $this->nullableTrim($data['noWhatsapp'] ?? null),
            'nim' => $this->nullableTrim($data['nim'] ?? null),
            'periodeId' => $this->currentPeriodeId(),
            'labId' => $data['labId'],
            'tanggal' => $tanggal,
            'jamMulai' => $data['jamMulai'],
            'jamSelesai' => $data['jamSelesai'],
            'keperluan' => trim((string) ($data['keperluan'] ?? '')),
            'jumlahPeserta' => !empty($data['jumlahPeserta']) ? (int) $data['jumlahPeserta'] : null,
            'kebutuhanKhusus' => $this->nullableTrim($data['kebutuhanKhusus'] ?? null),
            'status' => 'DIAJUKAN',
        ]);

        foreach ($this->coordinatorIds() as $coordinatorId) {
            $this->notif->create($coordinatorId, 'PEMINJAMAN_BARU', 'Pengajuan peminjaman publik: ' . $booking->keperluan);
        }

        return [
            'kodePengajuan' => $booking->kodePengajuan,
            'status' => $booking->status,
            'tanggal' => $booking->tanggal,
            'jamMulai' => $booking->jamMulai,
            'jamSelesai' => $booking->jamSelesai,
            'keperluan' => $booking->keperluan,
            'namaPeminjam' => $booking->namaPeminjam,
            'emailPeminjam' => $booking->emailPeminjam,
            'createdAt' => $booking->createdAt,
        ];
    }

    /** Cek status pengajuan publik memakai email (kode opsional). */
    public function findPublicStatus(?string $kode = null, ?string $email = null)
    {
        $query = Booking::query()->whereNull('deletedAt');

        if ($kode) {
            $query->where('kodePengajuan', strtoupper(trim($kode)));
        }
        if ($email) {
            $query->where('emailPeminjam', strtolower(trim($email)));
        }

        $hasKey = (bool) $kode || (bool) $email;
        if (!$hasKey) {
            throw ApiException::badRequest('Masukkan email untuk mencari status pengajuan.');
        }

        $bookings = $query
            ->with(['lab:id,kode,nama,lokasi'])
            ->orderByDesc('createdAt')
            ->get();

        if ($bookings->isEmpty()) {
            throw ApiException::notFound('Pengajuan tidak ditemukan. Periksa kembali email Anda.');
        }

        return $bookings->map(fn (Booking $b) => [
            'kodePengajuan' => $b->kodePengajuan,
            'status' => $b->status,
            'lab' => $b->lab,
            'tanggal' => $b->tanggal,
            'jamMulai' => $b->jamMulai,
            'jamSelesai' => $b->jamSelesai,
            'keperluan' => $b->keperluan,
            'jumlahPeserta' => $b->jumlahPeserta,
            'kebutuhanKhusus' => $b->kebutuhanKhusus,
            'alasanKeputusan' => $b->alasanKeputusan,
            'namaPeminjam' => $b->namaPeminjam,
            'createdAt' => $b->createdAt,
            'updatedAt' => $b->updatedAt,
        ])->all();
    }

    public function approve(string $id, string $actorId)
    {
        // Transaksi + update bersyarat mencegah double-approve saat dua koordinator menekan bersamaan.
        $result = DB::transaction(function () use ($id, $actorId) {
            $b = Booking::find($id);
            if (!$b || $b->deletedAt) {
                throw ApiException::notFound('Peminjaman tidak ditemukan');
            }
            if ($b->status !== 'DIAJUKAN') {
                throw ApiException::badRequest('Hanya pengajuan berstatus Diajukan yang dapat disetujui');
            }
            $av = $this->checkAvailability($b->labId, $b->tanggal, $b->jamMulai, $b->jamSelesai, $id);
            if (!$av['ok']) {
                throw ApiException::conflict($av['reason']);
            }
            $claimed = Booking::query()
                ->where('id', $id)
                ->where('status', 'DIAJUKAN')
                ->update(['status' => 'DISETUJUI', 'pemrosesId' => $actorId]);
            if ($claimed === 0) {
                throw ApiException::conflict('Pengajuan sudah diproses oleh pengguna lain');
            }

            return Booking::find($id);
        });

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'APPROVE_BOOKING',
            'objectType' => 'Booking',
            'objectId' => $id,
            'newValue' => $result?->toArray(),
        ]);
        if ($result?->peminjamId) {
            $this->notif->create($result->peminjamId, 'PEMINJAMAN_DISETUJUI', 'Peminjaman lab Anda disetujui');
        }

        return $result;
    }

    public function reject(string $id, ?string $alasan, string $actorId)
    {
        if (!$alasan || trim($alasan) === '') {
            throw ApiException::badRequest('Alasan penolakan wajib diisi');
        }
        $b = Booking::find($id);
        if (!$b || $b->deletedAt) {
            throw ApiException::notFound('Peminjaman tidak ditemukan');
        }
        if ($b->status !== 'DIAJUKAN') {
            throw ApiException::badRequest('Hanya pengajuan berstatus Diajukan yang dapat ditolak');
        }

        $old = $b->toArray();
        $b->status = 'DITOLAK';
        $b->pemrosesId = $actorId;
        $b->alasanKeputusan = $alasan;
        $b->save();

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'REJECT_BOOKING',
            'objectType' => 'Booking',
            'objectId' => $id,
            'oldValue' => $old,
            'newValue' => $b->toArray(),
        ]);
        if ($b->peminjamId) {
            $this->notif->create($b->peminjamId, 'PEMINJAMAN_DITOLAK', 'Peminjaman lab ditolak: ' . $alasan);
        }

        return $b;
    }

    public function cancel(string $id, string $actorId, string $actorRole)
    {
        $b = Booking::find($id);
        if (!$b || $b->deletedAt) {
            throw ApiException::notFound('Peminjaman tidak ditemukan');
        }
        if ($b->peminjamId !== $actorId && $actorRole !== 'ADMIN_SYSTEM' && $actorRole !== 'COORDINATOR') {
            throw ApiException::forbidden('Tidak berhak');
        }
        if (!in_array($b->status, ['DIAJUKAN', 'DISETUJUI'], true)) {
            throw ApiException::badRequest('Peminjaman tidak dapat dibatalkan');
        }
        if (Time::startOfJakartaDay($b->tanggal) < Time::todayJakarta()) {
            throw ApiException::badRequest('Peminjaman sudah lewat, tidak dapat dibatalkan');
        }

        $old = $b->toArray();
        $b->status = 'DIBATALKAN';
        $b->save();

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'CANCEL_BOOKING',
            'objectType' => 'Booking',
            'objectId' => $id,
            'oldValue' => $old,
            'newValue' => $b->toArray(),
        ]);
        foreach ($this->coordinatorIds() as $coordinatorId) {
            $this->notif->create($coordinatorId, 'PEMINJAMAN_DIBATALKAN', 'Peminjaman lab dibatalkan oleh peminjam');
        }
        if ($b->peminjamId) {
            $this->notif->create($b->peminjamId, 'PEMINJAMAN_DIBATALKAN', 'Peminjaman lab Anda dibatalkan');
        }

        return $b;
    }

    public function markComplete(string $id, string $actorId)
    {
        $b = Booking::find($id);
        if (!$b) {
            throw ApiException::notFound('Peminjaman tidak ditemukan');
        }
        if ($b->status !== 'DISETUJUI') {
            throw ApiException::badRequest('Hanya peminjaman disetujui yang dapat diselesaikan');
        }

        $old = $b->toArray();
        $b->status = 'SELESAI';
        $b->save();

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'COMPLETE_BOOKING',
            'objectType' => 'Booking',
            'objectId' => $id,
            'oldValue' => $old,
            'newValue' => $b->toArray(),
        ]);

        return $b;
    }
}