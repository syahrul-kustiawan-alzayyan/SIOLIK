<?php

namespace Tests\Feature;

use App\Exceptions\ApiException;
use App\Services\IssuesService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Filter enum pada daftar kendala harus divalidasi sebelum masuk query,
 * supaya nilai asing menghasilkan 400 — bukan 500 karena enum database.
 */
class IssuesValidationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('Issue');
        Schema::create('Issue', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('status')->nullable();
            $table->string('urgensi')->nullable();
            $table->dateTime('deletedAt')->nullable();
            $table->dateTime('createdAt')->nullable();
        });
    }

    public function test_status_tidak_valid_di_tolak_dengan_400(): void
    {
        $this->expectException(ApiException::class);
        $this->expectExceptionMessage('Status kendala tidak valid');

        app(IssuesService::class)->findAll(['status' => 'DIAJUKAN'], ['role' => 'ADMIN_SYSTEM']);
    }

    public function test_urgensi_tidak_valid_di_tolak_dengan_400(): void
    {
        $this->expectException(ApiException::class);
        $this->expectExceptionMessage('Urgensi kendala tidak valid');

        app(IssuesService::class)->findAll(['urgensi' => 'DARURAT'], ['role' => 'ADMIN_SYSTEM']);
    }

    public function test_status_valid_diterima(): void
    {
        DB::table('Issue')->insert([
            'id' => 'iss_1',
            'status' => 'BARU',
            'urgensi' => 'TINGGI',
            'deletedAt' => null,
            'createdAt' => now()->format('Y-m-d H:i:s'),
        ]);

        $rows = app(IssuesService::class)->findAll(['status' => 'baru'], ['role' => 'ADMIN_SYSTEM']);

        $this->assertCount(1, $rows);
        $this->assertSame('BARU', $rows[0]->status);
    }
}
