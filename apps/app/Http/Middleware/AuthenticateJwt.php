<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\JwtService;
use App\Support\UserScope;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Verifikasi JWT access token + cek ulang status pengguna ke database.
 * Dengan begitu akun yang dinonaktifkan langsung kehilangan akses, dan
 * perubahan peran berlaku tanpa menunggu token kedaluwarsa.
 */
class AuthenticateJwt
{
    public function __construct(private JwtService $jwt) {}

    public function handle(Request $request, \Closure $next): Response
    {
        $token = $request->cookie('access_token');
        if (! $token) {
            return $this->jsonError('Silakan masuk terlebih dahulu', 401);
        }

        // Token yang sudah di-logout tidak berlaku walau belum kedaluwarsa.
        if ($this->jwt->isRevoked($token, 'ACCESS')) {
            return $this->jsonError('Sesi telah diakhiri, silakan masuk kembali', 401);
        }

        $payload = $this->jwt->verify($token, 'ACCESS');
        if (! $payload) {
            return $this->jsonError('Sesi kedaluwarsa, silakan masuk kembali', 401);
        }

        $user = User::query()
            ->where('id', $payload['sub'] ?? null)
            ->with('periode:id,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->first();

        if (! $user || $user->deletedAt || $user->status !== 'ACTIVE') {
            return $this->jsonError('Akun tidak aktif', 401);
        }

        // Akun per-periode langsung kehilangan akses saat periodenya berakhir.
        if (! UserScope::isPeriodeAkunAktif($user)) {
            $user->forceFill([
                'status' => 'INACTIVE',
                'periodeNonaktifAt' => now(),
            ])->save();

            return $this->jsonError('Periode akun Anda telah berakhir. Hubungi admin sistem.', 401);
        }

        $request->attributes->set('authUser', [
            'sub' => $user->id,
            'nama' => $user->nama,
            'email' => $user->email,
            'role' => $user->role,
            'subRoles' => $user->subRoles,
            'prodiId' => $user->prodiId,
        ]);

        return $next($request);
    }

    private function jsonError(string $message, int $status): Response
    {
        return response()->json(['message' => $message, 'statusCode' => $status], $status);
    }
}
