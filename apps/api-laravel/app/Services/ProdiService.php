<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Prodi;
use App\Models\User;

/**
 * Port dari apps/api/src/prodi/prodi.service.ts.
 *
 * Catatan: relasi model `kaprodi` dinamai sesuai nama method Eloquent;
 * bentuk JSON Prisma memakai nama field `kaproci`, sehingga kunci hasil
 * diubah menjadi `kaproci` agar respons frontend tidak berubah.
 */
class ProdiService
{
    public function __construct(private AuditService $audit)
    {
    }

    public function findAll(?array $actor = null): array
    {
        $query = Prodi::query()->whereNull('deletedAt');
        // Kaprodi hanya melihat prodi miliknya
        if (($actor['role'] ?? null) === 'KAPRODI' && !empty($actor['prodiId'])) {
            $query->where('id', $actor['prodiId']);
        }

        $rows = $query
            ->with('kaprodi:id,nama,email')
            ->withCount(['users', 'mataKuliah'])
            ->orderBy('nama')
            ->get();

        return $rows->map(function (Prodi $p) {
            $data = $p->toArray();
            $data['kaproci'] = $data['kaprodi'] ?? null;
            unset($data['kaprodi']);
            $data['_count'] = [
                'users' => (int) $p->users_count,
                'mataKuliah' => (int) $p->mata_kuliah_count,
            ];
            unset($data['users_count'], $data['mata_kuliah_count']);
            return $data;
        })->all();
    }

    public function findOne(string $id, ?array $actor = null): array
    {
        $prodi = Prodi::query()
            ->where('id', $id)
            ->whereNull('deletedAt')
            ->with([
                'kaprodi:id,nama,email',
                'users:id,nama,email,role,subRoles',
                'mataKuliah:id,kode,nama,status',
            ])
            ->first();
        if (!$prodi) {
            throw ApiException::notFound('Prodi tidak ditemukan');
        }
        // Kaprodi hanya boleh melihat prodi miliknya
        if (($actor['role'] ?? null) === 'KAPRODI' && ($actor['prodiId'] ?? null) !== $id) {
            throw ApiException::forbidden('Anda hanya dapat mengakses prodi milik Anda');
        }

        $data = $prodi->toArray();
        $data['kaproci'] = $data['kaprodi'] ?? null;
        unset($data['kaprodi']);
        return $data;
    }

    public function create(array $data, ?array $actor = null): array
    {
        $exists = Prodi::query()->where('kode', $data['kode'] ?? null)->first();
        if ($exists) {
            throw ApiException::badRequest('Kode prodi sudah ada');
        }
        $prodi = Prodi::create([
            'kode' => $data['kode'] ?? null,
            'nama' => $data['nama'] ?? null,
            'status' => ($data['status'] ?? null) ?: 'AKTIF',
        ]);

        $result = array_intersect_key(
            $prodi->toArray(),
            array_flip(['id', 'kode', 'nama', 'status', 'createdAt']),
        );
        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'CREATE_PRODI',
                'objectType' => 'Prodi',
                'objectId' => $prodi->id,
                'newValue' => $result,
            ]);
        }
        return $result;
    }

    public function update(string $id, array $data, ?array $actor = null): array
    {
        $before = Prodi::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Prodi tidak ditemukan');
        }
        if (($actor['role'] ?? null) === 'KAPRODI' && $before->id !== ($actor['prodiId'] ?? null)) {
            throw ApiException::forbidden('Anda hanya dapat mengubah prodi milik Anda');
        }
        $oldData = $before->toArray();

        $patch = [];
        if (array_key_exists('nama', $data)) {
            $patch['nama'] = $data['nama'];
        }
        if (array_key_exists('status', $data)) {
            $patch['status'] = $data['status'];
        }
        $before->fill($patch)->save();

        $result = array_intersect_key(
            $before->toArray(),
            array_flip(['id', 'kode', 'nama', 'status']),
        );
        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'UPDATE_PRODI',
                'objectType' => 'Prodi',
                'objectId' => $id,
                'oldValue' => $oldData,
                'newValue' => $result,
            ]);
        }
        return $result;
    }

    public function remove(string $id, ?array $actor = null): array
    {
        $before = Prodi::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Prodi tidak ditemukan');
        }
        if (($actor['role'] ?? null) === 'KAPRODI' && $before->id !== ($actor['prodiId'] ?? null)) {
            throw ApiException::forbidden('Anda hanya dapat menghapus prodi milik Anda');
        }
        $oldData = $before->toArray();

        $before->fill(['deletedAt' => now(), 'status' => 'NONAKTIF'])->save();

        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'DELETE_PRODI',
                'objectType' => 'Prodi',
                'objectId' => $id,
                'oldValue' => $oldData,
            ]);
        }
        return ['ok' => true];
    }

    public function setKaprodi(string $prodiId, ?string $kaprodiId, ?array $actor = null): array
    {
        $prodi = Prodi::query()->find($prodiId);
        if (!$prodi) {
            throw ApiException::notFound('Prodi tidak ditemukan');
        }
        if (($actor['role'] ?? null) === 'KAPRODI' && $prodiId !== ($actor['prodiId'] ?? null)) {
            throw ApiException::forbidden('Anda hanya dapat mengatur kaprodi prodi milik Anda');
        }
        $user = User::query()->find($kaprodiId);
        if (!$user) {
            throw ApiException::notFound('Pengguna tidak ditemukan');
        }
        if ($user->role !== 'KAPRODI') {
            throw ApiException::badRequest('Hanya pengguna dengan role KAPRODI yang dapat ditetapkan sebagai kaprodi');
        }

        $prodi->fill(['kaprodiId' => $kaprodiId])->save();
        $prodi->load('kaprodi:id,nama,email');

        $data = $prodi->toArray();
        $data['kaproci'] = $data['kaprodi'] ?? null;
        unset($data['kaprodi']);

        if (!empty($actor['id'])) {
            $this->audit->log([
                'actorId' => $actor['id'],
                'action' => 'SET_KAPRODI',
                'objectType' => 'Prodi',
                'objectId' => $prodiId,
                'newValue' => ['kaprodiId' => $kaprodiId],
            ]);
        }
        return $data;
    }
}