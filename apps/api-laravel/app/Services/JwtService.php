<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;

/**
 * Penandatangan &Verifier JWT HS256 minimal (setara @nestjs/jwt).
 *
 * Access token berumur 15 menit, refresh token 7 hari — sama dengan
 * implementasi NestJS sebelumnya agar cookie yang ada tetap kompatibel.
 *
 * Token yang sudah di-logout disimpan dalam denylist sampai masa berlakunya
 * habis, sehingga tidak bisa dipakai ulang setelah sesi berakhir.
 */
class JwtService
{
    public const ACCESS_TTL = 15 * 60;

    public const REFRESH_TTL = 7 * 24 * 60 * 60;

    public function sign(array $payload, string $type = 'ACCESS', ?int $ttl = null): string
    {
        $ttl ??= $type === 'REFRESH' ? self::REFRESH_TTL : self::ACCESS_TTL;
        $payload['iat'] = time();
        $payload['exp'] = time() + $ttl;

        $header = $this->b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $body = $this->b64(json_encode($payload));
        $sig = $this->b64(hash_hmac('sha256', "$header.$body", $this->secret($type), true));

        return "$header.$body.$sig";
    }

    /** Mengembalikan payload bila token valid; null bila salah/rusak/kedaluwarsa. */
    public function verify(string $token, string $type = 'ACCESS'): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }
        [$headerB64, $payloadB64, $sigB64] = $parts;

        $expected = $this->b64(hash_hmac('sha256', "$headerB64.$payloadB64", $this->secret($type), true));
        if (! hash_equals($expected, $sigB64)) {
            return null;
        }

        $payload = json_decode($this->unb64($payloadB64) ?: '', true);
        if (! is_array($payload)) {
            return null;
        }
        if (isset($payload['exp']) && $payload['exp'] < time()) {
            return null;
        }

        return $payload;
    }

    /** Tandai token sebagai dicabut sampai waktu kedaluwarsanya. */
    public function revoke(string $token, string $type = 'ACCESS'): void
    {
        if ($token === '') {
            return;
        }

        $ttl = ($this->expFromToken($token) ?? time() + ($type === 'REFRESH' ? self::REFRESH_TTL : self::ACCESS_TTL)) - time();

        Cache::put($this->revokedKey($token, $type), true, max(1, $ttl));
    }

    /** Apakah token pernah dicabut (logout) dan masih dalam masa terlarang? */
    public function isRevoked(string $token, string $type = 'ACCESS'): bool
    {
        return $token !== '' && Cache::has($this->revokedKey($token, $type));
    }

    private function revokedKey(string $token, string $type): string
    {
        return 'jwt_revoked:'.$type.':'.hash('sha256', $token);
    }

    /** Baca exp tanpa memverifikasi tanda tangan; cukup untuk umur denylist. */
    private function expFromToken(string $token): ?int
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }

        $payload = json_decode($this->unb64($parts[1]) ?: '', true);

        return is_array($payload) && isset($payload['exp']) ? (int) $payload['exp'] : null;
    }

    private function secret(string $type): string
    {
        $secret = $type === 'REFRESH'
            ? config('app.jwt_refresh_secret')
            : config('app.jwt_secret');
        if (! $secret) {
            throw new \RuntimeException('JWT secret belum dikonfigurasi');
        }

        return $secret;
    }

    private function b64(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private function unb64(string $data): string|false
    {
        return base64_decode(strtr($data, '-_', '+/'));
    }
}
