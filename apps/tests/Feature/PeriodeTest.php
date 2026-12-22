<?php

namespace Tests\Feature;

use App\Exceptions\ApiException;
use App\Services\JwtService;
use App\Services\PeriodeService;
use App\Services\UsersPeriodeSyncService;
use App\Support\Time;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class PeriodeTest extends TestCase
{
    private const TABLES = [
        'AuditLog',
        'Periode',
        'User',
        'Lab',
        'Schedule',
        'JadwalTambahan',
        'MataKuliah',
        'Booking',
        'Issue',
        'Attendance',
        'IncentiveRate',
        'InventoryItem',
        'RecruitmentPeriod',
    ];

    protected function setUp(): void
    {
        parent::setUp();

        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }

        $this->createSchema();
    }

    private function createSchema(): void
    {
        Schema::create('Periode', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('nama');
            $table->string('kode')->unique();
            $table->dateTime('tanggalMulai');
            $table->dateTime('tanggalSelesai');
            $table->string('status')->default('AKTIF');
            $table->dateTime('deletedAt')->nullable();
            $table->dateTime('createdAt')->nullable();
            $table->dateTime('updatedAt')->nullable();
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

        foreach ([
            'Attendance',
            'Booking',
            'Issue',
            'IncentiveRate',
            'JadwalTambahan',
            'Lab',
            'InventoryItem',
        ] as $name) {
            Schema::create($name, function (Blueprint $table) {
                $table->string('id')->primary();
                $table->string('periodeId')->nullable();
                $table->dateTime('deletedAt')->nullable();
            });
        }

        Schema::create('Schedule', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('periodeId')->nullable();
            $table->string('mataKuliah')->nullable();
            $table->string('kelas')->nullable();
            $table->string('status')->nullable();
            $table->dateTime('deletedAt')->nullable();
        });

        Schema::create('MataKuliah', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('periodeId')->nullable();
            $table->string('kode')->nullable();
            $table->string('nama')->nullable();
            $table->string('status')->nullable();
            $table->dateTime('deletedAt')->nullable();
        });

        Schema::create('RecruitmentPeriod', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('periodeId')->nullable();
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
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function insertPeriode(array $attributes = []): string
    {
        $today = Time::todayJakarta();
        $id = $attributes['id'] ?? 'per_'.bin2hex(random_bytes(8));
        $row = array_merge([
            'id' => $id,
            'nama' => 'Periode '.$id,
            'kode' => 'K-'.strtoupper(bin2hex(random_bytes(4))),
            'tanggalMulai' => (clone $today)->modify('-5 days'),
            'tanggalSelesai' => (clone $today)->modify('+5 days'),
            'status' => 'AKTIF',
            'deletedAt' => null,
            'createdAt' => now(),
            'updatedAt' => now(),
        ], $attributes);

        foreach (['tanggalMulai', 'tanggalSelesai', 'deletedAt', 'createdAt', 'updatedAt'] as $column) {
            if ($row[$column] instanceof \DateTimeInterface) {
                $row[$column] = $row[$column]->format('Y-m-d H:i:s');
            }
        }

        DB::table('Periode')->insert($row);

        return $id;
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function insertUser(array $attributes = []): string
    {
        $id = $attributes['id'] ?? 'usr_'.bin2hex(random_bytes(8));
        $row = array_merge([
            'id' => $id,
            'nama' => 'Pengguna '.$id,
            'email' => $id.'@labops.local',
            'nim' => null,
            'passwordHash' => password_hash('rahasia123', PASSWORD_BCRYPT),
            'role' => 'INSTRUKTUR',
            'subRoles' => null,
            'status' => 'ACTIVE',
            'scope' => 'PER_PERIODE',
            'periodeId' => null,
            'periodeNonaktifAt' => null,
            'deletedAt' => null,
            'prodiId' => null,
            'createdAt' => now(),
            'updatedAt' => now(),
        ], $attributes);

        foreach (['periodeNonaktifAt', 'deletedAt', 'createdAt', 'updatedAt'] as $column) {
            if ($row[$column] instanceof \DateTimeInterface) {
                $row[$column] = $row[$column]->format('Y-m-d H:i:s');
            }
        }

        DB::table('User')->insert($row);

        return $id;
    }

    private function insertRelasi(string $table, string $periodeId, ?\DateTimeInterface $deletedAt = null): void
    {
        $row = [
            'id' => 'rel_'.bin2hex(random_bytes(8)),
            'periodeId' => $periodeId,
        ];
        if ($table !== 'RecruitmentPeriod') {
            $row['deletedAt'] = $deletedAt?->format('Y-m-d H:i:s');
        }
        DB::table($table)->insert($row);
    }

    private function assertBadRequest(callable $callback, string $messagePart): void
    {
        try {
            $callback();
            $this->fail('Seharusnya melempar ApiException 400.');
        } catch (ApiException $e) {
            $this->assertSame(400, $e->status);
            $this->assertStringContainsString($messagePart, $e->getMessage());
        }
    }

    private function tokenFor(string $userId, string $role): string
    {
        return app(JwtService::class)->sign([
            'sub' => $userId,
            'email' => $userId.'@labops.local',
            'role' => $role,
            'subRoles' => [],
            'nama' => 'Test User',
            'prodiId' => null,
        ]);
    }

    public function test_find_all_mengurutkan_tanggal_mulai_terbaru_lalu_nama_dan_menandai_berjalan(): void
    {
        $today = Time::todayJakarta();
        $futureStart = (clone $today)->modify('+30 days');
        $futureEnd = (clone $today)->modify('+60 days');
        $runningStart = (clone $today)->modify('-5 days');
        $runningEnd = (clone $today)->modify('+5 days');

        $this->insertPeriode([
            'kode' => 'OLD',
            'nama' => 'Lama',
            'tanggalMulai' => (clone $today)->modify('-300 days'),
            'tanggalSelesai' => (clone $today)->modify('-200 days'),
        ]);
        $runId = $this->insertPeriode([
            'kode' => 'RUN',
            'nama' => 'Berjalan',
            'tanggalMulai' => $runningStart,
            'tanggalSelesai' => $runningEnd,
        ]);
        $this->insertPeriode([
            'kode' => 'NON',
            'nama' => 'Nonaktif',
            'tanggalMulai' => $runningStart,
            'tanggalSelesai' => $runningEnd,
            'status' => 'NONAKTIF',
        ]);
        $this->insertPeriode([
            'kode' => 'DEL',
            'nama' => 'Dihapus',
            'tanggalMulai' => $runningStart,
            'tanggalSelesai' => $runningEnd,
            'deletedAt' => now(),
        ]);
        $this->insertPeriode([
            'kode' => 'FUT-Z',
            'nama' => 'Zeta',
            'tanggalMulai' => $futureStart,
            'tanggalSelesai' => $futureEnd,
        ]);
        $this->insertPeriode([
            'kode' => 'FUT-A',
            'nama' => 'Alpha',
            'tanggalMulai' => $futureStart,
            'tanggalSelesai' => $futureEnd,
        ]);

        $rows = app(PeriodeService::class)->findAll();
        $this->assertSame(
            ['FUT-A', 'FUT-Z', 'RUN', 'NON', 'OLD'],
            array_column($rows, 'kode'),
        );

        $byKode = [];
        foreach ($rows as $row) {
            $byKode[$row['kode']] = $row;
            $this->assertArrayNotHasKey('isCurrent', $row);
            $this->assertArrayHasKey('_count', $row);
        }
        $this->assertTrue($byKode['RUN']['berjalan']);
        $this->assertFalse($byKode['NON']['berjalan']);
        $this->assertFalse($byKode['OLD']['berjalan']);
        $this->assertFalse($byKode['FUT-A']['berjalan']);
        $this->assertTrue(collect($rows)->contains(fn ($row) => $row['id'] === $runId));
    }

    public function test_create_memvalidasi_input_dan_menolak_kode_yang_pernah_dipakai(): void
    {
        $service = app(PeriodeService::class);
        $today = Time::todayJakarta();
        $start = (clone $today)->modify('-1 day')->format('Y-m-d');
        $end = (clone $today)->modify('+1 day')->format('Y-m-d');

        $this->assertBadRequest(
            fn () => $service->create(['kode' => 'A1', 'tanggalMulai' => $start, 'tanggalSelesai' => $end]),
            'Nama periode wajib diisi',
        );
        $this->assertBadRequest(
            fn () => $service->create(['nama' => 'A', 'tanggalMulai' => $start, 'tanggalSelesai' => $end]),
            'Kode periode wajib diisi',
        );
        $this->assertBadRequest(
            fn () => $service->create([
                'nama' => 'A',
                'kode' => 'A2',
                'status' => 'LAIN',
                'tanggalMulai' => $start,
                'tanggalSelesai' => $end,
            ]),
            'Status periode tidak valid',
        );
        $this->assertBadRequest(
            fn () => $service->create([
                'nama' => 'A',
                'kode' => 'A3',
                'tanggalMulai' => '2026-02-30',
                'tanggalSelesai' => $end,
            ]),
            'Tanggal mulai tidak valid',
        );
        $this->assertBadRequest(
            fn () => $service->create([
                'nama' => 'A',
                'kode' => 'A4',
                'tanggalMulai' => $end,
                'tanggalSelesai' => $end,
            ]),
            'Tanggal selesai harus setelah tanggal mulai',
        );
        $this->assertBadRequest(
            fn () => $service->create([
                'nama' => 'A',
                'kode' => 'A5',
                'tanggalMulai' => $end,
                'tanggalSelesai' => $start,
            ]),
            'Tanggal selesai harus setelah tanggal mulai',
        );

        $this->insertPeriode(['kode' => 'DUP']);
        $this->insertPeriode(['kode' => 'DELETED', 'deletedAt' => now()]);
        foreach (['DUP', 'DELETED'] as $kode) {
            $this->assertBadRequest(
                fn () => $service->create([
                    'nama' => 'Duplikat',
                    'kode' => $kode,
                    'tanggalMulai' => $start,
                    'tanggalSelesai' => $end,
                ]),
                'Kode periode sudah ada',
            );
        }

        $created = $service->create([
            'nama' => 'Baru',
            'kode' => 'BARU',
            'tanggalMulai' => $start.'T10:00:00+07:00',
            'tanggalSelesai' => $end,
        ]);
        $this->assertSame('AKTIF', $created['status']);
        $this->assertTrue($created['berjalan']);
        $this->assertStringStartsWith($start, $created['tanggalMulai']);
        $this->assertArrayNotHasKey('isCurrent', $created);

        $nonaktif = $service->create([
            'nama' => 'Nonaktif',
            'kode' => 'NONAKTIF-NEW',
            'status' => 'NONAKTIF',
            'tanggalMulai' => $start,
            'tanggalSelesai' => $end,
        ]);
        $this->assertFalse($nonaktif['berjalan']);
    }

    public function test_update_menolak_periode_terhapus_dan_memvalidasi_gabungan_tanggal(): void
    {
        $service = app(PeriodeService::class);
        $today = Time::todayJakarta();
        $id = $this->insertPeriode([
            'kode' => 'EDIT',
            'nama' => 'Lama',
            'tanggalMulai' => (clone $today)->modify('-5 days'),
            'tanggalSelesai' => (clone $today)->modify('+5 days'),
        ]);
        $deletedId = $this->insertPeriode(['deletedAt' => now()]);

        try {
            $service->update($deletedId, ['nama' => 'Tidak boleh']);
            $this->fail('Seharusnya menolak periode yang sudah dihapus.');
        } catch (ApiException $e) {
            $this->assertSame(404, $e->status);
        }

        $this->assertBadRequest(
            fn () => $service->update($id, ['nama' => '   ']),
            'Nama periode wajib diisi',
        );
        $this->assertBadRequest(
            fn () => $service->update($id, ['status' => 'SALAH']),
            'Status periode tidak valid',
        );
        $this->assertBadRequest(
            fn () => $service->update($id, ['kode' => 'GANTI']),
            'Kode periode tidak dapat diubah',
        );
        $this->assertBadRequest(
            fn () => $service->update($id, [
                'tanggalMulai' => (clone $today)->modify('+10 days')->format('Y-m-d'),
            ]),
            'Tanggal selesai harus setelah tanggal mulai',
        );
        $this->assertBadRequest(
            fn () => $service->update($id, [
                'tanggalSelesai' => (clone $today)->modify('-10 days')->format('Y-m-d'),
            ]),
            'Tanggal selesai harus setelah tanggal mulai',
        );

        $updated = $service->update($id, [
            'nama' => 'Baru',
            'kode' => 'EDIT',
            'tanggalSelesai' => (clone $today)->modify('+10 days')->format('Y-m-d'),
            'status' => 'AKTIF',
        ]);
        $this->assertSame('Baru', $updated['nama']);
        $this->assertTrue($updated['berjalan']);
        $this->assertStringStartsWith(
            (clone $today)->modify('+10 days')->format('Y-m-d'),
            $updated['tanggalSelesai'],
        );

        $nonaktif = $service->update($id, ['status' => 'NONAKTIF']);
        $this->assertFalse($nonaktif['berjalan']);
    }

    public function test_remove_menolak_semua_relasi_aktif_dan_bersifat_transaksional(): void
    {
        $service = app(PeriodeService::class);
        $tables = [
            'Schedule',
            'MataKuliah',
            'Attendance',
            'Booking',
            'Issue',
            'RecruitmentPeriod',
            'IncentiveRate',
            'JadwalTambahan',
            'Lab',
            'InventoryItem',
        ];

        foreach ($tables as $table) {
            $id = $this->insertPeriode();
            $this->insertRelasi($table, $id);

            $this->assertBadRequest(
                fn () => $service->remove($id),
                'masih memiliki data terkait',
            );

            $row = DB::table('Periode')->where('id', $id)->first();
            $this->assertNull($row->deletedAt, "Periode tidak boleh terhapus saat {$table} masih ada.");
            $this->assertSame('AKTIF', $row->status);
        }
    }

    public function test_remove_soft_delete_mengabaikan_relasi_terhapus_dan_menolak_penghapusan_ulang(): void
    {
        $service = app(PeriodeService::class);
        $id = $this->insertPeriode();
        foreach ([
            'Schedule',
            'MataKuliah',
            'Attendance',
            'Booking',
            'Issue',
            'IncentiveRate',
            'JadwalTambahan',
            'Lab',
            'InventoryItem',
        ] as $table) {
            $this->insertRelasi($table, $id, now());
        }

        $this->assertSame(['ok' => true], $service->remove($id));

        $row = DB::table('Periode')->where('id', $id)->first();
        $this->assertNotNull($row->deletedAt);
        $this->assertSame('NONAKTIF', $row->status);

        $this->assertBadRequest(
            fn () => $service->remove($id),
            'Periode sudah dihapus',
        );
    }

    public function test_users_periode_sync_mengikuti_status_dan_rentang_tanggal(): void
    {
        $sync = app(UsersPeriodeSyncService::class);
        $today = Time::todayJakarta();

        $runningId = $this->insertPeriode();
        $expiredId = $this->insertPeriode([
            'tanggalMulai' => (clone $today)->modify('-30 days'),
            'tanggalSelesai' => (clone $today)->modify('-1 day'),
        ]);
        $futureId = $this->insertPeriode([
            'tanggalMulai' => (clone $today)->modify('+1 day'),
            'tanggalSelesai' => (clone $today)->modify('+20 days'),
        ]);
        $nonaktifId = $this->insertPeriode(['status' => 'NONAKTIF']);

        $runningActive = $this->insertUser(['periodeId' => $runningId]);
        $runningAuto = $this->insertUser([
            'periodeId' => $runningId,
            'status' => 'INACTIVE',
            'periodeNonaktifAt' => now(),
        ]);
        $runningManual = $this->insertUser([
            'periodeId' => $runningId,
            'status' => 'INACTIVE',
            'periodeNonaktifAt' => null,
        ]);
        $expiredUser = $this->insertUser(['periodeId' => $expiredId]);
        $futureUser = $this->insertUser(['periodeId' => $futureId]);
        $nonaktifUser = $this->insertUser(['periodeId' => $nonaktifId]);

        $sync->sinkronPeriode($runningId);
        $this->assertSame('ACTIVE', DB::table('User')->where('id', $runningActive)->value('status'));
        $this->assertSame('ACTIVE', DB::table('User')->where('id', $runningAuto)->value('status'));
        $this->assertNull(DB::table('User')->where('id', $runningAuto)->value('periodeNonaktifAt'));
        $this->assertSame('INACTIVE', DB::table('User')->where('id', $runningManual)->value('status'));

        $sync->sinkronPeriode($expiredId);
        $expiredRow = DB::table('User')->where('id', $expiredUser)->first();
        $this->assertSame('INACTIVE', $expiredRow->status);
        $this->assertNotNull($expiredRow->periodeNonaktifAt);

        $sync->sinkronPeriode($futureId);
        $this->assertSame('INACTIVE', DB::table('User')->where('id', $futureUser)->value('status'));

        $sync->sinkronPeriode($nonaktifId);
        $this->assertSame('INACTIVE', DB::table('User')->where('id', $nonaktifUser)->value('status'));

        // Akun yatim yang periodenya sudah dihapus harus tersapu oleh sinkronisasi menyeluruh.
        $deletedPeriodeId = $this->insertPeriode([
            'status' => 'NONAKTIF',
            'deletedAt' => now(),
        ]);
        $orphan = $this->insertUser(['periodeId' => $deletedPeriodeId]);
        $sync->sinkronSemuaPeriode('test');
        $orphanRow = DB::table('User')->where('id', $orphan)->first();
        $this->assertSame('INACTIVE', $orphanRow->status);
        $this->assertNotNull($orphanRow->periodeNonaktifAt);
        $this->assertSame('ACTIVE', DB::table('User')->where('id', $runningActive)->value('status'));
    }

    public function test_perubahan_periode_lewat_service_menyinkronkan_akun(): void
    {
        $service = app(PeriodeService::class);
        $today = Time::todayJakarta();
        $id = $this->insertPeriode([
            'tanggalMulai' => (clone $today)->modify('-5 days'),
            'tanggalSelesai' => (clone $today)->modify('+5 days'),
        ]);
        $userId = $this->insertUser(['periodeId' => $id]);

        $service->update($id, ['status' => 'NONAKTIF']);
        $this->assertSame('INACTIVE', DB::table('User')->where('id', $userId)->value('status'));
        $this->assertNotNull(DB::table('User')->where('id', $userId)->value('periodeNonaktifAt'));

        $service->update($id, ['status' => 'AKTIF']);
        $this->assertSame('ACTIVE', DB::table('User')->where('id', $userId)->value('status'));
        $this->assertNull(DB::table('User')->where('id', $userId)->value('periodeNonaktifAt'));

        $service->update($id, [
            'tanggalMulai' => (clone $today)->modify('-30 days')->format('Y-m-d'),
            'tanggalSelesai' => (clone $today)->modify('-2 days')->format('Y-m-d'),
        ]);
        $this->assertSame('INACTIVE', DB::table('User')->where('id', $userId)->value('status'));

        $service->update($id, [
            'tanggalSelesai' => (clone $today)->modify('+10 days')->format('Y-m-d'),
        ]);
        $this->assertSame('ACTIVE', DB::table('User')->where('id', $userId)->value('status'));
    }

    public function test_api_periode_daftar_untuk_semua_peran_dan_pengelolaan_hanya_admin(): void
    {
        $this->withCredentials();
        $runningId = $this->insertPeriode(['kode' => 'RUN-API']);
        $adminId = $this->insertUser([
            'role' => 'ADMIN_SYSTEM',
            'scope' => 'TETAP',
            'periodeId' => null,
        ]);
        $koordinatorId = $this->insertUser([
            'role' => 'COORDINATOR',
            'scope' => 'TETAP',
            'periodeId' => null,
        ]);
        $instrukturId = $this->insertUser([
            'role' => 'INSTRUKTUR',
            'scope' => 'PER_PERIODE',
            'periodeId' => $runningId,
        ]);
        $adminToken = $this->tokenFor($adminId, 'ADMIN_SYSTEM');
        $koordinatorToken = $this->tokenFor($koordinatorId, 'COORDINATOR');
        $instrukturToken = $this->tokenFor($instrukturId, 'INSTRUKTUR');

        $this->getJson('/api/periode')->assertStatus(401);

        $list = $this->withUnencryptedCookie('access_token', $instrukturToken)
            ->getJson('/api/periode')
            ->assertOk();
        $row = collect($list->json())->firstWhere('id', $runningId);
        $this->assertNotNull($row);
        $this->assertTrue($row['berjalan']);
        $this->assertArrayNotHasKey('isCurrent', $row);

        $this->withUnencryptedCookie('access_token', $instrukturToken)
            ->getJson("/api/periode/{$runningId}")
            ->assertStatus(403);
        $this->withUnencryptedCookie('access_token', $koordinatorToken)
            ->getJson("/api/periode/{$runningId}")
            ->assertStatus(403);
        $this->withUnencryptedCookie('access_token', $instrukturToken)
            ->postJson('/api/periode', ['nama' => 'X'])
            ->assertStatus(403);
        $this->withUnencryptedCookie('access_token', $koordinatorToken)
            ->putJson("/api/periode/{$runningId}", ['nama' => 'X'])
            ->assertStatus(403);
        $this->withUnencryptedCookie('access_token', $koordinatorToken)
            ->deleteJson("/api/periode/{$runningId}")
            ->assertStatus(403);

        $this->withUnencryptedCookie('access_token', $adminToken)
            ->getJson("/api/periode/{$runningId}")
            ->assertOk()
            ->assertJsonPath('id', $runningId)
            ->assertJsonPath('berjalan', true)
            ->assertJsonMissingPath('isCurrent');

        $today = Time::todayJakarta();
        $created = $this->withUnencryptedCookie('access_token', $adminToken)
            ->postJson('/api/periode', [
                'nama' => 'Periode Baru',
                'kode' => 'NEW-API',
                'tanggalMulai' => (clone $today)->modify('-1 day')->format('Y-m-d'),
                'tanggalSelesai' => (clone $today)->modify('+1 day')->format('Y-m-d'),
            ])
            ->assertOk()
            ->assertJsonPath('nama', 'Periode Baru')
            ->assertJsonPath('berjalan', true);
        $newId = $created->json('id');
        $this->assertIsString($newId);

        $this->withUnencryptedCookie('access_token', $adminToken)
            ->putJson("/api/periode/{$newId}", ['nama' => 'Periode Diubah'])
            ->assertOk()
            ->assertJsonPath('nama', 'Periode Diubah');

        $this->withUnencryptedCookie('access_token', $adminToken)
            ->deleteJson("/api/periode/{$newId}")
            ->assertOk()
            ->assertJsonPath('ok', true);

        // Endpoint periode aktif manual sudah dihapus.
        $removedEndpoint = $this->withUnencryptedCookie('access_token', $adminToken)
            ->postJson("/api/periode/{$runningId}/current");
        $this->assertContains(
            $removedEndpoint->status(),
            [404, 405],
            'Endpoint periode aktif manual seharusnya tidak tersedia lagi.',
        );
    }
}
