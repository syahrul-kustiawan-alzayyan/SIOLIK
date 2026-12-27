<?php

namespace Tests\Feature;

use App\Services\JwtService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ContentPrestasiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->withCredentials();

        foreach (['SiteContent', 'AuditLog', 'User', 'Periode'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('SiteContent', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->json('value');
            $table->string('updatedBy')->nullable();
            $table->dateTime('updatedAt')->nullable();
        });

        Schema::create('AuditLog', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('actorId');
            $table->string('action');
            $table->string('objectType');
            $table->string('objectId');
            $table->text('oldValue')->nullable();
            $table->text('newValue')->nullable();
            $table->dateTime('createdAt')->nullable();
        });

        Schema::create('Periode', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('nama');
            $table->string('kode')->unique();
            $table->dateTime('tanggalMulai');
            $table->dateTime('tanggalSelesai');
            $table->string('status')->default('AKTIF');
            $table->dateTime('deletedAt')->nullable();
        });

        Schema::create('User', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('nama');
            $table->string('email')->unique();
            $table->string('nim')->nullable();
            $table->string('passwordHash')->nullable();
            $table->string('role')->default('INSTRUKTUR');
            $table->text('subRoles')->nullable();
            $table->string('status')->default('ACTIVE');
            $table->string('scope')->default('TETAP');
            $table->string('periodeId')->nullable();
            $table->dateTime('periodeNonaktifAt')->nullable();
            $table->dateTime('deletedAt')->nullable();
            $table->string('prodiId')->nullable();
            $table->dateTime('createdAt')->nullable();
            $table->dateTime('updatedAt')->nullable();
        });
    }

    private function tokenFor(string $id, string $role): string
    {
        DB::table('User')->insert([
            'id' => $id,
            'nama' => 'Pengguna '.$role,
            'email' => $id.'@labops.local',
            'role' => $role,
            'status' => 'ACTIVE',
            'scope' => 'TETAP',
            'createdAt' => now(),
            'updatedAt' => now(),
        ]);

        return app(JwtService::class)->sign([
            'sub' => $id,
            'email' => $id.'@labops.local',
            'role' => $role,
            'subRoles' => [],
            'nama' => 'Pengguna '.$role,
            'prodiId' => null,
        ]);
    }

    public function test_public_content_includes_default_prestasi_section(): void
    {
        $this->getJson('/api/public/content')
            ->assertOk()
            ->assertJsonPath('prestasi.title', 'Prestasi mahasiswa')
            ->assertJsonPath('prestasi.items', []);
    }

    public function test_coordinator_can_save_prestasi_and_public_content_reflects_it(): void
    {
        $token = $this->tokenFor('user_koord_prestasi', 'COORDINATOR');

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'prestasi' => [
                    'title' => 'Prestasi Mahasiswa Ilmu Komputer',
                    'note' => 'Capaian terbaru mahasiswa.',
                    'items' => [
                        [
                            'title' => 'Juara 1 Hackathon Nasional',
                            'student' => 'Nadia Putri',
                            'year' => '2026',
                            'level' => 'Nasional',
                            'description' => 'Tim mahasiswa meraih juara pertama.',
                            'image' => '/uploads/prestasi.jpg',
                        ],
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('prestasi.title', 'Prestasi Mahasiswa Ilmu Komputer')
            ->assertJsonPath('prestasi.items.0.title', 'Juara 1 Hackathon Nasional')
            ->assertJsonPath('prestasi.items.0.student', 'Nadia Putri');

        $this->getJson('/api/public/content')
            ->assertOk()
            ->assertJsonPath('prestasi.note', 'Capaian terbaru mahasiswa.')
            ->assertJsonPath('prestasi.items.0.title', 'Juara 1 Hackathon Nasional');

        $this->assertDatabaseHas('AuditLog', [
            'actorId' => 'user_koord_prestasi',
            'action' => 'SITE_PRESTASI_UPDATE',
            'objectType' => 'SiteContent',
            'objectId' => 'site-content',
        ]);
    }

    public function test_saving_prestasi_preserves_other_content_and_cleans_fields(): void
    {
        $token = $this->tokenFor('user_koord_prestasi_dua', 'COORDINATOR');
        DB::table('SiteContent')->insert([
            'key' => 'site-content',
            'value' => json_encode(['hero' => ['title' => 'Judul Khusus']]),
            'updatedAt' => now(),
        ]);

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'title' => 'Prestasi',
                'note' => '',
                'items' => [
                    [
                        'title' => '  Lomba UI/UX  ',
                        'student' => 'Budi',
                        'year' => 2026,
                        'level' => 'Kampus',
                        'description' => '',
                        'image' => '',
                        'extra' => 'diabaikan',
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('hero.title', 'Judul Khusus')
            ->assertJsonPath('prestasi.items.0.title', 'Lomba UI/UX')
            ->assertJsonPath('prestasi.items.0.year', '2026');

        $this->getJson('/api/public/content')
            ->assertOk()
            ->assertJsonPath('hero.title', 'Judul Khusus')
            ->assertJsonPath('prestasi.items.0.title', 'Lomba UI/UX');
    }

    public function test_coordinator_cannot_overwrite_all_public_content(): void
    {
        $token = $this->tokenFor('user_koord_prestasi_tiga', 'COORDINATOR');

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content', ['hero' => ['title' => 'Diubah']])
            ->assertForbidden();

        $this->getJson('/api/public/content')
            ->assertOk()
            ->assertJsonPath('hero.title', 'Fakultas Ilmu Komputer Institut Teknologi Garut.');
    }

    public function test_other_roles_cannot_save_prestasi(): void
    {
        $token = $this->tokenFor('user_kaprodi_prestasi', 'KAPRODI');

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'title' => 'Prestasi',
                'note' => '',
                'items' => [],
            ])
            ->assertForbidden();
    }

    public function test_prestasi_payload_is_validated(): void
    {
        $token = $this->tokenFor('user_koord_prestasi_empat', 'COORDINATOR');

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'items' => [['title' => '', 'student' => 'Tanpa Judul']],
            ])
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'items' => [['title' => 'Juara', 'image' => 'javascript:alert(1)']],
            ])
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->putJson('/api/content/prestasi', [
                'items' => 'bukan daftar',
            ])
            ->assertStatus(400);

        $this->getJson('/api/public/content')
            ->assertOk()
            ->assertJsonPath('prestasi.items', []);
    }
}
