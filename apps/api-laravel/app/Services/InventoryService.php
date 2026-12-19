<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\InventoryItem;
use App\Models\InventoryMutation;
use App\Models\Lab;

/**
 * Port dari apps/api/src/inventory/inventory.service.ts.
 */
class InventoryService
{
    public function __construct(private AuditService $audit)
    {
    }

    public function findAll(array $q = []): array
    {
        // Inventaris adalah aset fisik yang menempel pada lab (global), bukan data
        // yang dibuat ulang tiap periode. Filter periode diabaikan agar aset tidak
        // tampak hilang saat berpindah periode.
        $query = InventoryItem::query()->whereNull('deletedAt');
        if (!empty($q['labId'])) {
            $query->where('labId', $q['labId']);
        }
        if (!empty($q['kondisi'])) {
            $query->where('kondisi', $q['kondisi']);
        }
        if (!empty($q['kategori'])) {
            $query->where('kategori', $q['kategori']);
        }

        return $query
            ->with('lab:id,kode,nama')
            ->orderBy('kodeAset')
            ->get()
            ->toArray();
    }

    public function findOne(string $id): ?array
    {
        $item = InventoryItem::query()
            ->with(['lab', 'issues', 'mutations'])
            ->find($id);
        return $item ? $item->toArray() : null;
    }

    public function create(array $data, ?string $actorId = null): array
    {
        $exists = InventoryItem::query()->where('kodeAset', $data['kodeAset'] ?? null)->first();
        if ($exists) {
            throw ApiException::badRequest('Kode aset sudah ada');
        }
        $item = InventoryItem::create([
            'kodeAset' => $data['kodeAset'] ?? null,
            'nama' => $data['nama'] ?? null,
            'kategori' => $data['kategori'] ?? null,
            'labId' => $data['labId'] ?? null,
            'kondisi' => ($data['kondisi'] ?? null) ?: 'BAIK',
            'tanggalPerolehan' => !empty($data['tanggalPerolehan']) ? new \DateTime((string) $data['tanggalPerolehan']) : null,
            'catatan' => $data['catatan'] ?? null,
            'periodeId' => $data['periodeId'] ?? null,
        ]);

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_INVENTORY',
                'objectType' => 'InventoryItem',
                'objectId' => $item->id,
                'newValue' => $item->toArray(),
            ]);
        }
        return $item->toArray();
    }

    public function update(string $id, array $data, ?string $actorId = null): array
    {
        $before = InventoryItem::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Item tidak ditemukan');
        }
        $oldData = $before->toArray();

        $patch = [];
        foreach (['nama', 'kategori', 'labId', 'kondisi', 'catatan'] as $key) {
            if (array_key_exists($key, $data)) {
                $patch[$key] = $data[$key];
            }
        }
        // Prisma mengabaikan `tanggalPerolehan: undefined`; hanya disetel bila
        // klien mengirim nilai truthy.
        if (!empty($data['tanggalPerolehan'])) {
            $patch['tanggalPerolehan'] = new \DateTime((string) $data['tanggalPerolehan']);
        }
        $before->fill($patch)->save();
        $item = $before->fresh();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_INVENTORY',
                'objectType' => 'InventoryItem',
                'objectId' => $id,
                'oldValue' => $oldData,
                'newValue' => $item->toArray(),
            ]);
        }
        return $item->toArray();
    }

    public function mutate(string $id, ?string $labTujuanId, string $actorId): array
    {
        $item = InventoryItem::query()->find($id);
        if (!$item) {
            throw ApiException::notFound('Item tidak ditemukan');
        }
        if ($item->labId === $labTujuanId) {
            throw ApiException::badRequest('Lab tujuan sama dengan lab asal');
        }

        $mut = InventoryMutation::create([
            'itemId' => $id,
            'labAsalId' => $item->labId,
            'labTujuanId' => $labTujuanId,
            'actorId' => $actorId,
        ]);
        $item->fill(['labId' => $labTujuanId])->save();

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'MUTATE_INVENTORY',
            'objectType' => 'InventoryItem',
            'objectId' => $id,
            'oldValue' => ['labId' => $item->getOriginal('labId')],
            'newValue' => ['labId' => $labTujuanId],
        ]);

        // Prisma mengembalikan baris lengkap termasuk `tanggal` default database.
        return $mut->fresh()->toArray();
    }

    public function remove(string $id, ?string $actorId = null): array
    {
        $before = InventoryItem::query()->find($id);
        if (!$before) {
            // Prisma update melempar P2025 (HTTP 500) bila baris tidak ada.
            throw new \RuntimeException('Record to update not found.');
        }
        $oldData = $before->toArray();

        $before->fill(['deletedAt' => now(), 'kondisi' => 'DIHAPUSKAN'])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'DELETE_INVENTORY',
                'objectType' => 'InventoryItem',
                'objectId' => $id,
                'oldValue' => $oldData,
            ]);
        }
        return ['ok' => true];
    }

    public function importCsv(array $rows, ?string $actorId = null): array
    {
        $results = [];
        foreach (array_values($rows) as $i => $r) {
            try {
                $lab = Lab::query()->where('kode', $r['labKode'] ?? null)->first();
                if (!$lab) {
                    throw ApiException::badRequest('Lab tidak ditemukan');
                }
                $this->create([
                    'kodeAset' => $r['kodeAset'] ?? null,
                    'nama' => $r['nama'] ?? null,
                    'kategori' => $r['kategori'] ?? null,
                    'labId' => $lab->id,
                    'kondisi' => $r['kondisi'] ?? null,
                    'tanggalPerolehan' => $r['tanggalPerolehan'] ?? null,
                    'catatan' => $r['catatan'] ?? null,
                ], $actorId);
                $results[] = ['row' => $i + 1, 'status' => 'ok'];
            } catch (\Throwable $e) {
                $results[] = ['row' => $i + 1, 'status' => 'error', 'message' => $e->getMessage() ?: 'Gagal'];
            }
        }
        return $results;
    }

    /**
     * Inventaris bersifat global (tidak di-scope periode):
     * Prisma groupBy by [labId, kondisi] → [{labId, kondisi, _count: {_all}}].
     */
    public function summary(?string $periodeId = null): array
    {
        return InventoryItem::query()
            ->whereNull('deletedAt')
            // Kolom camelCase wajib dikutip di SQL mentah (selectRaw);
            // groupBy/orderBy sudah dibungkus Laravel secara otomatis.
            ->selectRaw('"labId", "kondisi", count(*) as total')
            ->groupBy('labId', 'kondisi')
            ->orderBy('labId')
            ->orderBy('kondisi')
            ->get()
            ->map(fn ($row) => [
                'labId' => $row->labId,
                'kondisi' => $row->kondisi,
                '_count' => ['_all' => (int) $row->total],
            ])
            ->all();
    }
}