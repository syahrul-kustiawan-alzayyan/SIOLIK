<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\InventoryItem;
use App\Models\Issue;
use App\Models\IssueHistory;
use App\Models\Lab;
use App\Models\Periode;
use App\Models\Schedule;
use App\Models\User;
use App\Support\Time;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Port dari apps/api/src/issues/issues.service.ts.
 *
 * Kendala/praktikum: tiket pelaporan (terautentikasi & publik), verifikasi,
 * transisi status, buka kembali, beserta riwayat, audit log, dan notifikasi.
 */
class IssuesService
{
    private const MAX_LIMIT = 500;

    /** SLA (hari) tiap tingkat urgensi untuk tenggat tiket. */
    private const SLA_DAYS = ['TINGGI' => 1, 'SEDANG' => 3, 'RENDAH' => 7];

    /** Nilai enum IssueStatus & IssueUrgency yang valid untuk filter daftar. */
    private const VALID_STATUSES = ['BARU', 'DIVERIFIKASI', 'DALAM_PENANGANAN', 'SELESAI', 'DITOLAK'];

    private const VALID_URGENCIES = ['RENDAH', 'SEDANG', 'TINGGI'];

    private const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

    public function __construct(
        private AuditService $audit,
        private NotificationsService $notif,
    ) {}

    /** ID periode akademik yang sedang berjalan, dipakai untuk mengaitkan tiket baru. */
    private function currentPeriodeId(): ?string
    {
        return Periode::idBerjalanSekarang();
    }

    /**
     * Cakupan tiket untuk kaprodi: lab yang dipakai jadwal prodi tersebut,
     * atau tiket yang dilaporkan pengguna dari prodi yang sama.
     *
     * Mengembalikan daftar ID lab dalam cakupan.
     *
     * @return string[]
     */
    private function kaprodiIssueScope(string $prodiId): array
    {
        $schedules = Schedule::query()
            ->whereNull('deletedAt')
            ->where(function (Builder $q) use ($prodiId) {
                $q->where('prodiId', $prodiId)
                    ->orWhereHas('course', function (Builder $cq) use ($prodiId) {
                        $cq->where('prodiId', $prodiId)->whereNull('deletedAt');
                    });
            })
            ->pluck('labId');

        return $schedules->unique()->values()->all();
    }

    /** Terapkan cakupan kaprodi (lab dalam cakupan ATAU pelapor satu prodi) ke query. */
    private function applyKaprodiScope(Builder $query, array $labIds, string $prodiId): Builder
    {
        return $query->where(function (Builder $q) use ($labIds, $prodiId) {
            $q->whereIn('labId', $labIds)
                ->orWhereHas('pelapor', function (Builder $pq) use ($prodiId) {
                    $pq->where('prodiId', $prodiId);
                });
        });
    }

    public function genTicket(): string
    {
        $p = Time::jakartaParts();
        $stamp = sprintf('%02d%02d%02d', $p['year'] % 100, $p['month'], $p['day']);
        for ($i = 0; $i < 5; $i++) {
            $suffix = '';
            for ($j = 0; $j < 4; $j++) {
                $suffix .= self::BASE36[random_int(0, 35)];
            }
            $nomorTiket = 'KDL-'.$stamp.'-'.strtoupper($suffix);
            $exists = Issue::query()->where('nomorTiket', $nomorTiket)->exists();
            if (! $exists) {
                return $nomorTiket;
            }
        }

        throw ApiException::badRequest('Gagal membuat nomor tiket, coba lagi');
    }

    public function findAll(array $q, ?array $actor = null)
    {
        $query = Issue::query()->whereNull('deletedAt');

        $role = $actor['role'] ?? null;
        $sub = $actor['sub'] ?? null;
        if ($role === 'INSTRUKTUR' && $sub) {
            $query->where('pelaporId', $sub);
        } elseif (! empty($q['pelaporId'])) {
            $query->where('pelaporId', $q['pelaporId']);
        }
        if ($role === 'KAPRODI') {
            $prodiId = $actor['prodiId'] ?? null;
            if (! $prodiId) {
                throw ApiException::forbidden('Akun kaprodi belum terhubung dengan program studi.');
            }
            $this->applyKaprodiScope($query, $this->kaprodiIssueScope($prodiId), $prodiId);
        }
        if (! empty($q['status'])) {
            $status = strtoupper(trim((string) $q['status']));
            if (! in_array($status, self::VALID_STATUSES, true)) {
                throw ApiException::badRequest('Status kendala tidak valid');
            }
            $query->where('status', $status);
        }
        if (! empty($q['labId'])) {
            $query->where('labId', $q['labId']);
        }
        if (! empty($q['urgensi'])) {
            $urgensi = strtoupper(trim((string) $q['urgensi']));
            if (! in_array($urgensi, self::VALID_URGENCIES, true)) {
                throw ApiException::badRequest('Urgensi kendala tidak valid');
            }
            $query->where('urgensi', $urgensi);
        }
        if (! empty($q['periodeId'])) {
            $query->where('periodeId', $q['periodeId']);
        }

        $page = max(1, (int) ($q['page'] ?? 0) ?: 1);
        $limit = min(self::MAX_LIMIT, max(1, (int) ($q['limit'] ?? 0) ?: 200));

        return $query
            ->with([
                'lab:id,kode,nama',
                'pelapor:id,nama,email',
                'penanggungJawab:id,nama',
                'item:id,kodeAset,nama',
            ])
            ->orderByDesc('createdAt')
            ->forPage($page, $limit)
            ->get();
    }

    public function findOne(string $id, ?array $actor = null)
    {
        $issue = Issue::query()
            ->with([
                'lab',
                'pelapor:id,nama,email',
                'penanggungJawab:id,nama,email',
                'item',
                // Closure eager-load menerima instance relasi (HasMany),
                // bukan Builder — jangan diberi type hint.
                'history' => fn ($q) => $q->orderBy('createdAt'),
            ])
            ->find($id);
        if (! $issue || $issue->deletedAt) {
            throw ApiException::notFound('Tiket tidak ditemukan');
        }

        $role = $actor['role'] ?? null;
        $sub = $actor['sub'] ?? null;
        if ($role === 'INSTRUKTUR' && $sub && $issue->pelaporId !== $sub) {
            throw ApiException::forbidden('Tidak berhak melihat tiket ini');
        }
        if ($role === 'KAPRODI') {
            $prodiId = $actor['prodiId'] ?? null;
            if (! $prodiId) {
                throw ApiException::forbidden('Akun kaprodi belum terhubung dengan program studi.');
            }
            $check = Issue::query()->where('id', $id)->whereNull('deletedAt');
            $this->applyKaprodiScope($check, $this->kaprodiIssueScope($prodiId), $prodiId);
            if (! $check->exists()) {
                throw ApiException::forbidden('Tidak berhak melihat tiket ini');
            }
        }

        $history = $issue->history;
        $actorIds = $history->pluck('actorId')->unique()->values()->all();
        $actors = $actorIds !== []
            ? User::query()->whereIn('id', $actorIds)->pluck('nama', 'id')
            : new Collection;

        $data = $issue->toArray();
        $data['history'] = $history->map(function (IssueHistory $h) use ($actors) {
            $row = $h->toArray();
            $row['actorNama'] = $actors->get($h->actorId) ?: ($h->actorId === 'publik' ? 'Pelapor (publik)' : 'Sistem');

            return $row;
        })->all();

        return $data;
    }

    public function create(array $data, string $actorId)
    {
        $nomorTiket = $this->genTicket();
        $urgensi = in_array($data['urgensi'] ?? null, ['RENDAH', 'SEDANG', 'TINGGI'], true) ? $data['urgensi'] : 'SEDANG';
        $issue = Issue::create([
            'nomorTiket' => $nomorTiket,
            'pelaporId' => $actorId,
            'labId' => $data['labId'] ?? null,
            'periodeId' => ! empty($data['periodeId']) ? $data['periodeId'] : $this->currentPeriodeId(),
            'itemId' => ! empty($data['itemId']) ? $data['itemId'] : null,
            'kategori' => $data['kategori'] ?? null,
            'urgensi' => $urgensi,
            'deskripsi' => $data['deskripsi'] ?? null,
            'fotoUrls' => is_array($data['fotoUrls'] ?? null) ? array_values($data['fotoUrls']) : [],
            'status' => 'BARU',
            'dueAt' => Time::addDays(Time::todayJakarta(), self::SLA_DAYS[$urgensi] ?? 3),
        ]);

        if (! empty($data['itemId'])) {
            InventoryItem::query()->where('id', $data['itemId'])->update(['kondisi' => 'RUSAK']);
        }

        IssueHistory::create([
            'issueId' => $issue->id,
            'status' => 'BARU',
            'catatan' => 'Tiket dibuat',
            'actorId' => $actorId,
        ]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'CREATE_ISSUE',
            'objectType' => 'Issue',
            'objectId' => $issue->id,
            'newValue' => $issue->toArray(),
        ]);

        foreach ($this->coordinatorIds() as $coordinatorId) {
            $this->notif->create($coordinatorId, 'KENDALA_BARU', 'Kendala baru: '.$issue->nomorTiket.' ('.$issue->kategori.')');
        }

        return $issue;
    }

    /** Laporan dari halaman publik: tanpa akun, identitas cukup nama + NIM atau email. */
    public function createPublic(array $data)
    {
        $lab = Lab::find($data['labId'] ?? null);
        if (! $lab || $lab->deletedAt || $lab->status !== 'AKTIF') {
            throw ApiException::badRequest('Lab tidak tersedia');
        }

        // Minimal salah satu kontak (email atau NIM) harus diisi
        $emailKontak = $data['email'] ?? null;
        $nimKontak = $data['nim'] ?? null;
        if (($emailKontak === null || $emailKontak === '') && ($nimKontak === null || $nimKontak === '')) {
            throw ApiException::badRequest('Email atau NIM harus diisi minimal salah satunya.');
        }

        $nomorTiket = $this->genTicket();
        $urgensi = 'SEDANG';
        $issue = Issue::create([
            'nomorTiket' => $nomorTiket,
            'pelaporId' => null,
            'namaPelapor' => $this->nullableTrim($data['namaPelapor'] ?? null),
            'emailPelapor' => $this->nullableTrim($data['email'] ?? null),
            'nim' => $this->nullableTrim($data['nim'] ?? null),
            'labId' => $data['labId'],
            'periodeId' => ! empty($data['periodeId']) ? $data['periodeId'] : $this->currentPeriodeId(),
            'kategori' => $data['kategori'] ?? null,
            'urgensi' => $urgensi,
            'deskripsi' => trim((string) ($data['deskripsi'] ?? '')),
            'fotoUrls' => is_array($data['fotoUrls'] ?? null)
                ? array_slice(array_values(array_filter(
                    $data['fotoUrls'],
                    fn ($u) => is_string($u) && str_starts_with($u, '/uploads/'),
                )), 0, 4)
                : [],
            'status' => 'BARU',
            'dueAt' => Time::addDays(Time::todayJakarta(), self::SLA_DAYS[$urgensi] ?? 3),
        ]);

        IssueHistory::create([
            'issueId' => $issue->id,
            'status' => 'BARU',
            'catatan' => 'Tiket dibuat melalui halaman publik',
            'actorId' => 'publik',
        ]);

        foreach ($this->coordinatorIds() as $coordinatorId) {
            $this->notif->create($coordinatorId, 'KENDALA_BARU', 'Kendala publik: '.$issue->nomorTiket.' ('.$issue->kategori.')');
        }

        return [
            'nomorTiket' => $issue->nomorTiket,
            'status' => $issue->status,
            'kategori' => $issue->kategori,
            'createdAt' => $issue->createdAt,
        ];
    }

    /** Cek status tiket kendala publik memakai nomor tiket, email, atau NIM pelapor. */
    public function findPublicStatus(?string $nomorTiket = null, ?string $email = null, ?string $nim = null)
    {
        $query = Issue::query()->whereNull('deletedAt');

        if ($nomorTiket) {
            $query->where('nomorTiket', strtoupper(trim($nomorTiket)));
        }
        if ($email) {
            $query->where('emailPelapor', trim($email));
        }
        if ($nim) {
            $query->where('nim', trim($nim));
        }

        // Harus ada setidaknya satu kunci pencarian
        if (! $nomorTiket && ! $email && ! $nim) {
            throw ApiException::badRequest('Masukkan nomor tiket, email, atau NIM untuk mencari status.');
        }

        $issues = $query
            ->with(['lab:id,kode,nama'])
            ->orderByDesc('createdAt')
            ->get();

        if ($issues->isEmpty()) {
            throw ApiException::notFound('Tiket tidak ditemukan. Periksa kembali email atau NIM Anda.');
        }

        return $issues->map(fn (Issue $issue) => [
            'nomorTiket' => $issue->nomorTiket,
            'status' => $issue->status,
            'kategori' => $issue->kategori,
            'lab' => $issue->lab,
            'deskripsi' => $issue->deskripsi,
            'namaPelapor' => $issue->namaPelapor,
            'email' => $issue->emailPelapor,
            'nim' => $issue->nim,
            'createdAt' => $issue->createdAt,
            'updatedAt' => $issue->updatedAt,
            'dueAt' => $issue->dueAt,
        ])->all();
    }

    public function verify(string $id, ?string $penanggungJawabId, ?string $catatan, string $actorId)
    {
        $issue = Issue::find($id);
        if (! $issue) {
            throw ApiException::notFound('Tiket tidak ditemukan');
        }
        if ($issue->status !== 'BARU') {
            throw ApiException::badRequest('Hanya tiket berstatus Baru yang dapat diverifikasi');
        }
        if ($penanggungJawabId) {
            $assignee = User::find($penanggungJawabId);
            if (! $assignee || $assignee->deletedAt) {
                throw ApiException::badRequest('Penanggung jawab tidak valid');
            }
        }

        $old = $issue->toArray();
        $issue->status = 'DIVERIFIKASI';
        $issue->penanggungJawabId = $penanggungJawabId ?: null;
        $issue->save();

        IssueHistory::create([
            'issueId' => $id,
            'status' => 'DIVERIFIKASI',
            'catatan' => ($catatan ?? '') !== '' ? $catatan : 'Diverifikasi',
            'actorId' => $actorId,
        ]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'VERIFY_ISSUE',
            'objectType' => 'Issue',
            'objectId' => $id,
            'oldValue' => $old,
            'newValue' => $issue->toArray(),
        ]);

        if ($penanggungJawabId) {
            $this->notif->create($penanggungJawabId, 'KENDALA_DITUGASKAN', 'Anda ditugaskan menangani '.$issue->nomorTiket);
        }
        if ($issue->pelaporId) {
            $this->notif->create($issue->pelaporId, 'KENDALA_DIVERIFIKASI', 'Kendala '.$issue->nomorTiket.' telah diverifikasi');
        }

        return $issue;
    }

    public function updateStatus(string $id, ?string $status, ?string $catatan, string $actorId)
    {
        $issue = Issue::find($id);
        if (! $issue) {
            throw ApiException::notFound('Tiket tidak ditemukan');
        }
        $oldStatus = $issue->status;
        $allowed = [
            'DIVERIFIKASI' => ['DALAM_PENANGANAN'],
            'DALAM_PENANGANAN' => ['SELESAI'],
            'SELESAI' => [],
            'BARU' => ['DIVERIFIKASI'],
        ];
        if (! in_array($status, $allowed[$oldStatus] ?? [], true)) {
            throw ApiException::badRequest('Transisi status dari '.$oldStatus.' ke '.$status.' tidak diizinkan');
        }

        $issue->status = $status;
        if ($status === 'SELESAI') {
            $issue->resolvedAt = now();
        }
        $issue->save();

        IssueHistory::create([
            'issueId' => $id,
            'status' => $status,
            'catatan' => $catatan ?? '',
            'actorId' => $actorId,
        ]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_ISSUE_STATUS',
            'objectType' => 'Issue',
            'objectId' => $id,
            'oldValue' => ['status' => $oldStatus],
            'newValue' => ['status' => $status],
        ]);

        if ($issue->pelaporId) {
            $this->notif->create($issue->pelaporId, 'KENDALA_STATUS', 'Kendala '.$issue->nomorTiket.' berstatus '.$status);
        }

        return $issue;
    }

    public function reopen(string $id, ?string $catatan, array $actor)
    {
        $issue = Issue::find($id);
        if (! $issue) {
            throw ApiException::notFound('Tiket tidak ditemukan');
        }
        $sub = $actor['sub'] ?? null;
        if (($actor['role'] ?? null) === 'INSTRUKTUR' && $sub && $issue->pelaporId !== $sub) {
            throw ApiException::forbidden('Tidak berhak membuka tiket ini');
        }
        if ($issue->status !== 'SELESAI') {
            throw ApiException::badRequest('Hanya tiket selesai yang dapat dibuka kembali');
        }

        $issue->status = 'DIVERIFIKASI';
        $issue->resolvedAt = null;
        $issue->save();

        IssueHistory::create([
            'issueId' => $id,
            'status' => 'DIVERIFIKASI',
            'catatan' => ($catatan ?? '') !== '' ? $catatan : 'Dibuka kembali oleh pelapor',
            'actorId' => $sub,
        ]);

        $this->audit->log([
            'actorId' => $sub,
            'action' => 'REOPEN_ISSUE',
            'objectType' => 'Issue',
            'objectId' => $id,
        ]);

        foreach ($this->coordinatorIds() as $coordinatorId) {
            $this->notif->create($coordinatorId, 'KENDALA_REOPEN', 'Kendala '.$issue->nomorTiket.' dibuka kembali');
        }

        return $issue;
    }

    /** ID akun koordinator/admin aktif (penerima notifikasi kendala baru). */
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
}
