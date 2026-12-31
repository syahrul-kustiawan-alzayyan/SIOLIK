<?php

namespace App\Support;

/**
 * Kelompok pengguna (user scope).
 *
 * - TETAP: admin sistem, koordinator, kaprodi. Tidak terikat periode.
 * - PER_PERIODE: instruktur. Terikat periode; akun dinonaktifkan otomatis
 *   ketika periodenya berakhir.
 */
class UserScope
{
    /** Peran pengguna yang terikat periode. */
    public const PER_PERIODE_ROLES = ['INSTRUKTUR'];

    /** Peran pengguna tetap (tidak terikat periode). */
    public const PERMANENT_ROLES = ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'DEKAN'];

    /** Tentukan kelompok pengguna dari peran utamanya. */
    public static function scopeFromRole(?string $role): string
    {
        return in_array($role ?? '', self::PER_PERIODE_ROLES, true) ? 'PER_PERIODE' : 'TETAP';
    }

    public static function isPerPeriodeRole(?string $role): bool
    {
        return self::scopeFromRole($role) === 'PER_PERIODE';
    }

    /**
     * Periode dianggap masih berjalan bila statusnya AKTIF dan tanggal
     * kalender Jakarta hari ini berada di antara tanggal mulai dan tanggal
     * selesai (keduanya inklusif).
     */
    public static function periodeBerjalan(?object $periode, ?\DateTimeInterface $now = null): bool
    {
        if (! $periode) {
            return false;
        }
        $deletedAt = $periode->deletedAt ?? null;
        if ($deletedAt) {
            return false;
        }
        $status = $periode->status ?? null;
        if ($status !== 'AKTIF') {
            return false;
        }
        $tanggalMulai = $periode->tanggalMulai ?? null;
        $tanggalSelesai = $periode->tanggalSelesai ?? null;
        if (! $tanggalMulai || ! $tanggalSelesai) {
            return false;
        }
        try {
            $mulai = Time::startOfJakartaDay($tanggalMulai);
            $selesai = Time::startOfJakartaDay($tanggalSelesai);
        } catch (\Throwable) {
            return false;
        }
        $hariIni = $now
            ? Time::startOfJakartaDay($now)
            : Time::todayJakarta();

        return $hariIni >= $mulai && $hariIni <= $selesai;
    }

    /** Apakah akun boleh dipakai berdasarkan periodenya? */
    public static function isPeriodeAkunAktif(object $user): bool
    {
        $terikatPeriode = ($user->scope ?? null) === 'PER_PERIODE' || self::isPerPeriodeRole($user->role ?? null);
        if (! $terikatPeriode) {
            return true;
        }

        return self::periodeBerjalan($user->periode ?? null);
    }

    /** Label kelompok pengguna untuk tampilan. */
    public const SCOPE_LABEL = [
        'TETAP' => 'Pengguna tetap',
        'PER_PERIODE' => 'Pengguna periode',
    ];
}
