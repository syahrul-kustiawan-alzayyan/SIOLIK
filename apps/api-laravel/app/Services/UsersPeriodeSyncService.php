<?php

namespace App\Services;

use App\Models\Periode;
use App\Models\User;
use App\Support\UserScope;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Port dari apps/api/src/users/users-periode-sync.service.ts.
 *
 * Menjaga agar akun berkelompok PER_PERIODE (instruktur & asisten dosen)
 * otomatis nonaktif ketika periodenya berakhir, dan aktif kembali bila
 * periode diperpanjang atau diaktifkan ulang.
 *
 * Dipicu dari tiga tempat:
 *  1. saat periode diubah status / tanggal / dihapus (PeriodeService),
 *  2. perintah terjadwal `siolik:periode-sync` (rekonsiliasi menyeluruh), dan
 *  3. sekali saat daftar pengguna dibuka (throttle 5 detik).
 *
 * Akun yang dinonaktifkan otomatis TIDAK dihapus (deletedAt tetap null)
 * supaya tetap terlihat di daftar pengguna sebagai "nonaktif - periode berakhir".
 */
class UsersPeriodeSyncService
{
    /** Kunci throttle rekonsiliasi ringan (sinkronOtomatis). */
    private const THROTTLE_KEY = 'users-periode-sync:last-auto-sync';

    /** Rekonsiliasi satu periode (dipanggil setelah periode diubah). */
    public function sinkronPeriode(string $periodeId, string $pemicu = 'perubahan-periode'): array
    {
        $periode = Periode::query()->find($periodeId);
        if (! $periode) {
            return ['nonaktif' => 0, 'aktif' => 0];
        }

        return $this->terapkanPeriode($periode, $pemicu);
    }

    /**
     * Rekonsiliasi ringan saat daftar pengguna dibuka, dibatasi sekali per
     * beberapa detik agar status akun per-periode selalu sesuai periode
     * berjalan tanpa membebani database pada setiap permintaan.
     */
    public function sinkronOtomatis(): ?array
    {
        $sekarangMs = (int) round(microtime(true) * 1000);
        $terakhir = Cache::get(self::THROTTLE_KEY);
        if ($terakhir !== null && ($sekarangMs - (int) $terakhir) < 5000) {
            return null;
        }
        Cache::put(self::THROTTLE_KEY, $sekarangMs, 60);

        return $this->sinkronSemuaPeriode('daftar-pengguna');
    }

    /** Rekonsiliasi semua periode yang belum dihapus. */
    public function sinkronSemuaPeriode(string $pemicu = 'manual'): array
    {
        $this->reconcileScope();
        $periodes = Periode::query()->whereNull('deletedAt')->get();
        $nonaktif = 0;
        $aktif = 0;
        foreach ($periodes as $periode) {
            $hasil = $this->terapkanPeriode($periode, $pemicu);
            $nonaktif += $hasil['nonaktif'];
            $aktif += $hasil['aktif'];
        }

        // Akun per-periode yang periodenya sudah dihapus atau tidak lagi berjalan
        // juga harus nonaktif meski periodenya tidak lagi ada pada daftar di atas.
        $masihAktif = User::query()
            ->where('scope', 'PER_PERIODE')
            ->where('status', 'ACTIVE')
            ->whereNull('deletedAt')
            ->with('periode:id,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->get();
        $idsSudah = $periodes->pluck('id')->all();
        $perluNonaktif = $masihAktif->filter(function (User $u) use ($idsSudah) {
            $yatim = ! $u->periode || ! UserScope::periodeBerjalan($u->periode);
            if (! $yatim) {
                return false;
            }

            // Hindari penghitungan ganda dengan periode yang sudah diproses di atas.
            return ! $u->periodeId || ! in_array($u->periodeId, $idsSudah, true) || ! $u->periode;
        });
        if ($perluNonaktif->isNotEmpty()) {
            User::query()
                ->whereIn('id', $perluNonaktif->pluck('id')->all())
                ->update(['status' => 'INACTIVE', 'periodeNonaktifAt' => now()]);
            $nonaktif += $perluNonaktif->count();
        }

        if ($nonaktif > 0) {
            Log::info("{$nonaktif} akun instruktur/asisten dinonaktifkan otomatis (periode berakhir) [{$pemicu}]");
        }
        if ($aktif > 0) {
            Log::info("{$aktif} akun instruktur/asisten diaktifkan kembali [{$pemicu}]");
        }

        return ['nonaktif' => $nonaktif, 'aktif' => $aktif];
    }

    /**
     * Selaraskan kolom scope dengan peran akun. Kolom ini murni turunan dari
     * peran, tetapi akun juga dibuat dari modul lain (mata kuliah, rekrutmen),
     * sehingga perlu diperbaiki berkala agar kelompok pengguna konsisten.
     */
    private function reconcileScope(): void
    {
        $naik = User::query()
            ->whereIn('role', UserScope::PER_PERIODE_ROLES)
            ->where('scope', '!=', 'PER_PERIODE')
            ->whereNull('deletedAt')
            ->update(['scope' => 'PER_PERIODE']);
        $turun = User::query()
            ->whereNotIn('role', UserScope::PER_PERIODE_ROLES)
            ->where('scope', '!=', 'TETAP')
            ->whereNull('deletedAt')
            ->update(['scope' => 'TETAP']);

        if ($naik > 0 || $turun > 0) {
            Log::info("scope diselaraskan: {$naik} akun menjadi per-periode, {$turun} menjadi tetap");
        }
    }

    private function terapkanPeriode(Periode $periode, string $pemicu): array
    {
        $berjalan = UserScope::periodeBerjalan($periode);

        if (! $berjalan) {
            // Nonaktifkan akun per-periode yang masih aktif dan belum terhapus.
            $akun = User::query()
                ->where('scope', 'PER_PERIODE')
                ->where('periodeId', $periode->id)
                ->where('status', 'ACTIVE')
                ->whereNull('deletedAt')
                ->pluck('id');
            if ($akun->isEmpty()) {
                return ['nonaktif' => 0, 'aktif' => 0];
            }
            User::query()
                ->whereIn('id', $akun->all())
                ->update(['status' => 'INACTIVE', 'periodeNonaktifAt' => now()]);
            // Jejak aksi otomatis tidak masuk audit log (butuh aktor manual);
            // buktinya adalah periodeNonaktifAt pada tiap akun.
            Log::warning("{$akun->count()} akun instruktur/asisten dinonaktifkan otomatis: periode {$periode->nama} berakhir [{$pemicu}]");

            return ['nonaktif' => $akun->count(), 'aktif' => 0];
        }

        // Periode berjalan: aktifkan kembali akun yang hanya nonaktif karena
        // periodenya sempat berakhir (penanda periodeNonaktifAt ada).
        $akun = User::query()
            ->where('scope', 'PER_PERIODE')
            ->where('periodeId', $periode->id)
            ->where('status', 'INACTIVE')
            ->whereNull('deletedAt')
            ->whereNotNull('periodeNonaktifAt')
            ->pluck('id');
        if ($akun->isEmpty()) {
            return ['nonaktif' => 0, 'aktif' => 0];
        }
        User::query()
            ->whereIn('id', $akun->all())
            ->update(['status' => 'ACTIVE', 'periodeNonaktifAt' => null]);
        Log::info("{$akun->count()} akun instruktur/asisten diaktifkan kembali: periode {$periode->nama} berjalan lagi [{$pemicu}]");

        return ['nonaktif' => 0, 'aktif' => $akun->count()];
    }
}
