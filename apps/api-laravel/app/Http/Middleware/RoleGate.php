<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiException;
use Illuminate\Http\Request;

/**
 * Pembatas peran berdasarkan parameter rute `roles` (daftar koma).
 * Harus dijalankan setelah AuthenticateJwt.
 *
 * Catatan: Laravel memecah parameter middleware pada tanda koma, sehingga
 * `roles:A,B,C` diterima sebagai tiga argumen variadic — semua digabung
 * kembali di sini.
 */
class RoleGate
{
    public function handle(Request $request, \Closure $next, string ...$roles)
    {
        $user = $request->attributes->get('authUser');

        $allowed = [];
        foreach ($roles as $group) {
            foreach (explode(',', $group) as $part) {
                $part = trim($part);
                if ($part !== '') {
                    $allowed[] = $part;
                }
            }
        }

        if ($user && !in_array($user['role'], $allowed, true)) {
            throw ApiException::forbidden();
        }
        return $next($request);
    }
}
