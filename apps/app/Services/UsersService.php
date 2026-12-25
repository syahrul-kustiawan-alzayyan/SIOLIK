<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\User;
use App\Support\UserScope;

/**
 * Port dari apps/api/src/users/users.service.ts.
 *
 * Hanya 4 peran utama yang dikenal; dosen & asisten adalah data teks
 * (bukan akun), sehingga daftar sub-peran selalu kosong.
 */
class UsersService
{
    /** Peran utama yang dikenal sistem. */
    private const VALID_ROLES = ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'INSTRUKTUR'];

    /** Tidak ada lagi sub-peran: dosen & asisten adalah data teks, bukan akun. */
    private const VALID_SUBROLES = [];

    /** Sub-role akun yang boleh dibuat/dikelola koordinator. */
    private const PROVISIONABLE_SUBROLES = [];

    /** Kolom pengguna yang dikembalikan ke klien (beserta ringkasan periode). */
    private const USER_SELECT = [
        'id', 'nama', 'email', 'nim', 'role', 'subRoles', 'scope', 'status',
        'periodeId', 'periodeNonaktifAt', 'prodiId', 'createdAt',
    ];

    public function __construct(private AuditService $audit) {}

    /** Pastikan periode untuk akun per-periode ada dan masih berjalan. */
    private function assertPeriodeUsable(?string $periodeId): Periode
    {
        if (! $periodeId) {
            throw ApiException::badRequest('Pengguna periode (instruktur/asisten dosen) wajib memilih periode');
        }
        $periode = Periode::query()->find($periodeId);
        if (! $periode || $periode->deletedAt) {
            throw ApiException::notFound('Periode tidak ditemukan');
        }
        if (! UserScope::periodeBerjalan($periode)) {
            throw ApiException::badRequest("Periode {$periode->nama} sudah berakhir. Pilih periode yang masih berjalan.");
        }

        return $periode;
    }

    /**
     * Tentukan periodeId final untuk sebuah peran: wajib untuk peran
     * per-periode, dan selalu dikosongkan untuk peran tetap.
     */
    private function resolvePeriodeId(string $role, ?string $periodeId): ?string
    {
        if (UserScope::isPerPeriodeRole($role)) {
            return $this->assertPeriodeUsable($periodeId)->id;
        }

        return null;
    }

    private function normalizeRole(mixed $role): string
    {
        $value = $role ? (string) $role : 'INSTRUKTUR';
        if (! in_array($value, self::VALID_ROLES, true)) {
            throw ApiException::badRequest("Peran {$value} tidak dikenal");
        }

        return $value;
    }

    private function normalizeSubRoles(mixed $subRoles): array
    {
        if (! is_array($subRoles)) {
            return [];
        }
        $unique = array_values(array_unique(array_filter(array_map('strval', $subRoles), fn ($s) => $s !== '')));
        $invalid = array_values(array_diff($unique, self::VALID_SUBROLES));
        if (count($invalid) > 0) {
            throw ApiException::badRequest('Sub-peran tidak dikenal: '.implode(', ', $invalid));
        }

        return $unique;
    }

    /** Koordinator hanya boleh mengelola akun non-privileged. */
    private function assertCoordinatorScope(?array $actor, ?string $targetRole, ?array $subRoles = null): void
    {
        if (($actor['role'] ?? null) !== 'COORDINATOR') {
            return;
        }
        $manageableRoles = ['INSTRUKTUR'];
        if ($targetRole && ! in_array($targetRole, $manageableRoles, true)) {
            throw ApiException::forbidden('Koordinator hanya dapat mengelola akun instruktur');
        }
        if ($subRoles && array_values(array_diff($subRoles, self::PROVISIONABLE_SUBROLES))) {
            throw ApiException::forbidden('Sub-role tersebut tidak dapat diberikan oleh koordinator');
        }
    }

    public function findAll(array $q = []): array
    {
        $page = max(1, (int) ($q['page'] ?? 1) ?: 1);
        $pageSize = min((int) ($q['pageSize'] ?? 20) ?: 20, 100);

        $query = User::query()->whereNull('deletedAt');
        if (! empty($q['role'])) {
            $query->where('role', $q['role']);
        }
        if (! empty($q['status'])) {
            $query->where('status', $q['status']);
        }
        if (! empty($q['prodiId'])) {
            $query->where('prodiId', $q['prodiId']);
        }

        // Kelompok pengguna: "TETAP" atau "PER_PERIODE". Tersedia juga alias
        // "kelompok" yang dipakai antarmuka admin.
        $scopeDiminta = null;
        if (($q['scope'] ?? null) === 'PER_PERIODE' || ($q['scope'] ?? null) === 'TETAP') {
            $scopeDiminta = $q['scope'];
        } else {
            $nilai = isset($q['kelompok']) ? strtoupper((string) $q['kelompok']) : '';
            if ($nilai === 'PER_PERIODE' || $nilai === 'TETAP') {
                $scopeDiminta = $nilai;
            }
        }
        if ($scopeDiminta) {
            $query->where('scope', $scopeDiminta);
        }

        if (! empty($q['search'])) {
            $s = $q['search'];
            $query->where(function ($w) use ($s) {
                $w->where('nama', 'ilike', "%{$s}%")
                    ->orWhere('email', 'ilike', "%{$s}%")
                    ->orWhere('nim', 'ilike', "%{$s}%");
            });
        }
        // Filter periode hanya menyaring akun per-periode; akun tetap tidak ikut
        // tersaring agar tetap terlihat pada semua periode.
        if (! empty($q['periodeId'])) {
            $periodeId = $q['periodeId'];
            $query->where(function ($w) use ($periodeId) {
                $w->where(function ($w2) use ($periodeId) {
                    $w2->where('scope', 'PER_PERIODE')->where('periodeId', $periodeId);
                })->orWhere('scope', 'TETAP');
            });
        }

        $rows = $query
            ->with('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->orderByDesc('createdAt')
            ->forPage($page, $pageSize)
            ->get();

        return $rows->map(fn (User $u) => $this->withPeriodeStatus($u)->toArray())->all();
    }

    /** Ringkasan status periode untuk akun per-periode yang dikirim ke klien. */
    private function withPeriodeStatus(User $user): User
    {
        $user->setAttribute(
            'periodeAktif',
            $user->scope === 'PER_PERIODE' && $user->periode
                ? UserScope::periodeBerjalan($user->periode)
                : null,
        );

        return $user;
    }

    /**
     * Daftar dosen pengampu yang dihimpun dari data teks `MataKuliah.dosenNama`.
     * Kaprodi otomatis dibatasi ke mata kuliah prodinya.
     */
    public function findDosen(array $q = [], ?array $actor = null): array
    {
        $scopeProdiId = ($actor['role'] ?? null) === 'KAPRODI' ? ($actor['prodiId'] ?? null) : null;
        if (($actor['role'] ?? null) === 'KAPRODI' && ! $scopeProdiId) {
            throw ApiException::forbidden('Akun kaprodi belum terhubung dengan prodi');
        }

        $query = MataKuliah::query()
            ->whereNull('deletedAt')
            ->whereNotNull('dosenNama')
            ->with(['prodi:id,kode,nama', 'periode:id,nama'])
            ->orderBy('kode');
        if ($scopeProdiId) {
            $query->where('prodiId', $scopeProdiId);
        }
        if (! empty($q['periodeId'])) {
            $query->where('periodeId', $q['periodeId']);
        }
        $courses = $query->get();

        $grouped = [];
        foreach ($courses as $course) {
            $nama = trim((string) ($course->dosenNama ?? ''));
            if ($nama === '') {
                continue;
            }
            if (! isset($grouped[$nama])) {
                $grouped[$nama] = ['prodiMap' => [], 'mataKuliah' => [], 'asistenSet' => []];
            }
            $grouped[$nama]['mataKuliah'][] = $course;
            if ($course->prodi) {
                $grouped[$nama]['prodiMap'][$course->prodi->id] = [
                    'id' => $course->prodi->id,
                    'kode' => $course->prodi->kode,
                    'nama' => $course->prodi->nama,
                ];
            }
            foreach ($course->asistenNama ?? [] as $asisten) {
                $namaAsisten = trim((string) ($asisten ?? ''));
                if ($namaAsisten !== '') {
                    $grouped[$nama]['asistenSet'][$namaAsisten] = true;
                }
            }
        }

        $items = [];
        foreach ($grouped as $nama => $row) {
            $prodiList = array_values($row['prodiMap']);
            usort($prodiList, fn ($a, $b) => strcmp($a['nama'], $b['nama']));
            $asistenList = array_keys($row['asistenSet']);
            sort($asistenList, SORT_STRING);
            $totalSks = 0;
            $mataKuliah = array_map(function (MataKuliah $c) use (&$totalSks) {
                $totalSks += (int) ($c->sks ?? 0);

                return [
                    'id' => $c->id,
                    'kode' => $c->kode,
                    'nama' => $c->nama,
                    'sks' => $c->sks,
                    'semester' => $c->semester,
                    'status' => $c->status,
                    'dosenNama' => $c->dosenNama,
                    'asistenNama' => $c->asistenNama ?? [],
                    'prodiId' => $c->prodiId,
                    'prodi' => $c->prodi ? ['id' => $c->prodi->id, 'kode' => $c->prodi->kode, 'nama' => $c->prodi->nama] : null,
                    'periode' => $c->periode ? ['id' => $c->periode->id, 'nama' => $c->periode->nama] : null,
                ];
            }, $row['mataKuliah']);

            $items[] = [
                'id' => $nama,
                'nama' => $nama,
                'prodiList' => $prodiList,
                'mataKuliah' => $mataKuliah,
                'asistenList' => $asistenList,
                'totalSks' => $totalSks,
            ];
        }
        usort($items, fn ($a, $b) => strcmp($a['nama'], $b['nama']));

        $scopeProdi = $scopeProdiId ? Prodi::query()->find($scopeProdiId) : null;

        return [
            'items' => $items,
            'scope' => ['prodi' => $scopeProdi ? ['id' => $scopeProdi->id, 'kode' => $scopeProdi->kode, 'nama' => $scopeProdi->nama] : null],
        ];
    }

    public function findOne(string $id): ?array
    {
        $user = User::query()
            ->with('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->find($id);

        return $user ? $this->withPeriodeStatus($user)->toArray() : null;
    }

    public function create(array $data, ?array $actor = null): array
    {
        $role = $this->normalizeRole($data['role'] ?? null);
        $subRoles = $this->normalizeSubRoles($data['subRoles'] ?? null);
        $this->assertCoordinatorScope($actor, $role, $subRoles);
        $periodeId = $this->resolvePeriodeId($role, $data['periodeId'] ?? null);

        $exists = User::query()->where('email', $data['email'])->first();
        if ($exists) {
            throw ApiException::badRequest('Email sudah terdaftar');
        }

        if (! empty($data['username'] ?? null)) {
            $usernameExists = User::query()->where('username', trim((string) $data['username']))->first();
            if ($usernameExists) {
                throw ApiException::badRequest('Username sudah terdaftar');
            }
        }

        $user = new User([
            'nama' => $data['nama'],
            'email' => $data['email'],
            'username' => trim((string) ($data['username'] ?? '')) ?: null,
            'nim' => ($data['nim'] ?? null) ?: null,
            'passwordHash' => password_hash((string) $data['password'], PASSWORD_BCRYPT),
            'role' => $role,
            'subRoles' => $subRoles,
            'scope' => UserScope::scopeFromRole($role),
            'periodeId' => $periodeId,
        ]);
        $user->save();
        $user->load('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai');

        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'CREATE_USER',
                'objectType' => 'User',
                'objectId' => $user->id,
                'newValue' => $user->toArray(),
            ]);
        }

        return $this->withPeriodeStatus($user)->toArray();
    }

    public function update(string $id, array $data, ?array $actor = null): array
    {
        $before = User::query()->with('periode')->find($id);
        if (! $before) {
            throw ApiException::notFound('Akun tidak ditemukan');
        }

        $role = array_key_exists('role', $data) ? $this->normalizeRole($data['role']) : $before->role;
        $subRoles = array_key_exists('subRoles', $data) ? $this->normalizeSubRoles($data['subRoles']) : null;
        $this->assertCoordinatorScope($actor, $before->role, $subRoles);
        if (($actor['role'] ?? null) === 'COORDINATOR' && $role !== $before->role) {
            throw ApiException::forbidden('Koordinator tidak dapat mengubah role akun');
        }

        $peranDiubah = $role !== $before->role;
        $periodeDiubah = array_key_exists('periodeId', $data) && (($data['periodeId'] ?: null) !== ($before->periodeId ?: null));

        // Periode hanya disetel bila perannya per-periode; bila peran berpindah ke
        // kelompok tetap, periode dibersihkan. Bila periode tidak berubah, tetap
        // dipertahankan agar edit data akun yang periodenya sudah berakhir tidak
        // gagal dan status otomatisnya tidak hilang.
        $periodeId = null;
        $periodeFinal = null;
        if (UserScope::isPerPeriodeRole($role)) {
            if ($periodeDiubah || $peranDiubah || ! $before->periodeId) {
                $periodeFinal = $this->assertPeriodeUsable(
                    array_key_exists('periodeId', $data) ? ($data['periodeId'] ?: null) : $before->periodeId,
                );
            } else {
                $periodeFinal = $before->periode ?: Periode::query()->find($before->periodeId);
            }
            if (! $periodeFinal) {
                throw ApiException::notFound('Periode tidak ditemukan');
            }
            $periodeId = $periodeFinal->id;
        }

        $periodeFinalBerjalan = ! UserScope::isPerPeriodeRole($role)
            ? true
            : ($periodeFinal ? UserScope::periodeBerjalan($periodeFinal) : false);

        if (($data['status'] ?? null) === 'ACTIVE' && UserScope::isPerPeriodeRole($role) && ! $periodeFinalBerjalan) {
            throw ApiException::badRequest(
                'Periode '.($periodeFinal?->nama ?? '').' sudah berakhir. Pilih periode yang masih berjalan.',
            );
        }

        // Akun yang sempat nonaktif otomatis aktif kembali bila periodenya kini
        // berjalan (mis. dipindahkan ke periode lain) atau perannya menjadi tetap.
        $wasAutoInactive = $before->periodeNonaktifAt !== null;
        $aktifKembaliOtomatis =
            $wasAutoInactive &&
            $periodeFinalBerjalan &&
            (! array_key_exists('status', $data) || $data['status'] === 'ACTIVE');

        $patch = [
            'role' => $role,
            'scope' => UserScope::scopeFromRole($role),
            'periodeId' => $periodeId,
        ];
        foreach (['nama', 'email', 'nim', 'username'] as $k) {
            if (array_key_exists($k, $data)) {
                $val = $data[$k];
                if ($k === 'username') {
                    $val = trim((string) $val) ?: null;
                    if ($val) {
                        $usernameExists = User::query()->where('username', $val)->where('id', '!=', $id)->first();
                        if ($usernameExists) {
                            throw ApiException::badRequest('Username sudah terdaftar');
                        }
                    }
                }
                $patch[$k] = $val;
            }
        }
        if ($subRoles !== null) {
            $patch['subRoles'] = $subRoles;
        }
        if ($aktifKembaliOtomatis) {
            $patch['status'] = 'ACTIVE';
            $patch['periodeNonaktifAt'] = null;
        } elseif (($data['status'] ?? null) === 'INACTIVE') {
            $patch['status'] = 'INACTIVE';
            $patch['periodeNonaktifAt'] = null;
        } elseif (array_key_exists('status', $data)) {
            $patch['status'] = $data['status'];
        }

        // Capture nilai lama SEBELUM perubahan (getOriginal() setelah save
        // sudah berisi nilai baru).
        $old = ['role' => $before->role, 'scope' => $before->scope, 'status' => $before->status, 'periodeId' => $before->periodeId];

        $before->fill($patch)->save();
        $user = $before->refresh()->load('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai');

        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'UPDATE_USER',
                'objectType' => 'User',
                'objectId' => $id,
                'oldValue' => $old,
                'newValue' => ['role' => $user->role, 'scope' => $user->scope, 'status' => $user->status, 'periodeId' => $user->periodeId],
            ]);
        }

        $result = $this->withPeriodeStatus($user)->toArray();
        $result['peranDiubah'] = $peranDiubah;
        $result['periodeId'] = $periodeId;

        return $result;
    }

    /**
     * Aktifkan kembali akun nonaktif (dinonaktifkan manual maupun otomatis
     * karena periode berakhir).
     */
    public function activate(string $id, array $data = [], ?array $actor = null): array
    {
        $before = User::query()->find($id);
        if (! $before) {
            throw ApiException::notFound('Akun tidak ditemukan');
        }
        $this->assertCoordinatorScope($actor, $before->role);
        if ($before->deletedAt) {
            throw ApiException::badRequest('Akun sudah dihapus permanen dan tidak dapat diaktifkan kembali');
        }

        $periodeId = UserScope::isPerPeriodeRole($before->role)
            ? $this->resolvePeriodeId($before->role, $data['periodeId'] ?: $before->periodeId)
            : null;

        $oldStatus = $before->status;
        $before->fill(['status' => 'ACTIVE', 'periodeNonaktifAt' => null, 'periodeId' => $periodeId])->save();
        $user = $before->refresh()->load('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai');

        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'ACTIVATE_USER',
                'objectType' => 'User',
                'objectId' => $id,
                'oldValue' => ['status' => $oldStatus],
                'newValue' => ['status' => 'ACTIVE', 'periodeId' => $periodeId],
            ]);
        }

        return $user->toArray();
    }

    public function deactivate(string $id, ?array $actor = null): array
    {
        $before = User::query()->find($id);
        if (! $before) {
            throw ApiException::notFound('Akun tidak ditemukan');
        }
        $this->assertCoordinatorScope($actor, $before->role);
        // Nonaktifkan manual: penanda nonaktif otomatis dibersihkan supaya
        // rekonsiliasi periode tidak mengaktifkannya di luar kehendak admin.
        $oldStatus = $before->status;
        $before->fill(['status' => 'INACTIVE', 'periodeNonaktifAt' => null])->save();

        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'DEACTIVATE_USER',
                'objectType' => 'User',
                'objectId' => $id,
                'oldValue' => ['status' => $oldStatus],
                'newValue' => ['status' => 'INACTIVE'],
            ]);
        }

        return ['ok' => true];
    }

    public function resetPassword(string $id, string $newPassword, ?array $actor = null): array
    {
        $before = User::query()->find($id);
        $this->assertCoordinatorScope($actor, $before?->role);
        $before->passwordHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $before->save();
        if (! empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'RESET_PASSWORD',
                'objectType' => 'User',
                'objectId' => $id,
            ]);
        }

        return ['ok' => true];
    }

    public function importCsv(array $rows, ?string $actorId = null): array
    {
        $results = [];
        foreach (array_values($rows) as $i => $r) {
            try {
                $this->create(
                    [
                        'nama' => $r['nama'],
                        'email' => $r['email'],
                        'password' => ($r['password'] ?? '') ?: 'ChangeMe123',
                        'role' => ($r['role'] ?? '') ?: 'INSTRUKTUR',
                        'subRoles' => [],
                        'periodeId' => $r['periodeId'] ?? null,
                    ],
                    $actorId ? ['id' => $actorId, 'role' => 'ADMIN_SYSTEM'] : null,
                );
                $results[] = ['row' => $i + 1, 'email' => $r['email'], 'status' => 'ok'];
            } catch (\Throwable $e) {
                $results[] = ['row' => $i + 1, 'email' => $r['email'], 'status' => 'error', 'message' => $e->getMessage() ?: 'Gagal'];
            }
        }

        return $results;
    }
}
