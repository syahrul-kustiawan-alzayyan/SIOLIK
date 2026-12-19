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
    public const PERMANENT_ROLES = ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI'];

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
     * kalender Jakarta hari ini belum melewati tanggal selesai.
     */
    public static function periodeBerjalan(?object $periode): bool
    {
        if (!$periode) {
            return false;
        }
        $deletedAt = $periode->deletedAt ?? ($periode['deletedAt'] ?? null);
        if ($deletedAt) {
            return false;
        }
        $status = $periode->status ?? ($periode['status'] ?? null);
        if ($status !== 'AKTIF') {
            return false;
        }
        $tanggalSelesai = $periode->tanggalSelesai ?? ($periode['tanggalSelesai'] ?? null);
        if (!$tanggalSelesai) {
            return true;
        }
        if ($tanggalSelesai instanceof \DateTimeInterface) {
            $end = \DateTimeImmutable::createFromInterface($tanggalSelesai);
        } else {
            $end = new \DateTimeImmutable((string) $tanggalSelesai, new \DateTimeZone('UTC'));
        }
        // Batas akhir dihitung sampai akhir hari kalender tanggal selesai,
        // sehingga periode yang selesai hari ini masih dianggap berjalan.
        $batas = $end->modify('+1 day');
        return $batas > new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
    }

    /** Apakah akun boleh dipakai berdasarkan periodenya? */
    public static function isPeriodeAkunAktif(object $user): bool
    {
        $terikatPeriode = ($user->scope ?? null) === 'PER_PERIODE' || self::isPerPeriodeRole($user->role ?? null);
        if (!$terikatPeriode) {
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
