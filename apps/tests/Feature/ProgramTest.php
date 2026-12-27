<?php

namespace Tests\Feature;

use App\Services\JwtService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ProgramTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->withCredentials();

        foreach ([
            'ProgramSubmissionValue',
            'ProgramSubmission',
            'ProgramField',
            'Program',
            'Notification',
            'AuditLog',
            'User',
            'Periode',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('Program', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('judul');
            $table->text('deskripsi')->nullable();
            $table->string('kategori')->nullable();
            $table->string('penyelenggara')->nullable();
            $table->string('lokasi')->nullable();
            $table->string('foto')->nullable();
            $table->dateTime('tanggalMulai')->nullable();
            $table->dateTime('tanggalSelesai')->nullable();
            $table->dateTime('tenggatPendaftaran')->nullable();
            $table->string('status')->default('DIBUKA');
            $table->dateTime('deletedAt')->nullable();
            $table->dateTime('createdAt')->nullable();
            $table->dateTime('updatedAt')->nullable();
        });

        Schema::create('ProgramField', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('programId');
            $table->string('label');
            $table->string('tipe')->default('TEXT');
            $table->boolean('wajib')->default(true);
            $table->string('placeholder')->nullable();
            $table->string('bantuan')->nullable();
            $table->integer('urutan')->default(0);
            $table->dateTime('createdAt')->nullable();
            $table->dateTime('updatedAt')->nullable();
        });

        Schema::create('ProgramSubmission', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('programId');
            $table->dateTime('createdAt')->nullable();
        });

        Schema::create('ProgramSubmissionValue', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('submissionId');
            $table->string('fieldId')->nullable();
            $table->string('label');
            $table->string('tipe');
            $table->text('nilai');
            $table->string('namaBerkas')->nullable();
            $table->integer('urutan')->default(0);
        });

        Schema::create('Notification', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('recipientId');
            $table->string('jenis');
            $table->text('isi');
            $table->boolean('isRead')->default(false);
            $table->dateTime('createdAt')->nullable();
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

    private function tokenFor(string $id, string $role, ?string $periodeId = null): string
    {
        DB::table('User')->insert([
            'id' => $id,
            'nama' => 'Pengguna '.$role,
            'email' => $id.'@labops.local',
            'role' => $role,
            'status' => 'ACTIVE',
            'scope' => $role === 'INSTRUKTUR' ? 'PER_PERIODE' : 'TETAP',
            'periodeId' => $periodeId,
            'createdAt' => now(),
            'updatedAt' => now(),
        ]);

        return $this->signToken($id, $role);
    }

    private function signToken(string $id, string $role): string
    {
        return app(JwtService::class)->sign([
            'sub' => $id,
            'email' => $id.'@labops.local',
            'role' => $role,
            'subRoles' => [],
            'nama' => 'Pengguna '.$role,
            'prodiId' => null,
        ]);
    }

    private function programPayload(array $overrides = []): array
    {
        return array_merge([
            'judul' => 'Seminar Nasional Kecerdasan Buatan',
            'deskripsi' => 'Seminar untuk mahasiswa Ilmu Komputer.',
            'kategori' => 'Seminar',
            'penyelenggara' => 'Fakultas Ilmu Komputer',
            'lokasi' => 'Aula ITG',
            'foto' => '/uploads/program-seminar.jpg',
            'tanggalMulai' => now('Asia/Jakarta')->addDays(3)->toDateString(),
            'tanggalSelesai' => now('Asia/Jakarta')->addDays(4)->toDateString(),
            'tenggatPendaftaran' => now('Asia/Jakarta')->addDays(2)->toDateString(),
            'status' => 'DIBUKA',
            'fields' => [
                [
                    'label' => 'Nama lengkap',
                    'tipe' => 'TEXT',
                    'wajib' => true,
                    'placeholder' => 'Nama Anda',
                    'bantuan' => 'Ditampilkan pada sertifikat',
                ],
                [
                    'label' => 'NIM',
                    'tipe' => 'NUMBER',
                    'wajib' => true,
                ],
                [
                    'label' => 'Email aktif',
                    'tipe' => 'EMAIL',
                    'wajib' => true,
                ],
                [
                    'label' => 'Tanggal lahir',
                    'tipe' => 'DATE',
                    'wajib' => false,
                ],
                [
                    'label' => 'Bukti KTM',
                    'tipe' => 'FILE',
                    'wajib' => false,
                ],
                [
                    'label' => 'Alasan mengikuti',
                    'tipe' => 'TEXTAREA',
                    'wajib' => false,
                ],
            ],
        ], $overrides);
    }

    private function createProgramAs(string $token, array $overrides = []): array
    {
        return $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload($overrides))
            ->assertOk()
            ->json();
    }

    public function test_public_programs_list_is_empty_by_default(): void
    {
        $this->getJson('/api/public/programs')
            ->assertOk()
            ->assertJson([]);
    }

    public function test_coordinator_can_create_program_with_dynamic_fields_and_public_list_reflects_it(): void
    {
        $token = $this->tokenFor('user_koord_program', 'COORDINATOR');

        $created = $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload())
            ->assertOk()
            ->assertJsonPath('judul', 'Seminar Nasional Kecerdasan Buatan')
            ->assertJsonPath('status', 'DIBUKA')
            ->assertJsonPath('jumlahPendaftar', 0)
            ->assertJsonCount(6, 'fields')
            ->assertJsonPath('fields.0.label', 'Nama lengkap')
            ->assertJsonPath('fields.0.tipe', 'TEXT')
            ->assertJsonPath('fields.0.wajib', true)
            ->assertJsonPath('fields.5.tipe', 'TEXTAREA')
            ->json();

        $this->assertDatabaseHas('AuditLog', [
            'actorId' => 'user_koord_program',
            'action' => 'CREATE_PROGRAM',
            'objectType' => 'Program',
            'objectId' => $created['id'],
        ]);

        $public = $this->getJson('/api/public/programs')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $created['id'])
            ->assertJsonPath('0.bisaDaftar', true)
            ->assertJsonPath('0.foto', '/uploads/program-seminar.jpg')
            ->assertJsonPath('0.fields.0.label', 'Nama lengkap')
            ->assertJsonPath('0.fields.1.tipe', 'NUMBER')
            ->json();

        $this->assertArrayNotHasKey('jumlahPendaftar', $public[0]);
    }

    public function test_kaprodi_can_manage_programs_and_search_list(): void
    {
        $token = $this->tokenFor('user_kaprodi_program', 'KAPRODI');

        $first = $this->createProgramAs($token);
        $this->createProgramAs($token, [
            'judul' => 'Pelatihan Dasar Pemrograman',
            'kategori' => 'Pelatihan',
            'fields' => [['label' => 'Nama', 'tipe' => 'TEXT']],
        ]);

        $list = $this->withUnencryptedCookie('access_token', $token)
            ->getJson('/api/programs')
            ->assertOk()
            ->assertJsonCount(2)
            ->json();

        $found = $this->withUnencryptedCookie('access_token', $token)
            ->getJson('/api/programs?search=pelatihan')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.judul', 'Pelatihan Dasar Pemrograman')
            ->json();
        $this->assertSame('Pelatihan', $found[0]['kategori']);

        $updated = $this->withUnencryptedCookie('access_token', $token)
            ->putJson("/api/programs/{$first['id']}", [
                'judul' => 'Seminar AI 2026',
                'status' => 'DITUTUP',
                'fields' => [
                    [
                        'id' => $first['fields'][1]['id'],
                        'label' => 'Nomor Induk Mahasiswa',
                        'tipe' => 'NUMBER',
                        'wajib' => false,
                    ],
                    [
                        'label' => 'Instansi',
                        'tipe' => 'TEXT',
                        'wajib' => false,
                        'placeholder' => 'Nama kampus',
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('judul', 'Seminar AI 2026')
            ->assertJsonPath('status', 'DITUTUP')
            ->assertJsonCount(2, 'fields')
            ->assertJsonPath('fields.0.id', $first['fields'][1]['id'])
            ->assertJsonPath('fields.0.label', 'Nomor Induk Mahasiswa')
            ->assertJsonPath('fields.0.wajib', false)
            ->assertJsonPath('fields.1.label', 'Instansi')
            ->json();

        $this->assertDatabaseHas('AuditLog', [
            'actorId' => 'user_kaprodi_program',
            'action' => 'UPDATE_PROGRAM',
            'objectId' => $first['id'],
        ]);

        $this->withUnencryptedCookie('access_token', $token)
            ->patchJson("/api/programs/{$first['id']}/status", ['status' => 'DIBUKA'])
            ->assertOk()
            ->assertJsonPath('status', 'DIBUKA');

        $this->withUnencryptedCookie('access_token', $token)
            ->deleteJson("/api/programs/{$first['id']}")
            ->assertOk()
            ->assertJsonPath('ok', true);

        $this->assertDatabaseHas('AuditLog', [
            'actorId' => 'user_kaprodi_program',
            'action' => 'DELETE_PROGRAM',
            'objectId' => $first['id'],
        ]);

        $remaining = $this->getJson('/api/public/programs')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.judul', 'Pelatihan Dasar Pemrograman')
            ->json();
        $this->assertSame('Pelatihan Dasar Pemrograman', $remaining[0]['judul']);

        $this->withUnencryptedCookie('access_token', $token)
            ->getJson("/api/programs/{$first['id']}")
            ->assertNotFound();
    }

    public function test_other_roles_cannot_manage_programs(): void
    {
        DB::table('Periode')->insert([
            'id' => 'periode_aktif_program',
            'nama' => 'Periode Aktif',
            'kode' => 'PRD-PROGRAM',
            'tanggalMulai' => now('Asia/Jakarta')->subDays(7),
            'tanggalSelesai' => now('Asia/Jakarta')->addDays(30),
            'status' => 'AKTIF',
        ]);
        $instruktur = $this->tokenFor('user_instruktur_program', 'INSTRUKTUR', 'periode_aktif_program');

        $this->postJson('/api/programs', $this->programPayload())
            ->assertUnauthorized();

        $this->withUnencryptedCookie('access_token', $instruktur)
            ->getJson('/api/programs')
            ->assertForbidden();

        $this->withUnencryptedCookie('access_token', $instruktur)
            ->postJson('/api/programs', $this->programPayload())
            ->assertForbidden();

        $this->assertDatabaseCount('Program', 0);
    }

    public function test_program_payload_is_validated(): void
    {
        $token = $this->tokenFor('user_koord_program_validasi', 'COORDINATOR');

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload(['judul' => '   ']))
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload(['foto' => 'javascript:alert(1)']))
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload([
                'fields' => [['label' => 'Nama', 'tipe' => 'ANGKA_ANEH']],
            ]))
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload([
                'fields' => [['label' => '', 'tipe' => 'TEXT']],
            ]))
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload([
                'tanggalMulai' => '2026-12-20',
                'tanggalSelesai' => '2026-12-10',
            ]))
            ->assertStatus(400);

        $this->withUnencryptedCookie('access_token', $token)
            ->postJson('/api/programs', $this->programPayload(['status' => 'SELESAI']))
            ->assertStatus(400);

        $this->assertDatabaseCount('Program', 0);
    }

    public function test_public_submission_validates_dynamic_fields_and_stores_answers(): void
    {
        $coordinator = $this->tokenFor('user_koord_program_kirim', 'COORDINATOR');
        $this->tokenFor('user_kaprodi_program_kirim', 'KAPRODI');
        $this->tokenFor('user_admin_program_kirim', 'ADMIN_SYSTEM');
        $this->tokenFor('user_instruktur_program_kirim', 'INSTRUKTUR');

        $program = $this->createProgramAs($coordinator);
        $fields = $program['fields'];
        $url = "/api/public/programs/{$program['id']}/submissions";
        $validValues = [
            $fields[0]['id'] => 'Nadia Putri',
            $fields[1]['id'] => '2024001',
            $fields[2]['id'] => 'nadia@example.com',
            $fields[3]['id'] => '2004-05-17',
            $fields[4]['id'] => '/uploads/ktm-nadia.jpg',
            $fields[5]['id'] => 'Ingin belajar machine learning',
        ];

        // Field wajib kosong ditolak.
        $this->postJson($url, ['values' => array_merge($validValues, [$fields[0]['id'] => ''])])
            ->assertStatus(400)
            ->assertJsonPath('message', 'Nama lengkap wajib diisi');

        // Format angka, email, tanggal, dan berkas divalidasi.
        $this->postJson($url, ['values' => array_merge($validValues, [$fields[1]['id'] => 'bukan-angka'])])
            ->assertStatus(400);

        $this->postJson($url, ['values' => array_merge($validValues, [$fields[2]['id'] => 'bukan-email'])])
            ->assertStatus(400);

        $this->postJson($url, ['values' => array_merge($validValues, [$fields[3]['id'] => '2026-99-99'])])
            ->assertStatus(400);

        $this->postJson($url, ['values' => array_merge($validValues, [$fields[4]['id'] => '../secret.pdf'])])
            ->assertStatus(400);

        $this->assertDatabaseCount('ProgramSubmission', 0);

        // Opsional boleh kosong, field wajib dan format benar tersimpan.
        $response = $this->postJson($url, [
            'values' => $validValues,
            'fileNames' => [$fields[4]['id'] => 'KTM Nadia.jpg'],
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Pendaftaran berhasil dikirim')
            ->json();
        $this->assertNotEmpty($response['id']);

        $this->postJson($url, [
            'values' => [
                $fields[0]['id'] => 'Budi Santoso',
                $fields[1]['id'] => '2024002',
                $fields[2]['id'] => 'budi@example.com',
            ],
        ])->assertOk();

        $this->assertDatabaseCount('ProgramSubmission', 2);
        $this->assertDatabaseHas('ProgramSubmissionValue', [
            'submissionId' => $response['id'],
            'fieldId' => $fields[0]['id'],
            'label' => 'Nama lengkap',
            'tipe' => 'TEXT',
            'nilai' => 'Nadia Putri',
        ]);
        $this->assertDatabaseHas('ProgramSubmissionValue', [
            'submissionId' => $response['id'],
            'fieldId' => $fields[4]['id'],
            'tipe' => 'FILE',
            'nilai' => '/uploads/ktm-nadia.jpg',
            'namaBerkas' => 'KTM Nadia.jpg',
        ]);

        // Notifikasi hanya untuk admin, koordinator, dan kaprodi aktif.
        $this->assertDatabaseCount('Notification', 6);
        $this->assertDatabaseHas('Notification', [
            'recipientId' => 'user_koord_program_kirim',
            'jenis' => 'PROGRAM_PENDAFTARAN',
        ]);
        $this->assertDatabaseMissing('Notification', [
            'recipientId' => 'user_instruktur_program_kirim',
        ]);

        // Pengelola melihat daftar pendaftar beserta jawaban dan nama berkas.
        $submissions = $this->withUnencryptedCookie('access_token', $coordinator)
            ->getJson("/api/programs/{$program['id']}/submissions")
            ->assertOk()
            ->assertJsonCount(2)
            ->json();
        $byName = [];
        foreach ($submissions as $submission) {
            $byName[$submission['values'][0]['nilai']] = $submission;
        }
        $this->assertArrayHasKey('Budi Santoso', $byName);
        $this->assertArrayHasKey('Nadia Putri', $byName);
        $nadia = $byName['Nadia Putri'];
        $this->assertCount(6, $nadia['values']);
        $this->assertSame('Nama lengkap', $nadia['values'][0]['label']);
        $this->assertSame('KTM Nadia.jpg', $nadia['values'][4]['namaBerkas']);

        // Program berstatus ditutup tidak menerima pendaftaran.
        $this->withUnencryptedCookie('access_token', $coordinator)
            ->patchJson("/api/programs/{$program['id']}/status", ['status' => 'DITUTUP'])
            ->assertOk();

        $this->postJson($url, ['values' => [
            $fields[0]['id'] => 'Citra',
            $fields[1]['id'] => '3',
            $fields[2]['id'] => 'citra@example.com',
        ]])->assertStatus(400);
    }

    public function test_submission_is_rejected_after_deadline_and_removed_fields_keep_history(): void
    {
        $coordinator = $this->tokenFor('user_koord_program_tenggat', 'COORDINATOR');

        $program = $this->createProgramAs($coordinator, [
            'tenggatPendaftaran' => now('Asia/Jakarta')->addDays(2)->toDateString(),
            'fields' => [
                ['label' => 'Nama', 'tipe' => 'TEXT', 'wajib' => true],
                ['label' => 'Asal sekolah', 'tipe' => 'TEXT', 'wajib' => false],
            ],
        ]);
        $nameField = $program['fields'][0];
        $schoolField = $program['fields'][1];

        $this->postJson("/api/public/programs/{$program['id']}/submissions", [
            'values' => [
                $nameField['id'] => 'Citra Lestari',
                $schoolField['id'] => 'SMAN 1 Garut',
            ],
        ])->assertOk();

        $updatedProgram = $this->withUnencryptedCookie('access_token', $coordinator)
            ->putJson("/api/programs/{$program['id']}", [
                'fields' => [
                    [
                        'id' => $nameField['id'],
                        'label' => 'Nama peserta',
                        'tipe' => 'TEXT',
                        'wajib' => true,
                    ],
                    [
                        'label' => 'Email',
                        'tipe' => 'EMAIL',
                        'wajib' => true,
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonCount(2, 'fields')
            ->json();

        $this->assertDatabaseMissing('ProgramField', ['id' => $schoolField['id']]);

        $submissions = $this->withUnencryptedCookie('access_token', $coordinator)
            ->getJson("/api/programs/{$program['id']}/submissions")
            ->assertOk()
            ->assertJsonCount(1)
            ->json();

        // Jawaban field yang sudah dihapus tetap tersimpan sebagai riwayat,
        // dengan label saat pendaftaran dikirim (snapshot).
        $labels = array_column($submissions[0]['values'], 'label');
        $this->assertSame(['Nama', 'Asal sekolah'], $labels);
        $this->assertNull($submissions[0]['values'][1]['fieldId']);
        $this->assertSame('SMAN 1 Garut', $submissions[0]['values'][1]['nilai']);

        // Lewati tenggat: pendaftaran ditolak dan program tampil ditutup.
        DB::table('Program')->where('id', $program['id'])->update([
            'tenggatPendaftaran' => now('Asia/Jakarta')->subDay()->toDateString().' 00:00:00',
        ]);

        $this->postJson("/api/public/programs/{$program['id']}/submissions", [
            'values' => [
                $updatedProgram['fields'][0]['id'] => 'Dodi',
                $updatedProgram['fields'][1]['id'] => 'dodi@example.com',
            ],
        ])->assertStatus(400);

        $public = $this->getJson('/api/public/programs')
            ->assertOk()
            ->assertJsonPath('0.id', $program['id'])
            ->assertJsonPath('0.bisaDaftar', false)
            ->json();
        $this->assertFalse($public[0]['bisaDaftar']);
    }

    public function test_public_programs_put_open_programs_before_closed_or_expired_programs(): void
    {
        $coordinator = $this->tokenFor('user_koord_program_urutan', 'COORDINATOR');

        $closed = $this->createProgramAs($coordinator, [
            'judul' => 'Program Ditutup',
            'status' => 'DITUTUP',
            'fields' => [['label' => 'Nama', 'tipe' => 'TEXT']],
        ]);
        $expired = $this->createProgramAs($coordinator, [
            'judul' => 'Program Lewat Tenggat',
            'tenggatPendaftaran' => now('Asia/Jakarta')->subDays(2)->toDateString(),
            'fields' => [['label' => 'Nama', 'tipe' => 'TEXT']],
        ]);
        $open = $this->createProgramAs($coordinator, [
            'judul' => 'Program Dibuka',
            'fields' => [['label' => 'Nama', 'tipe' => 'TEXT']],
        ]);

        $list = $this->getJson('/api/public/programs')
            ->assertOk()
            ->assertJsonCount(3)
            ->json();

        $this->assertSame($open['id'], $list[0]['id']);
        $this->assertTrue($list[0]['bisaDaftar']);
        $ids = array_column($list, 'id');
        $this->assertContains($closed['id'], $ids);
        $this->assertContains($expired['id'], $ids);
        foreach ($list as $item) {
            if ($item['id'] !== $open['id']) {
                $this->assertFalse($item['bisaDaftar']);
            }
        }
    }
}
