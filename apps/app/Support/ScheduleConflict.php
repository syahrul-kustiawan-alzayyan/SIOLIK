<?php

namespace App\Support;

use App\Models\Booking;
use App\Models\Schedule;

/**
 * Cek bentrok jadwal pada satu lab: sesi praktikum lain dan peminjaman yang
 * sudah disetujui pada hari & jam yang sama di rentang tanggal yang beririsan.
 */
class ScheduleConflict
{
    public static function timeToMin(string $t): int
    {
        return Time::parseTimeToMinutes($t);
    }

    public static function daysOverlap(\DateTimeInterface $aStart, \DateTimeInterface $aEnd, \DateTimeInterface $bStart, \DateTimeInterface $bEnd): bool
    {
        return $aStart <= $bEnd && $aEnd >= $bStart;
    }

    public static function timeOverlap(string $aStart, string $aEnd, string $bStart, string $bEnd): bool
    {
        return self::timeToMin($aStart) < self::timeToMin($bEnd) && self::timeToMin($aEnd) > self::timeToMin($bStart);
    }

    /**
     * @return array{conflict:bool, type?:string, item?:\Illuminate\Database\Eloquent\Model}
     */
    public static function findScheduleConflict(array $params): array
    {
        $labId = $params['labId'];
        $hari = $params['hari'];
        $jamMulai = $params['jamMulai'];
        $jamSelesai = $params['jamSelesai'];
        $tanggalMulai = $params['tanggalMulai'];
        $tanggalSelesai = $params['tanggalSelesai'];
        $excludeId = $params['excludeId'] ?? null;

        $q = Schedule::query()
            ->where('labId', $labId)
            ->where('hari', $hari)
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF');
        if ($excludeId) {
            $q->where('id', '!=', $excludeId);
        }
        $existing = $q->get();
        foreach ($existing as $s) {
            if (
                self::daysOverlap($s->tanggalMulai, $s->tanggalSelesai, $tanggalMulai, $tanggalSelesai) &&
                self::timeOverlap($s->jamMulai, $s->jamSelesai, $jamMulai, $jamSelesai)
            ) {
                return ['conflict' => true, 'type' => 'jadwal', 'item' => $s];
            }
        }

        $mulaiDay = Time::startOfJakartaDay($tanggalMulai);
        $selesaiDay = Time::startOfJakartaDay($tanggalSelesai);

        $bookings = Booking::query()
            ->where('labId', $labId)
            ->where('status', 'DISETUJUI')
            ->whereNull('deletedAt')
            ->get();

        foreach ($bookings as $b) {
            $bDate = Time::startOfJakartaDay($b->tanggal);
            if (Time::dayOfWeekJakarta($bDate) !== (int) $hari) {
                continue;
            }
            if ($bDate < $mulaiDay || $bDate > $selesaiDay) {
                continue;
            }
            if (self::timeOverlap($b->jamMulai, $b->jamSelesai, $jamMulai, $jamSelesai)) {
                return ['conflict' => true, 'type' => 'peminjaman', 'item' => $b];
            }
        }

        return ['conflict' => false];
    }
}
