<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\SiteContent;
use App\Support\SiteDefaults;

/**
 * Port dari apps/api/src/content/content.service.ts: dokumen konten halaman
 * publik (`site-content`) dan identitas laboratorium (`site-settings`) yang
 * disimpan sebagai JSON di tabel `SiteContent`.
 */
class ContentService
{
    private const CONTENT_KEY = 'site-content';

    private const SETTINGS_KEY = 'site-settings';

    public function __construct(private AuditService $audit) {}

    public function getContent(): array
    {
        $doc = SiteContent::find(self::CONTENT_KEY);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $doc?->value);
    }

    public function saveContent(mixed $payload, string $actorId): array
    {
        if (! SiteDefaults::isPlainObject($payload)) {
            throw ApiException::badRequest('Konten tidak valid');
        }

        return $this->persistContent($payload, $actorId, 'SITE_CONTENT_UPDATE');
    }

    /**
     * Simpan bagian prestasi mahasiswa saja tanpa menimpa bagian konten lain.
     */
    public function savePrestasi(mixed $payload, string $actorId): array
    {
        if (! SiteDefaults::isPlainObject($payload)) {
            throw ApiException::badRequest('Konten prestasi tidak valid');
        }

        $content = $this->getContent();
        $content['prestasi'] = $this->normalizePrestasi($payload);

        return $this->persistContent($content, $actorId, 'SITE_PRESTASI_UPDATE');
    }

    public function getSettings(): array
    {
        $doc = SiteContent::find(self::SETTINGS_KEY);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_SETTINGS, $doc?->value);
    }

    public function saveSettings(mixed $payload, string $actorId): array
    {
        if (! SiteDefaults::isPlainObject($payload)) {
            throw ApiException::badRequest('Pengaturan tidak valid');
        }

        $value = SiteDefaults::merge(SiteDefaults::DEFAULT_SETTINGS, $payload);
        foreach ($value as $key => $val) {
            if (! is_string($val)) {
                throw ApiException::badRequest("Nilai pengaturan {$key} harus berupa teks");
            }
        }

        $before = SiteContent::find(self::SETTINGS_KEY);
        $saved = SiteContent::updateOrCreate(
            ['key' => self::SETTINGS_KEY],
            ['value' => $value, 'updatedBy' => $actorId],
        );

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'SITE_SETTINGS_UPDATE',
            'objectType' => 'SiteContent',
            'objectId' => self::SETTINGS_KEY,
            'oldValue' => $before?->value,
            'newValue' => $saved->value,
        ]);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_SETTINGS, $saved->value);
    }

    private function persistContent(array $payload, string $actorId, string $action): array
    {
        $before = SiteContent::find(self::CONTENT_KEY);
        $value = SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $payload);
        $saved = SiteContent::updateOrCreate(
            ['key' => self::CONTENT_KEY],
            ['value' => $value, 'updatedBy' => $actorId],
        );

        $this->audit->log([
            'actorId' => $actorId,
            'action' => $action,
            'objectType' => 'SiteContent',
            'objectId' => self::CONTENT_KEY,
            'oldValue' => $before?->value,
            'newValue' => $saved->value,
        ]);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $saved->value);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{title: string, note: string, items: list<array{title: string, student: string, year: string, level: string, description: string, image: string}>}
     */
    private function normalizePrestasi(array $payload): array
    {
        $rawItems = $payload['items'] ?? [];
        if (! is_array($rawItems) || ($rawItems !== [] && ! array_is_list($rawItems))) {
            throw ApiException::badRequest('Daftar prestasi tidak valid');
        }
        if (count($rawItems) > 100) {
            throw ApiException::badRequest('Jumlah prestasi maksimal 100 item');
        }

        $items = [];
        foreach ($rawItems as $index => $rawItem) {
            if (! SiteDefaults::isPlainObject($rawItem)) {
                throw ApiException::badRequest('Data prestasi ke-'.($index + 1).' tidak valid');
            }

            $item = [
                'title' => $this->cleanString($rawItem['title'] ?? '', 200),
                'student' => $this->cleanString($rawItem['student'] ?? '', 200),
                'year' => $this->cleanString($rawItem['year'] ?? '', 20),
                'level' => $this->cleanString($rawItem['level'] ?? '', 60),
                'description' => $this->cleanString($rawItem['description'] ?? '', 1000),
                'image' => $this->cleanString($rawItem['image'] ?? '', 500),
            ];

            if ($item['title'] === '') {
                throw ApiException::badRequest('Judul prestasi ke-'.($index + 1).' wajib diisi');
            }

            if (
                $item['image'] !== ''
                && ! str_starts_with($item['image'], '/uploads/')
                && ! str_starts_with($item['image'], '/images/')
                && ! preg_match('#^https?://#i', $item['image'])
            ) {
                throw ApiException::badRequest('Alamat gambar prestasi ke-'.($index + 1).' tidak valid');
            }

            $items[] = $item;
        }

        return [
            'title' => $this->cleanString($payload['title'] ?? '', 160) ?: 'Prestasi mahasiswa',
            'note' => $this->cleanString($payload['note'] ?? '', 1000),
            'items' => $items,
        ];
    }

    private function cleanString(mixed $value, int $maxLength): string
    {
        if (! is_string($value) && ! is_int($value) && ! is_float($value)) {
            return '';
        }

        return mb_substr(trim((string) $value), 0, $maxLength);
    }
}
