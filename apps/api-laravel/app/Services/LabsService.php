<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Lab;

/**
 * Port dari apps/api/src/labs/labs.service.ts.
 *
 * Lab adalah ruang fisik yang dipakai lintas periode. `periodeId` pada lab
 * hanya menyimpan metadata historis dan tidak boleh menyembunyikan lab saat
 * pengguna berpindah periode.
 */
class LabsService
{
    private const MAX_FOTO_LAB = 8;

    public function __construct(private AuditService $audit)
    {
    }

    /**
     * Membersihkan daftar foto lab. Hanya URL unggahan internal atau URL
     * http(s) yang diterima agar nilai dari klien tidak masuk apa adanya
     * ke database.
     */
    private function sanitizeFotoUrls(mixed $value): array
    {
        if (!is_array($value)) {
            throw ApiException::badRequest('Daftar foto lab tidak valid');
        }
        $urls = [];
        foreach ($value as $item) {
            if (!is_string($item)) {
                continue;
            }
            $item = trim($item);
            if ($item !== '') {
                $urls[] = $item;
            }
        }
        if (count($urls) > self::MAX_FOTO_LAB) {
            throw ApiException::badRequest('Maksimal ' . self::MAX_FOTO_LAB . ' foto per lab');
        }
        foreach ($urls as $url) {
            if (!str_starts_with($url, '/uploads/') && !preg_match('#^https?://#i', $url)) {
                throw ApiException::badRequest('URL foto lab tidak valid');
            }
        }
        return array_values($urls);
    }

    /** Timestamp milidetik (setara Date.now() JavaScript). */
    private static function nowMs(): int
    {
        return (int) floor(microtime(true) * 1000);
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

    public function findAll()
    {
        return Lab::query()
            ->whereNull('deletedAt')
            ->orderBy('kode')
            ->get();
    }

    public function findOne(string $id): ?Lab
    {
        return Lab::query()->find($id);
    }

    public function create(array $data, ?string $actorId = null): Lab
    {
        $kode = $data['kode'] ?? null;
        $exists = Lab::query()->where('kode', $kode)->first();
        if ($exists) {
            throw ApiException::badRequest('Kode lab sudah ada');
        }

        if (array_key_exists('fotoUrls', $data)) {
            $fotoUrls = $this->sanitizeFotoUrls($data['fotoUrls']);
        } elseif (self::jsTruthy($data['foto'] ?? null)) {
            $fotoUrls = $this->sanitizeFotoUrls([(string) $data['foto']]);
        } else {
            $fotoUrls = [];
        }

        $payload = [
            'kode' => $kode,
            'nama' => $data['nama'] ?? null,
            'kapasitas' => (int) ($data['kapasitas'] ?? 0),
            'lokasi' => $data['lokasi'] ?? null,
            'foto' => $fotoUrls[0] ?? null,
            'fotoUrls' => $fotoUrls,
            // Lab tidak lagi terikat periode aktif; nilai eksplisit tetap
            // diterima untuk kompatibilitas data lama.
            'periodeId' => $data['periodeId'] ?? null,
            'qrToken' => 'qr-' . strtolower((string) $kode) . '-' . self::nowMs(),
        ];
        if (array_key_exists('status', $data)) {
            $payload['status'] = $data['status'];
        }

        $lab = Lab::create($payload);
        $lab->refresh();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_LAB',
                'objectType' => 'Lab',
                'objectId' => $lab->id,
                'newValue' => $lab->toArray(),
            ]);
        }
        return $lab;
    }

    public function update(string $id, array $data, ?string $actorId = null): Lab
    {
        $before = Lab::query()->find($id);
        if (!$before) {
            throw ApiException::badRequest('Lab tidak ditemukan');
        }
        if (self::jsTruthy($data['kode'] ?? null) && $data['kode'] !== $before->kode) {
            $exists = Lab::query()->where('kode', $data['kode'])->first();
            if ($exists) {
                throw ApiException::badRequest('Kode lab sudah digunakan oleh lab lain');
            }
        }

        $patch = [];
        if (array_key_exists('kode', $data)) {
            $patch['kode'] = $data['kode'];
        }
        if (array_key_exists('nama', $data)) {
            $patch['nama'] = $data['nama'];
        }
        if (array_key_exists('kapasitas', $data)) {
            $patch['kapasitas'] = (int) $data['kapasitas'];
        }
        if (array_key_exists('lokasi', $data)) {
            $patch['lokasi'] = $data['lokasi'];
        }
        if (array_key_exists('status', $data)) {
            $patch['status'] = $data['status'];
        }
        if (array_key_exists('fotoUrls', $data)) {
            $fotoUrls = $this->sanitizeFotoUrls($data['fotoUrls']);
            $patch['fotoUrls'] = $fotoUrls;
            $patch['foto'] = $fotoUrls[0] ?? null;
        } elseif (array_key_exists('foto', $data)) {
            // Kompatibilitas klien lama: satu foto tetap menjadi galeri satu item.
            $foto = trim((string) ($data['foto'] ?? ''));
            $foto = $foto !== '' ? $foto : null;
            $patch['foto'] = $foto;
            $patch['fotoUrls'] = $foto ? [$foto] : [];
        }

        $oldValue = $before->toArray();
        $before->fill($patch)->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_LAB',
                'objectType' => 'Lab',
                'objectId' => $id,
                'oldValue' => $oldValue,
                'newValue' => $before->toArray(),
            ]);
        }
        return $before;
    }

    public function regenerateQr(string $id, ?string $actorId = null): Lab
    {
        $lab = Lab::query()->find($id);
        if (!$lab) {
            throw ApiException::notFound('Lab tidak ditemukan');
        }
        $lab->qrVersion = (int) ($lab->qrVersion ?? 0) + 1;
        $lab->qrToken = 'qr-' . $id . '-' . self::nowMs();
        $lab->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'REGENERATE_QR',
                'objectType' => 'Lab',
                'objectId' => $id,
                'newValue' => ['qrVersion' => $lab->qrVersion],
            ]);
        }
        return $lab;
    }

    public function remove(string $id, ?string $actorId = null): array
    {
        $before = Lab::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Lab tidak ditemukan');
        }
        $oldValue = $before->toArray();
        $before->forceFill(['deletedAt' => now(), 'status' => 'NONAKTIF'])->save();

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'DELETE_LAB',
                'objectType' => 'Lab',
                'objectId' => $id,
                'oldValue' => $oldValue,
            ]);
        }
        return ['ok' => true];
    }
}