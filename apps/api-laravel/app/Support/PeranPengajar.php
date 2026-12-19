<?php

namespace App\Support;

/** Peran pengajar efektif dari peran utama akun. Dosen/asisten bukan akun. */
class PeranPengajar
{
    /**
     * Instruktur dan asisten dosen kini memakai `role` langsung; akun lama
     * menyimpan penandanya di `subRoles`. `role` diperiksa lebih dulu.
     *
     * @return "INSTRUKTUR"|null
     */
    public static function peran(?object $user): ?string
    {
        $role = $user->role ?? null;
        $subRoles = $user->subRoles ?? null;
        if ($role === 'INSTRUKTUR') {
            return 'INSTRUKTUR';
        }
        if (is_array($subRoles) && in_array('INSTRUKTUR', $subRoles, true)) {
            return 'INSTRUKTUR';
        }
        return null;
    }
}
