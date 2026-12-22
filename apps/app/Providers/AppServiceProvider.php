<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use RuntimeException;

class AppServiceProvider extends ServiceProvider
{
    private const PLACEHOLDER_SECRETS = [
        'ganti-dengan-rahasia-acak-minimal-32-karakter',
        'ganti-dengan-rahasia-refresh-acak-minimal-32-karakter',
    ];

    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Jangan umumkan versi PHP ke publik.
        ini_set('expose_php', 'Off');

        $this->ensureJwtSecretsAreSafe();
    }

    /**
     * Menolak jalan di produksi bila JWT secret masih placeholder atau terlalu
     * pendek. Di lingkungan lain tidak digagalkan agar pengembangan tidak
     * terhenti, tetapi nilai default harus diganti sebelum deploy.
     */
    private function ensureJwtSecretsAreSafe(): void
    {
        $secrets = [
            'JWT_SECRET' => (string) config('app.jwt_secret'),
            'JWT_REFRESH_SECRET' => (string) config('app.jwt_refresh_secret'),
        ];

        $unsafe = [];
        foreach ($secrets as $name => $secret) {
            if ($secret === '' || mb_strlen($secret) < 32 || in_array($secret, self::PLACEHOLDER_SECRETS, true)) {
                $unsafe[] = $name;
            }
        }

        if ($unsafe === []) {
            return;
        }

        $message = 'JWT secret belum aman untuk dipakai: '.implode(', ', $unsafe)
            .'. Isi dengan nilai acak minimal 32 karakter (php -r "echo bin2hex(random_bytes(32));").';

        if (app()->environment('production')) {
            throw new RuntimeException($message);
        }
    }
}
