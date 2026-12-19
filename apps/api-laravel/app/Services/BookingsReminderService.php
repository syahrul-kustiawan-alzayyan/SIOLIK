<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\User;
use App\Support\Time;

/**
 * Port dari apps/api/src/bookings/bookings-reminder.service.ts.
 *
 * Di NestJS logic ini berjalan via node-cron setiap hari 08:00 WIB.
 * Di Laravel diekspos sebagai command `siolik:bookings-reminder`
 * (penjadwalan cron diatur terpisah di lead, tidak didaftarkan di sini).
 */
class BookingsReminderService
{
    public function __construct(private NotificationsService $notif)
    {
    }

    /**
     * Ingatkan koordinator untuk pengajuan besok yang belum diproses.
     *
     * @return int jumlah pengajuan H-1 yang belum diproses
     */
    public function remindPendingBookings(): int
    {
        $tomorrow = Time::addDays(Time::todayJakarta(), 1);
        $dayAfter = Time::addDays($tomorrow, 1);

        $pending = Booking::query()
            ->where('status', 'DIAJUKAN')
            ->where('tanggal', '>=', $tomorrow)
            ->where('tanggal', '<', $dayAfter)
            ->whereNull('deletedAt')
            ->get();

        if ($pending->isEmpty()) {
            return 0;
        }

        $coords = User::query()
            ->whereIn('role', ['COORDINATOR', 'ADMIN_SYSTEM'])
            ->where('status', 'ACTIVE')
            ->whereNull('deletedAt')
            ->get();

        foreach ($coords as $c) {
            $this->notif->create(
                $c->id,
                'PENGINGAT_PEMINJAMAN',
                $pending->count() . ' pengajuan peminjaman belum diproses (H-1)',
            );
        }

        return $pending->count();
    }
}