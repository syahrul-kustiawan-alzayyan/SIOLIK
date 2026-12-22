<?php

namespace App\Http\Controllers;

use App\Exceptions\ApiException;
use App\Services\AuthService;
use App\Services\JwtService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Port dari apps/api/src/auth/auth.controller.ts: cookie httpOnly
 * `access_token` (15 menit) dan `refresh_token` (7 hari, path /),
 * plus pembatasan 5 percobaan masuk per 15 menit per IP+email.
 */
class AuthController extends Controller
{
    private const WINDOW_SECONDS = 15 * 60;

    private const MAX_ATTEMPTS = 5;

    /** Batas kegagalan lintas-email dari satu IP (mencegah credential stuffing). */
    private const MAX_IP_FAILURES = 10;

    public function __construct(
        private AuthService $auth,
        private JwtService $jwt,
    ) {}

    /** Cookie httpOnly ala Express: sameSite lax, secure hanya di produksi. */
    private function makeCookie(string $name, string $value, int $maxAgeSeconds, string $path = '/'): Cookie
    {
        return new Cookie(
            name: $name,
            value: $value,
            expire: $maxAgeSeconds > 0 ? time() + $maxAgeSeconds : 1,
            path: $path,
            domain: null,
            secure: app()->environment('production'),
            httpOnly: true,
            raw: false,
            sameSite: 'lax',
        );
    }

    private function guardAttempts(string $key): void
    {
        $entry = Cache::get('login_attempts:'.$key);
        $now = time();
        if (! $entry || $now - $entry['first'] > self::WINDOW_SECONDS) {
            Cache::put('login_attempts:'.$key, ['count' => 1, 'first' => $now], self::WINDOW_SECONDS);

            return;
        }
        $entry['count'] += 1;
        if ($entry['count'] > self::MAX_ATTEMPTS) {
            throw new ApiException('Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.', 429);
        }
        Cache::put('login_attempts:'.$key, $entry, self::WINDOW_SECONDS);
    }

    private function clearAttempts(string $key): void
    {
        Cache::forget('login_attempts:'.$key);
    }

    /**
     * Hitung kegagalan login per IP apa pun email yang dicoba. Pemakaian banyak
     * akun berbeda dari satu jaringan tetap terkena batas ini.
     */
    private function guardIpFailures(string $ip): void
    {
        $key = 'login_ip_failures:'.$ip;
        $entry = Cache::get($key);
        $now = time();

        if (! $entry || $now - $entry['first'] > self::WINDOW_SECONDS) {
            Cache::put($key, ['count' => 1, 'first' => $now], self::WINDOW_SECONDS);

            return;
        }

        $entry['count'] += 1;
        if ($entry['count'] > self::MAX_IP_FAILURES) {
            throw new ApiException('Terlalu banyak percobaan masuk dari jaringan ini. Coba lagi dalam 15 menit.', 429);
        }

        Cache::put($key, $entry, self::WINDOW_SECONDS);
    }

    private function clearIpFailures(string $ip): void
    {
        Cache::forget('login_ip_failures:'.$ip);
    }

    public function login(Request $request)
    {
        $data = $request->validate(
            [
                'email' => ['required', 'string', 'regex:/^[^\s@]+(@[^\s@]+)?$/'],
                'password' => ['required', 'string', 'min:6'],
            ],
            [
                'email.required' => 'Email atau username wajib diisi',
                'email.regex' => 'Email atau username tidak valid',
                'password.required' => 'Kata sandi wajib diisi',
                'password.min' => 'Kata sandi minimal 6 karakter',
            ],
        );

        $ip = $request->ip() ?: 'unknown';
        $key = $ip.'|'.strtolower((string) $data['email']);
        $this->guardAttempts($key);

        try {
            $result = $this->auth->login($data['email'], $data['password']);
        } catch (ApiException $e) {
            $this->guardIpFailures($ip);

            throw $e;
        }

        $this->clearAttempts($key);
        $this->clearIpFailures($ip);

        $response = response()->json(['user' => $result['user']]);
        $response->headers->setCookie($this->makeCookie('access_token', $result['accessToken'], 15 * 60));
        $response->headers->setCookie($this->makeCookie('refresh_token', $result['refreshToken'], 7 * 24 * 60 * 60, '/'));

        return $response;
    }

    public function refresh(Request $request)
    {
        $rt = $request->cookie('refresh_token');
        if (! $rt) {
            throw ApiException::unauthorized('Sesi tidak ditemukan');
        }
        if ($this->jwt->isRevoked($rt, 'REFRESH')) {
            throw ApiException::unauthorized('Sesi telah diakhiri, silakan masuk kembali');
        }
        $payload = $this->jwt->verify($rt, 'REFRESH');
        if (! $payload) {
            throw ApiException::unauthorized('Sesi kedaluwarsa');
        }
        $accessToken = $this->auth->refreshUser($payload['sub']);
        $response = response()->json(['ok' => true]);
        $response->headers->setCookie($this->makeCookie('access_token', $accessToken, 15 * 60));

        return $response;
    }

    public function logout(Request $request)
    {
        // Cabut token yang masih dipegang klien agar tidak bisa dipakai ulang
        // sampai waktu kedaluwarsanya, bukan sekadar menghapus cookie.
        $accessToken = $request->cookie('access_token');
        $refreshToken = $request->cookie('refresh_token');
        if ($accessToken) {
            $this->jwt->revoke($accessToken, 'ACCESS');
        }
        if ($refreshToken) {
            $this->jwt->revoke($refreshToken, 'REFRESH');
        }

        $response = response()->json(['ok' => true]);
        $response->headers->setCookie($this->makeCookie('access_token', '', -3600));
        $response->headers->setCookie($this->makeCookie('refresh_token', '', -3600, '/'));

        return $response;
    }

    public function me(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return ['user' => $this->auth->me($actor['sub'])];
    }

    public function profile(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->auth->profile($actor['sub']);
    }

    public function updateProfile(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return ['user' => $this->auth->updateProfile($actor['sub'], $request->all())];
    }

    public function changePassword(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->auth->changePassword($actor['sub'], $request->input('currentPassword'), $request->input('newPassword'));
    }
}
