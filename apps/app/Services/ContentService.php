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

    public function __construct(private AuditService $audit)
    {
    }

    public function getContent(): array
    {
        $doc = SiteContent::find(self::CONTENT_KEY);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $doc?->value);
    }

    public function saveContent(mixed $payload, string $actorId): array
    {
        if (!SiteDefaults::isPlainObject($payload)) {
            throw ApiException::badRequest('Konten tidak valid');
        }

        $before = SiteContent::find(self::CONTENT_KEY);
        $value = SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $payload);
        $saved = SiteContent::updateOrCreate(
            ['key' => self::CONTENT_KEY],
            ['value' => $value, 'updatedBy' => $actorId],
        );

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'SITE_CONTENT_UPDATE',
            'objectType' => 'SiteContent',
            'objectId' => self::CONTENT_KEY,
            'oldValue' => $before?->value,
            'newValue' => $saved->value,
        ]);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_CONTENT, $saved->value);
    }

    public function getSettings(): array
    {
        $doc = SiteContent::find(self::SETTINGS_KEY);

        return SiteDefaults::merge(SiteDefaults::DEFAULT_SETTINGS, $doc?->value);
    }

    public function saveSettings(mixed $payload, string $actorId): array
    {
        if (!SiteDefaults::isPlainObject($payload)) {
            throw ApiException::badRequest('Pengaturan tidak valid');
        }

        $value = SiteDefaults::merge(SiteDefaults::DEFAULT_SETTINGS, $payload);
        foreach ($value as $key => $val) {
            if (!is_string($val)) {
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
}