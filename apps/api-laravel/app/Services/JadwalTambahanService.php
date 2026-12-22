<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\JadwalTambahan;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\Schedule;
use App\Models\User;
use App\Support\ScheduleConflict;
use App\Support\Time;

/**
 * Port dari apps/api/src/jadwal-tambahan/jadwal-tambahan.service.ts.
 *
 * @phpstan-type Actor array{sub:string, role:string, nama?:string}
 */
class JadwalTambahanService
{
    public function __construct(private NotificationsService $notif) {}

    public function findAll(array $q, array $actor): array
    {
        $query = JadwalTambahan::query();
        if (($actor['role'] ?? null) !== 'ADMIN_SYSTEM' && ($actor['role'] ?? null) !== 'COORDINATOR') {
            // Instruktur/asisten hanya melihat ajuan milik sendiri.
            $query->where('instrukturId', $actor['sub'] ?? null);
        }
        if (! empty($q['status'])) {
            $query->where('status', $q['status']);
        }
        if (! empty($q['periodeId'])) {
            // Saat periode dipilih, tampilkan hanya ajuan dari periode tersebut.
            // Ajuan tanpa periode (legacy) tidak ditampilkan di tampilan periode
            // tertentu agar tidak muncul di setiap semester.
            $query->where('periodeId', $q['periodeId']);
        }

        $take = array_key_exists('limit', $q) ? (int) $q['limit'] : 50;
        $skip = array_key_exists('offset', $q) ? (int) $q['offset'] : 0;

        return $query
            ->with([
                'instruktur:id,nama,email,role',
                'lab:id,kode,nama',
                'penginjau:id,nama',
            ])
            ->orderByDesc('createdAt')
            ->skip($skip)
            ->take($take)
            ->get()
            ->toArray();
    }

    /**
     * @param  array  $dto  data body (sudah divalidasi DTO-nya)
     * @param  array  $actor  {sub, role, nama}
     * @param  string|null  $periodeId  periode dari query parameter
     */
    public function create(array $dto, array $actor, ?string $periodeId): array
    {
        $role = $actor['role'] ?? null;
        if ($role !== 'ADMIN_SYSTEM' && $role !== 'INSTRUKTUR') {
            throw ApiException::forbidden('Hanya instruktur yang dapat mengajukan jadwal tambahan.');
        }

        // Tanggal wajib dan tidak boleh di masa lalu.
        if (empty($dto['tanggal'])) {
            throw ApiException::badRequest('Tanggal pelaksanaan wajib diisi.');
        }
        if (! isset($dto['pertemuanKe']) || $dto['pertemuanKe'] === null) {
            throw ApiException::badRequest('Pertemuan ke wajib diisi.');
        }
        try {
            $day = Time::startOfJakartaDay($dto['tanggal']);
        } catch (\Throwable $e) {
            throw ApiException::badRequest('Tanggal tidak valid.');
        }
        $today = Time::todayJakarta();
        if ($day < $today) {
            throw ApiException::badRequest('Tanggal jadwal tidak boleh di masa lalu.');
        }

        // Hari selalu diturunkan dari tanggal agar konsisten (ajukan sekali pakai).
        $hari = Time::dayOfWeekJakarta($day);

        // Validasi mata kuliah (bila dikirim) benar-benar diampu pengaju.
        $mataKuliahNama = $dto['mataKuliah'] ?? null;
        if (! empty($dto['mataKuliahId'])) {
            $course = MataKuliah::query()
                ->where('id', $dto['mataKuliahId'])
                ->whereNull('deletedAt')
                ->where('status', 'AKTIF')
                ->first(['id', 'nama', 'instrukturId', 'asistenNama']);
            if (! $course) {
                throw ApiException::notFound('Mata kuliah tidak ditemukan.');
            }
            $milik = $role === 'ADMIN_SYSTEM' || $course->instrukturId === ($actor['sub'] ?? null);
            if (! $milik) {
                throw ApiException::forbidden('Mata kuliah ini bukan milik Anda.');
            }
            // Nama resmi dari database agar konsisten dengan halaman kelas.
            $mataKuliahNama = $course->nama;
        }

        $conflict = ScheduleConflict::findScheduleConflict([
            'labId' => $dto['labId'],
            'hari' => $hari,
            'jamMulai' => $dto['jamMulai'],
            'jamSelesai' => $dto['jamSelesai'],
            'tanggalMulai' => $day,
            'tanggalSelesai' => $day,
        ]);
        if ($conflict['conflict']) {
            $item = $conflict['item'];
            $detail = $conflict['type'] === 'jadwal'
                ? "bentrok dengan jadwal {$item->mataKuliah} Kelas {$item->kelas}"
                : 'bentrok dengan peminjaman lab '.($item->kodePengajuan ?? $item->id);
            throw ApiException::badRequest(
                "Jadwal tidak tersedia: {$detail} pada {$dto['jamMulai']}–{$dto['jamSelesai']}.",
            );
        }

        // Default ke periode berjalan bila pengaju tidak memilih periode, agar
        // data jadwal tambahan selalu tercatat periode-nya.
        $periodeAkhirId = $periodeId ?: null;
        if (! $periodeAkhirId) {
            $periodeAkhirId = Periode::idBerjalanSekarang();
        }

        $created = JadwalTambahan::create([
            'instrukturId' => $actor['sub'],
            'mataKuliah' => $mataKuliahNama,
            'mataKuliahId' => $dto['mataKuliahId'] ?? null,
            'kelas' => $dto['kelas'],
            'labId' => $dto['labId'],
            'hari' => $hari,
            'jamMulai' => $dto['jamMulai'],
            'jamSelesai' => $dto['jamSelesai'],
            'tanggal' => $day,
            'pertemuanKe' => (int) $dto['pertemuanKe'],
            'keterangan' => $dto['keterangan'] ?? null,
            'status' => 'DIAJUKAN',
            'periodeId' => $periodeAkhirId,
        ]);
        $created->load(['instruktur:id,nama,email', 'lab:id,kode,nama']);

        // Notifikasi ke koordinator dan admin.
        $pengawas = User::query()
            ->whereIn('role', ['ADMIN_SYSTEM', 'COORDINATOR'])
            ->whereNull('deletedAt')
            ->get(['id', 'nama']);
        foreach ($pengawas as $p) {
            $this->notif->create(
                $p->id,
                'JADWAL_TAMBAHAN_DIAJUKAN',
                "Ajukan jadwal tambahan {$created->mataKuliah} Kelas {$created->kelas} oleh {$created->instruktur->nama}.",
            );
        }

        return $created->toArray();
    }

    /**
     * Setujui ajukan: buat jadwal praktikum sekali pakai (bukan berulang) pada
     * tanggal yang diajukan agar instruktur dapat membuat absensi di waktu
     * tersebut. Rentang tanggal sengenden dibuat sama (mulai = selesai).
     */
    public function setujui(string $id, ?string $catatan, string $reviewerId): array
    {
        $existing = JadwalTambahan::query()
            ->with(['instruktur:id,nama,email', 'lab:id,kode,nama'])
            ->find($id);
        if (! $existing || $existing->deletedAt) {
            throw ApiException::notFound('Ajukan jadwal tambahan tidak ditemukan.');
        }
        if ($existing->status !== 'DIAJUKAN') {
            throw ApiException::badRequest('Ajukan sudah diproses sebelumnya.');
        }
        if (! $existing->tanggal) {
            throw ApiException::badRequest('Ajukan tanpa tanggal tidak dapat disetujui.');
        }

        $day = Time::startOfJakartaDay($existing->tanggal);
        $hari = Time::dayOfWeekJakarta($day);

        // Cegah bentrok ganda pada lab & jam yang sama saat jadwal dibuat.
        $conflict = ScheduleConflict::findScheduleConflict([
            'labId' => $existing->labId,
            'hari' => $hari,
            'jamMulai' => $existing->jamMulai,
            'jamSelesai' => $existing->jamSelesai,
            'tanggalMulai' => $day,
            'tanggalSelesai' => $day,
        ]);
        if ($conflict['conflict']) {
            throw ApiException::badRequest(
                'Tidak dapat menyetujui: lab sudah terpakai pada tanggal dan jam tersebut.',
            );
        }

        $periode = Periode::berjalanSekarang();
        if (! $periode && $existing->periodeId) {
            $periode = Periode::query()
                ->where('id', $existing->periodeId)
                ->whereNull('deletedAt')
                ->first();
        }

        // Ambil mata kuliah & asisten bila ajukan dibuat dari halaman kelas absensi.
        $course = $existing->mataKuliahId
            ? MataKuliah::query()
                ->where('id', $existing->mataKuliahId)
                ->whereNull('deletedAt')
                ->first(['id', 'asistenNama'])
            : MataKuliah::query()
                ->whereNull('deletedAt')
                ->where('nama', $existing->mataKuliah)
                ->first(['id', 'asistenNama']);

        $jadwal = Schedule::create([
            'labId' => $existing->labId,
            'mataKuliahId' => $course?->id ?? $existing->mataKuliahId ?? null,
            'mataKuliah' => $existing->mataKuliah,
            'kelas' => $existing->kelas,
            'pengampuNama' => $existing->instruktur?->nama ?? null,
            'asistenNama' => $course?->asistenNama ?? [],
            'hari' => $hari,
            'jamMulai' => $existing->jamMulai,
            'jamSelesai' => $existing->jamSelesai,
            // Sekali pakai: rentang tanggal hanya satu hari.
            'tanggalMulai' => $day,
            'tanggalSelesai' => $day,
            'semester' => $periode?->nama ?? 'Jadwal Tambahan',
            'jenis' => 'KEGIATAN_KHUSUS',
            'status' => 'AKTIF',
            'periodeId' => $periode?->id,
        ]);

        $instrukturId = $existing->instrukturId;
        $mataKuliah = $existing->mataKuliah;
        $kelas = $existing->kelas;

        $existing->fill([
            'status' => 'DISETUJUI',
            'penginjauId' => $reviewerId,
            'alasanKeputusan' => $catatan ?? null,
            // Catat periode berjalan pada ajukan bila belum terisi.
            'periodeId' => $periode?->id ?? $existing->periodeId,
        ])->save();

        $this->notif->create(
            $instrukturId,
            'JADWAL_TAMBAHAN_DISETUJUI',
            "Ajukan jadwal tambahan {$mataKuliah} Kelas {$kelas} telah disetujui. Jadwal sekali pakai dibuat pada tanggal yang diajukan; Anda dapat membuat absensi di waktu tersebut.",
        );

        // Prisma update tanpa include: field skalar saja + jadwalId.
        $updated = $existing->fresh()->toArray();
        $updated['jadwalId'] = $jadwal->id;

        return $updated;
    }

    public function tolak(string $id, string $alasan, string $reviewerId): array
    {
        $existing = JadwalTambahan::query()
            ->with(['instruktur:id,nama,email', 'lab:id,kode,nama'])
            ->find($id);
        if (! $existing || $existing->deletedAt) {
            throw ApiException::notFound('Ajukan jadwal tambahan tidak ditemukan.');
        }
        if ($existing->status !== 'DIAJUKAN') {
            throw ApiException::badRequest('Ajukan sudah diproses sebelumnya.');
        }

        $instrukturId = $existing->instrukturId;
        $mataKuliah = $existing->mataKuliah;
        $kelas = $existing->kelas;

        $existing->fill([
            'status' => 'DITOLAK',
            'penginjauId' => $reviewerId,
            'alasanKeputusan' => $alasan,
        ])->save();

        $this->notif->create(
            $instrukturId,
            'JADWAL_TAMBAHAN_DITOLAK',
            "Ajukan jadwal tambahan {$mataKuliah} Kelas {$kelas} ditolak koordinator: {$alasan}",
        );

        // Prisma update tanpa include: field skalar saja.
        return $existing->fresh()->toArray();
    }
}
