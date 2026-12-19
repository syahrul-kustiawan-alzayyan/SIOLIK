<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
|--------------------------------------------------------------------------
| Jadwalkan tugas latar (pengganti node-cron di apps/api NestJS)
|--------------------------------------------------------------------------
|
| Rekonsiliasi periode per-periode setiap hari 00.20 WIB (00.20 UTC = 07.20
| WIB; NestJS menjadwalkannya 00.20 Asia/Jakarta — di sini disamakan dengan
| menjadwalkan 00.20 zona Jakarta melalui timezone scheduler).
|
*/

Schedule::command('siolik:periode-sync')
    ->dailyAt('00:20')
    ->timezone('Asia/Jakarta')
    ->withoutOverlapping();

// Setiap hari 08:00 WIB: ingatkan koordinator untuk pengajuan besok yang
// belum diproses (pengganti cron di bookings-reminder.service.ts).
Schedule::command('siolik:bookings-reminder')
    ->dailyAt('08:00')
    ->timezone('Asia/Jakarta')
    ->withoutOverlapping();
