<?php

namespace Tests\Feature;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Endpoint status lamaran publik tidak boleh bisa dipakai untuk
 * mengenumerasi pelamar (wildcard/partial match) dan tidak boleh
 * membocorkan PII atau catatan penilaian internal.
 */
class PublicRecruitmentStatusTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('Application');
        Schema::dropIfExists('RecruitmentPeriod');

        Schema::create('RecruitmentPeriod', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('posisi')->nullable();
            $table->string('mataKuliah')->nullable();
            $table->dateTime('tenggat')->nullable();
            $table->string('status')->nullable();
        });

        Schema::create('Application', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('periodId')->nullable();
            $table->string('emailKontak')->nullable();
            $table->string('nim')->nullable();
            $table->string('namaLengkap')->nullable();
            $table->string('status')->nullable();
            $table->text('catatanPenilaian')->nullable();
            $table->dateTime('deletedAt')->nullable();
            $table->dateTime('createdAt')->nullable();
            $table->dateTime('updatedAt')->nullable();
        });

        DB::table('RecruitmentPeriod')->insert([
            'id' => 'per_1',
            'posisi' => 'Instruktur',
            'mataKuliah' => 'Praktikum Pemrograman Web',
            'tenggat' => '2026-12-31 00:00:00',
            'status' => 'DIBUKA',
        ]);

        DB::table('Application')->insert([
            [
                'id' => 'app_1',
                'periodId' => 'per_1',
                'emailKontak' => 'Pelamar.Satu@Example.com',
                'nim' => '2306001',
                'namaLengkap' => 'Pelamar Satu',
                'status' => 'PROSES',
                'catatanPenilaian' => 'Catatan internal rahasia',
                'deletedAt' => null,
                'createdAt' => '2026-12-01 10:00:00',
                'updatedAt' => '2026-12-02 10:00:00',
            ],
            [
                'id' => 'app_2',
                'periodId' => 'per_1',
                'emailKontak' => 'pelamar.dua@example.com',
                'nim' => '2306002',
                'namaLengkap' => 'Pelamar Dua',
                'status' => 'DITERIMA',
                'catatanPenilaian' => 'Catatan lain',
                'deletedAt' => null,
                'createdAt' => '2026-12-01 11:00:00',
                'updatedAt' => '2026-12-02 11:00:00',
            ],
        ]);
    }

    public function test_wildcard_tidak_mengembalikan_lamaran_orang_lain(): void
    {
        $this->getJson('/api/public/recruitment/status?email=%25')
            ->assertOk()
            ->assertJsonCount(0);

        $this->getJson('/api/public/recruitment/status?email=pelamar.dua%40example.com%25')
            ->assertOk()
            ->assertJsonCount(0);
    }

    public function test_potongan_email_tidak_lagi_cocok(): void
    {
        $this->getJson('/api/public/recruitment/status?email=pelamar')
            ->assertOk()
            ->assertJsonCount(0);
    }

    public function test_email_persis_mengembalikan_status_tanpa_pii(): void
    {
        $res = $this->getJson('/api/public/recruitment/status?email=PELAMAR.SATU%40EXAMPLE.COM');

        $res->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', 'app_1')
            ->assertJsonPath('0.status', 'PROSES')
            ->assertJsonPath('0.posisi', 'Instruktur')
            ->assertJsonMissingPath('0.emailKontak')
            ->assertJsonMissingPath('0.nim')
            ->assertJsonMissingPath('0.namaLengkap')
            ->assertJsonMissingPath('0.catatanPenilaian');

        $this->assertStringNotContainsString('Pelamar.Satu@Example.com', $res->getContent());
        $this->assertStringNotContainsString('Catatan internal rahasia', $res->getContent());
    }

    public function test_nim_persis_mengembalikan_status(): void
    {
        $this->getJson('/api/public/recruitment/status?nim=2306002')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', 'app_2')
            ->assertJsonMissingPath('0.nim');
    }

    public function test_endpoint_status_dibatasi_per_ip(): void
    {
        for ($i = 0; $i < 20; $i++) {
            $this->getJson('/api/public/recruitment/status?email=tidak-ada%40example.com')
                ->assertOk();
        }

        $this->getJson('/api/public/recruitment/status?email=tidak-ada%40example.com')
            ->assertStatus(429)
            ->assertJsonPath('statusCode', 429);
    }
}
