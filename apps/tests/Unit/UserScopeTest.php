<?php

namespace Tests\Unit;

use App\Support\UserScope;
use PHPUnit\Framework\TestCase;

class UserScopeTest extends TestCase
{
    /**
     * @param  array<string, mixed>  $attributes
     */
    private function periode(array $attributes): object
    {
        return (object) array_merge([
            'status' => 'AKTIF',
            'tanggalMulai' => new \DateTimeImmutable('2026-09-01 00:00:00', new \DateTimeZone('UTC')),
            'tanggalSelesai' => new \DateTimeImmutable('2027-01-31 00:00:00', new \DateTimeZone('UTC')),
            'deletedAt' => null,
        ], $attributes);
    }

    private function atUtc(string $value): \DateTimeImmutable
    {
        return new \DateTimeImmutable($value, new \DateTimeZone('UTC'));
    }

    public function test_periode_berjalan_memakai_kalender_jakarta_dan_inklusif(): void
    {
        $periode = $this->periode([]);

        // 2026-12-22 12:00 WIB berada di dalam rentang.
        $this->assertTrue(UserScope::periodeBerjalan($periode, $this->atUtc('2026-12-22 05:00:00')));

        // Batas tanggal mulai: 2026-09-01 00:00 WIB masih berjalan,
        // 2026-08-31 23:59:59 WIB belum.
        $this->assertTrue(UserScope::periodeBerjalan($periode, $this->atUtc('2026-08-31 17:00:00')));
        $this->assertFalse(UserScope::periodeBerjalan($periode, $this->atUtc('2026-08-31 16:59:59')));

        // Batas tanggal selesai: 2027-01-31 23:59:59 WIB masih berjalan,
        // 2027-02-01 00:00 WIB sudah lewat.
        $this->assertTrue(UserScope::periodeBerjalan($periode, $this->atUtc('2027-01-31 16:59:59')));
        $this->assertFalse(UserScope::periodeBerjalan($periode, $this->atUtc('2027-01-31 17:00:00')));
    }

    public function test_periode_tidak_berjalan_bila_nonaktif_terhapus_atau_tanggal_tidak_lengkap(): void
    {
        $now = $this->atUtc('2026-12-22 05:00:00');

        $this->assertFalse(UserScope::periodeBerjalan($this->periode(['status' => 'NONAKTIF']), $now));
        $this->assertFalse(UserScope::periodeBerjalan($this->periode(['deletedAt' => now()]), $now));
        $this->assertFalse(UserScope::periodeBerjalan($this->periode(['tanggalMulai' => null]), $now));
        $this->assertFalse(UserScope::periodeBerjalan($this->periode(['tanggalSelesai' => null]), $now));
        $this->assertFalse(UserScope::periodeBerjalan(null, $now));
    }

    public function test_akun_per_periode_hanya_aktif_bila_periodenya_berjalan(): void
    {
        $berjalan = $this->periode([]);
        $terhapus = $this->periode(['deletedAt' => now()]);

        $this->assertTrue(UserScope::isPeriodeAkunAktif((object) [
            'role' => 'INSTRUKTUR',
            'scope' => 'PER_PERIODE',
            'periode' => $berjalan,
        ]));
        $this->assertFalse(UserScope::isPeriodeAkunAktif((object) [
            'role' => 'INSTRUKTUR',
            'scope' => 'PER_PERIODE',
            'periode' => null,
        ]));
        $this->assertFalse(UserScope::isPeriodeAkunAktif((object) [
            'role' => 'INSTRUKTUR',
            'scope' => 'PER_PERIODE',
            'periode' => $terhapus,
        ]));

        // Pengguna tetap tidak terikat periode.
        $this->assertTrue(UserScope::isPeriodeAkunAktif((object) [
            'role' => 'ADMIN_SYSTEM',
            'scope' => 'TETAP',
            'periode' => null,
        ]));
    }
}
