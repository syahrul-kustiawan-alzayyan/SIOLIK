<?php

namespace App\Console\Commands;

use App\Services\UsersPeriodeSyncService;
use Illuminate\Console\Command;

/**
 * Port dari cron "20 0 * * *" (Asia/Jakarta) pada
 * apps/api/src/users/users-periode-sync.service.ts: rekonsiliasi menyeluruh
 * semua periode. Penjadwalan rutin didaftarkan terpisah (lead), perintah ini
 * hanya mengeksekusi sinkronisasi sekali jalan.
 */
class PeriodeSyncCommand extends Command
{
    protected $signature = 'siolik:periode-sync';

    protected $description = 'Rekonsiliasi semua periode: nonaktifkan/aktifkan kembali akun per-periode sesuai status periode';

    public function handle(UsersPeriodeSyncService $usersSync): int
    {
        $hasil = $usersSync->sinkronSemuaPeriode('cron');
        $this->info("Rekonsiliasi periode selesai: {$hasil['nonaktif']} akun dinonaktifkan, {$hasil['aktif']} akun diaktifkan kembali.");
        return self::SUCCESS;
    }
}