<?php

namespace App\Support;

use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon as CarbonSupport;

/**
 * Semua tanggal operasional lab memakai zona waktu Asia/Jakarta.
 * Tanggal "hari" disimpan sebagai UTC tengah malam yang mewakili tanggal
 * kalender Jakarta, sehingga perbandingan tanggal tidak bergantung pada
 * timezone server.
 */
class Time
{
    public const TZ = 'Asia/Jakarta';

    /** Urutan hari dimulai Minggu (0) sampai Sabtu (6). */
    public const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

    /**
     * Ambil komponen tanggal/jam zona Jakarta dari input apa pun.
     * @return array{year:int, month:int, day:int, hour:int, minute:int, weekday:int, minutes:int}
     */
    public static function jakartaParts(?\DateTimeInterface $input = null): array
    {
        $d = $input ? CarbonImmutable::instance($input) : CarbonImmutable::now();
        $j = $d->utc()->timezone(self::TZ);
        // format('N'): 1=Senin … 7=Minggu → dipetakan 0=Minggu … 6=Sabtu.
        $iso = (int) $j->format('N');
        $weekday = $iso === 7 ? 0 : $iso;
        return [
            'year' => (int) $j->year,
            'month' => (int) $j->month,
            'day' => (int) $j->day,
            'hour' => (int) $j->hour === 24 ? 0 : (int) $j->hour,
            'minute' => (int) $j->minute,
            'weekday' => $weekday,
            'minutes' => (int) $j->hour * 60 + (int) $j->minute,
        ];
    }

    /**
     * UTC tengah malam yang mewakili tanggal kalender Jakarta.
     *
     * String berawalan `YYYY-MM-DD` dianggap tanggal kalender Jakarta apa
     * adanya (meniru regex di time.ts). Input lain dikonversi lewat zona
     * Asia/Jakarta. Input tidak valid melempar \InvalidArgumentException.
     */
    public static function startOfJakartaDay($input = null): \DateTime
    {
        if ($input === null) {
            $input = new \DateTime();
        }
        if (is_string($input) && preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $input, $m)) {
            return new \DateTime("{$m[1]}-{$m[2]}-{$m[3]} 00:00:00", new \DateTimeZone('UTC'));
        }
        if ($input instanceof \DateTimeInterface) {
            $input = \DateTime::createFromInterface($input);
        }
        if (is_string($input)) {
            try {
                $input = new \DateTime($input);
            } catch (\Exception $e) {
                throw new \InvalidArgumentException('Tanggal tidak valid', 0, $e);
            }
        }
        $p = self::jakartaParts(CarbonImmutable::instance($input));
        return new \DateTime(
            sprintf('%04d-%02d-%02d 00:00:00', $p['year'], $p['month'], $p['day']),
            new \DateTimeZone('UTC')
        );
    }

    /** Tambah N hari (UTC). */
    public static function addDays(\DateTime $d, int $n): \DateTime
    {
        $copy = clone $d;
        $copy->modify('+' . $n . ' day');
        return $copy;
    }

    /** Hari ini, sebagai UTC tengah malam zona Jakarta. */
    public static function todayJakarta(): \DateTime
    {
        return self::startOfJakartaDay(new \DateTime());
    }

    /** Nomor hari (0=Minggu … 6=Sabtu) zona Jakarta. */
    public static function dayOfWeekJakarta(\DateTime $d): int
    {
        return self::jakartaParts(CarbonImmutable::instance($d))['weekday'];
    }

    /** Rentang [awal, akhir) untuk query tanggal tersimpan. */
    public static function jakartaDayRange($input): array
    {
        $start = self::startOfJakartaDay($input);
        return ['gte' => $start, 'lt' => self::addDays($start, 1)];
    }

    /** Konversi "H:M" menjadi jumlah menit sejak tengah malam. */
    public static function parseTimeToMinutes(string $t): int
    {
        $parts = explode(':', $t ?: '0:0');
        $h = (int) ($parts[0] ?? 0);
        $m = (int) ($parts[1] ?? 0);
        return $h * 60 + $m;
    }

    /** Nama hari dari nomor (0=Minggu). */
    public static function dayName(int $hari): string
    {
        return self::DAY_NAMES[$hari] ?? '';
    }

    /** Format ISO tanggal pendek dari tanggal UTC Jakarta. */
    public static function isoDate(\DateTime $d): string
    {
        return CarbonImmutable::instance($d)->utc()->toDateString();
    }
}
