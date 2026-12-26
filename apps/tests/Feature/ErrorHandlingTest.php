<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * Respons error API tidak boleh membocorkan stack trace, nama file,
 * atau lokasi server meskipun APP_DEBUG=true.
 */
class ErrorHandlingTest extends TestCase
{
    public function test_route_tidak_dikenal_tidak_membocorkan_trace(): void
    {
        $res = $this->getJson('/api/rute-tidak-ada-uji');

        $res->assertStatus(404)
            ->assertJsonPath('statusCode', 404)
            ->assertJsonMissingPath('exception')
            ->assertJsonMissingPath('file')
            ->assertJsonMissingPath('trace');

        $body = $res->getContent();
        $this->assertStringNotContainsString('vendor', $body);
        $this->assertStringNotContainsString('NotFoundHttpException', $body);
        $this->assertStringNotContainsString('SIOLIK', $body);
    }

    public function test_method_salah_tidak_membocorkan_trace(): void
    {
        $res = $this->postJson('/api/health');

        $res->assertStatus(405)
            ->assertJsonPath('statusCode', 405)
            ->assertJsonMissingPath('exception')
            ->assertJsonMissingPath('file')
            ->assertJsonMissingPath('trace');
    }

    public function test_exception_tak_terduga_menjadi_500_generik(): void
    {
        Route::get('/api/_uji-error-internal', function () {
            throw new \RuntimeException('detail-rahasia-internal');
        });

        $res = $this->getJson('/api/_uji-error-internal');

        $res->assertStatus(500)
            ->assertJsonPath('statusCode', 500)
            ->assertJsonPath('message', 'Terjadi kesalahan pada server.')
            ->assertJsonMissingPath('exception')
            ->assertJsonMissingPath('file')
            ->assertJsonMissingPath('trace');

        $this->assertStringNotContainsString('detail-rahasia-internal', $res->getContent());
    }
}
