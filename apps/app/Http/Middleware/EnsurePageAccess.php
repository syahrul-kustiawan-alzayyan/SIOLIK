<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Melindungi halaman web di sisi server berdasarkan cookie JWT sebelum React
 * sempat dimuat. Otorisasi data tetap ditegakkan API lewat AuthenticateJwt +
 * RoleGate di routes/api.php.
 */
class EnsurePageAccess
{
    /** Halaman yang boleh dibuka tanpa sesi. */
    private const PUBLIC_PATHS = ['/', '/login', '/attendance/validate', '/informasi'];

    /**
     * Peran yang diizinkan per prefix halaman, diperiksa berurutan sehingga
     * prefix yang lebih spesifik (mis. /attendance/admin) harus didahulukan.
     *
     * @var array<string, list<string>>
     */
    private const ROLE_RULES = [
        '/koordinator' => ['ADMIN_SYSTEM', 'COORDINATOR'],
        '/schedules' => ['ADMIN_SYSTEM', 'COORDINATOR', 'INSTRUKTUR', 'KAPRODI', 'DEKAN'],
        '/courses' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'DEKAN'],
        '/attendance/admin' => ['ADMIN_SYSTEM'],
        '/attendance' => ['ADMIN_SYSTEM', 'INSTRUKTUR', 'KAPRODI'],
        '/dekan/attendance' => ['ADMIN_SYSTEM', 'DEKAN'],
        '/dekan/dashboard' => ['ADMIN_SYSTEM', 'DEKAN'],
        '/instruktur/matakuliah' => ['INSTRUKTUR'],
        '/instruktur' => ['INSTRUKTUR'],
        '/bookings' => ['ADMIN_SYSTEM', 'COORDINATOR', 'INSTRUKTUR', 'DEKAN'],
        '/issues' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'DEKAN'],
        '/dashboard' => ['ADMIN_SYSTEM', 'COORDINATOR', 'DEKAN'],
        '/staff' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'DEKAN'],
        '/dosen' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'DEKAN'],
        '/users' => ['ADMIN_SYSTEM'],
        '/periode' => ['ADMIN_SYSTEM'],
        '/konten' => ['ADMIN_SYSTEM', 'COORDINATOR'],
        '/pengaturan' => ['ADMIN_SYSTEM'],
        '/audit' => ['ADMIN_SYSTEM'],
        '/labs' => ['ADMIN_SYSTEM', 'COORDINATOR', 'DEKAN'],
        '/inventory' => ['ADMIN_SYSTEM', 'COORDINATOR', 'INSTRUKTUR', 'DEKAN'],
        '/reports' => ['ADMIN_SYSTEM'],
        '/prodi' => ['ADMIN_SYSTEM'],
        '/kaprodi' => ['ADMIN_SYSTEM', 'KAPRODI'],
        '/program' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI'],
        '/recruitment' => ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI'],
        '/insentif' => ['ADMIN_SYSTEM', 'KAPRODI'],
        '/notifications' => ['ADMIN_SYSTEM', 'COORDINATOR', 'INSTRUKTUR', 'KAPRODI'],
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $path = '/'.ltrim($request->path(), '/');

        foreach (self::PUBLIC_PATHS as $publicPath) {
            if ($path === $publicPath || str_starts_with($path, $publicPath.'/')) {
                return $next($request);
            }
        }

        $access = $request->cookie('access_token');
        $refresh = $request->cookie('refresh_token');

        if (! $access && ! $refresh) {
            return redirect('/login?next='.urlencode($path));
        }

        $role = $this->roleFromToken($access);

        if ($role !== null) {
            foreach (self::ROLE_RULES as $prefix => $allowed) {
                if ($path === $prefix || str_starts_with($path, $prefix.'/')) {
                    if (! in_array($role, $allowed, true)) {
                        return redirect($this->homeFor($role).'?denied=1');
                    }

                    break;
                }
            }
        }

        return $next($request);
    }

    /**
     * Membaca klaim `role` dari payload JWT tanpa verifikasi tanda tangan;
     * cukup untuk mengarahkan halaman, verifikasi penuh tetap di API.
     */
    private function roleFromToken(?string $token): ?string
    {
        if (! $token) {
            return null;
        }

        $parts = explode('.', $token);
        if (count($parts) < 2 || $parts[1] === '') {
            return null;
        }

        $payloadJson = base64_decode(strtr($parts[1], '-_', '+/'), true);
        if ($payloadJson === false) {
            return null;
        }

        $payload = json_decode($payloadJson, true);

        return is_array($payload) && is_string($payload['role'] ?? null) ? $payload['role'] : null;
    }

    private function homeFor(string $role): string
    {
        return match ($role) {
            'INSTRUKTUR' => '/instruktur',
            'KAPRODI' => '/kaprodi',
            'DEKAN' => '/dekan/dashboard',
            default => '/dashboard',
        };
    }
}
