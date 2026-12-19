<?php

namespace App\Models\Concerns;

/**
 * Mengisi `id` secara otomatis saat pembuatan baris.
 *
 * Identifier dibuat 25 karakter dengan awalan huruf (mirip bentuk cuid()
 * milik Prisma) agar konsisten dengan baris lama di database.
 */
trait HasCuid
{
    protected static function bootHasCuid(): void
    {
        static::creating(function ($model) {
            if (empty($model->getAttribute($model->getKeyName()))) {
                $model->setAttribute($model->getKeyName(), self::generateId());
            }
        });
    }

    public static function generateId(): string
    {
        // 25 karakter: 'c' + 24 karakter heksadesimal acak.
        return 'c' . bin2hex(random_bytes(12));
    }
}
