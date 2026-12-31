<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Header keamanan dasar untuk semua respons web dan API.
 *
 * CSP di produksi dibuat ketat (hanya aset same-origin). Di lingkungan non-
 * produksi,Vite dev server memerlukan script inline dan koneksi WebSocket,
 * jadi sumber lokalnya diizinkan tanpa melemahkan produksi.
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        // PHP dapat menyisipkan X-Powered-By sendiri; buang sebelum respons dikirim.
        header_remove('X-Powered-By');

        $response = $next($request);

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
        $response->headers->set('Content-Security-Policy', $this->csp());
        $response->headers->remove('X-Powered-By');

        return $response;
    }

    private function csp(): string
    {
        if (app()->environment('production')) {
            return "default-src 'self'; "
                ."script-src 'self'; "
                ."style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                ."img-src 'self' data: blob:; "
                ."font-src 'self' data: https://fonts.gstatic.com; "
                ."connect-src 'self'; "
                ."frame-ancestors 'none'; "
                ."base-uri 'self'; "
                ."form-action 'self'; "
                .'object-src \'none\'';
        }

        // Dev: izinkan Vite/HMR (script inline + websocket) tanpa membuka origin asing.
        // Port Vite harus eksplisit; Vite diarahkan ke 127.0.0.1 lewat vite.config.js
        // karena host IPv6 literal bermasalah di beberapa implementasi CSP.
        $vite = 'http://localhost:5173 http://127.0.0.1:5173';

        return "default-src 'self'; "
            ."script-src 'self' 'unsafe-inline' 'unsafe-eval' {$vite}; "
            ."style-src 'self' 'unsafe-inline' {$vite} https://fonts.googleapis.com; "
            ."img-src 'self' data: blob:; "
            ."font-src 'self' data: https://fonts.gstatic.com; "
            ."connect-src 'self' ws: wss: {$vite}; "
            ."frame-ancestors 'none'; "
            ."base-uri 'self'; "
            ."form-action 'self'; "
            .'object-src \'none\'';
    }
}
