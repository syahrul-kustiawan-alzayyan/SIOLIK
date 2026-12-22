<?php

namespace App\Support;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Database\Eloquent\Model;

/**
 * Cast kolom `text[]` PostgreSQL.
 *
 * PDO_pgsql tidak mendukung binding array PHP, dan driver mengembalikan
 * nilai array sebagai string literal Postgres (`{a,b}`). Cast ini mengkode
 * array PHP menjadi literal Postgres saat menyimpan dan mengurai kembali
 * literal tersebut (atau array asli) saat membaca.
 *
 * @implements CastsAttributes<array<int, string>|null, array<int, string>|null>
 */
class PgTextArray implements CastsAttributes
{
    /** Literal Postgres `{...}` (atau array) → array PHP. */
    public function get(Model $model, string $key, mixed $value, array $attributes): mixed
    {
        return self::decode($value);
    }

    /** Array PHP → literal Postgres `{...}`. */
    public function set(Model $model, string $key, mixed $value, array $attributes): mixed
    {
        return self::encode($value);
    }

    public static function encode(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $items = is_array($value) ? array_values($value) : [$value];
        $encoded = array_map(
            static fn ($v) => '"' . str_replace(['\\', '"'], ['\\\\', '\\"'], (string) $v) . '"',
            $items,
        );
        return '{' . implode(',', $encoded) . '}';
    }

    /** Uraikan literal array Postgres menjadi array PHP. */
    public static function decode(mixed $value): array
    {
        if ($value === null || $value === '') {
            return [];
        }
        if (is_array($value)) {
            return array_values($value);
        }
        $value = (string) $value;
        if (!str_starts_with($value, '{') || !str_ends_with($value, '}')) {
            return [$value];
        }
        $inner = substr($value, 1, -1);
        if ($inner === '') {
            return [];
        }
        $out = [];
        $len = strlen($inner);
        $i = 0;
        $cur = '';
        $inQuotes = false;
        while ($i < $len) {
            $ch = $inner[$i];
            if ($inQuotes) {
                if ($ch === '\\' && $i + 1 < $len) {
                    $cur .= $inner[$i + 1];
                    $i += 2;
                    continue;
                }
                if ($ch === '"') {
                    $inQuotes = false;
                    $i++;
                    continue;
                }
                $cur .= $ch;
                $i++;
                continue;
            }
            if ($ch === '"') {
                $inQuotes = true;
                $i++;
                continue;
            }
            if ($ch === ',') {
                $out[] = $cur;
                $cur = '';
                $i++;
                continue;
            }
            $cur .= $ch;
            $i++;
        }
        $out[] = $cur;
        return $out;
    }
}
