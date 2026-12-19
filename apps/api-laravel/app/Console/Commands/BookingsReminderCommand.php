<?php

namespace App\Console\Commands;

use App\Services\BookingsReminderService;
use Illuminate\Console\Command;

/**
 * Pengingat pengajuan peminjaman H-1 yang belum diproses.
 *
 * Port dari cron "0 8 * * *" (Asia/Jakarta) di
 * apps/api/src/bookings/bookings-reminder.service.ts.
 * Penjadwalan harian (schedule) diatur terpisah oleh lead.
 */
class BookingsReminderCommand extends Command
{
    protected $signature = 'siolik:bookings-reminder';

    protected $description = 'Kirim pengingat (H-1) kepada koordinator untuk pengajuan peminjaman besok yang belum diproses';

    public function handle(BookingsReminderService $service): int
    {
        $count = $service->remindPendingBookings();

        if ($count === 0) {
            $this->info('Tidak ada pengajuan peminjaman H-1 yang belum diproses.');
        } else {
            $this->info("Mengirim pengingat untuk {$count} pengajuan peminjaman belum diproses (H-1).");
        }

        return self::SUCCESS;
    }
}