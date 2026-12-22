<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Attendance;
use App\Models\IncentiveRate;
use App\Models\MataKuliah;
use App\Models\Periode;
use App\Models\Prodi;
use App\Support\PeranPengajar;
use App\Support\Time;
use Illuminate\Database\Eloquent\Model;

/**
 * Port dari apps/api/src/insentif/insentif.service.ts.
 *
 * Pengelolaan tarif insentif (khusus kaprodi) dan rekap pertemuan pengajar
 * untuk perhitungan insentif. Cakupan per peran dipertahankan persis seperti
 * sumber: KAPRODI hanya prodinya sendiri, INSTRUKTUR hanya barisnya sendiri,
 * ADMIN_SYSTEM seluruh prodi (opsional difilter prodiId).
 */
class InsentifService
{
    private const PERAN = ['INSTRUKTUR', 'ASISTEN_DOSEN'];

    private const PERAN_LABEL = [
        'INSTRUKTUR' => 'Instruktur',
        'ASISTEN_DOSEN' => 'Asisten Dosen',
    ];

    /** Penanda scan tim pengajar pada sesi instruktur. */
    private const TEAM_MARK = 'INSTRUKTUR_SESSION';

    private const BULAN_REGEX = '/^\d{4}-(0[1-9]|1[0-2])$/';

    public function __construct(private AuditService $audit) {}

    /**
     * Instruktur/asdos lebih baru memakai `role` langsung; akun lama menyimpan
     * penandanya di `subRoles`. Sama seperti aturan pada modul absensi.
     */
    private function scopeKey(string $prodiId, ?string $mataKuliahId, string $periodeId, string $peran): string
    {
        return implode('|', [$prodiId, $mataKuliahId ?: '*', $periodeId, $peran]);
    }

    /** Perbandingan string ala `localeCompare` (case-insensitive dulu, lalu byte). */
    private function cmp(string $a, string $b): int
    {
        $ci = strcasecmp($a, $b);

        return $ci !== 0 ? $ci : strcmp($a, $b);
    }

    /** Date → string ISO-8601 UTC ala `JSON.stringify(new Date(...))`. */
    private function isoDateTime(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return $value->copy()
            ->setTimezone(new \DateTimeZone('UTC'))
            ->format('Y-m-d\TH:i:s.v\Z');
    }

    /**
     * Cakupan data per peran. Mengembalikan ['prodiIds' => [], 'prodis' => [], 'selfId' => ?string].
     *
     * @param  array{sub?: string, role?: string, prodiId?: string|null}  $actor
     * @param  array<string, mixed>  $q
     */
    private function resolveScope(array $actor, array $q): array
    {
        $role = $actor['role'] ?? null;

        if ($role === 'KAPRODI') {
            if (empty($actor['prodiId'])) {
                throw ApiException::forbidden('Akun belum terhubung dengan program studi');
            }
            $prodi = Prodi::query()
                ->where('id', $actor['prodiId'])
                ->whereNull('deletedAt')
                ->first(['id', 'kode', 'nama']);
            if (! $prodi) {
                throw ApiException::forbidden('Program studi akun tidak ditemukan');
            }

            return ['prodiIds' => [$prodi->id], 'prodis' => [$this->prodiRef($prodi)], 'selfId' => null];
        }

        if ($role === 'INSTRUKTUR') {
            // Pengajar hanya melihat barisnya sendiri. Akun lama belum selalu memiliki
            // prodiId, sehingga cakupan prodi diambil dari seluruh prodi bila kosong.
            $query = Prodi::query()->whereNull('deletedAt');
            if (! empty($actor['prodiId'])) {
                $query->where('id', $actor['prodiId']);
            } else {
                $query->orderBy('nama');
            }
            $prodis = $query->get(['id', 'kode', 'nama'])
                ->map(fn (Prodi $p) => $this->prodiRef($p))
                ->values()
                ->all();

            return ['prodiIds' => array_column($prodis, 'id'), 'prodis' => $prodis, 'selfId' => $actor['sub'] ?? null];
        }

        if ($role === 'ADMIN_SYSTEM') {
            $prodis = Prodi::query()
                ->whereNull('deletedAt')
                ->orderBy('nama')
                ->get(['id', 'kode', 'nama'])
                ->map(fn (Prodi $p) => $this->prodiRef($p))
                ->values()
                ->all();
            if (! empty($q['prodiId'])) {
                $selected = array_values(array_filter($prodis, fn (array $p) => $p['id'] === $q['prodiId']));
                if (! $selected) {
                    throw ApiException::notFound('Prodi tidak ditemukan');
                }

                return ['prodiIds' => [$selected[0]['id']], 'prodis' => $selected, 'selfId' => null];
            }

            return ['prodiIds' => array_column($prodis, 'id'), 'prodis' => $prodis, 'selfId' => null];
        }

        throw ApiException::forbidden('Anda tidak memiliki akses ke insentif');
    }

    private function prodiRef(Prodi $prodi): array
    {
        return ['id' => $prodi->id, 'kode' => $prodi->kode, 'nama' => $prodi->nama];
    }

    /**
     * @return array{id: string, kode: string, nama: string}
     */
    private function resolvePeriode(?string $periodeId): array
    {
        $select = ['id', 'kode', 'nama'];

        if ($periodeId) {
            $found = Periode::query()
                ->where('id', $periodeId)
                ->whereNull('deletedAt')
                ->first($select);
            if (! $found) {
                throw ApiException::notFound('Periode tidak ditemukan');
            }

            return $this->periodeRef($found);
        }

        $current = Periode::berjalanSekarang();
        if ($current) {
            return $this->periodeRef($current);
        }

        $latest = Periode::query()
            ->whereNull('deletedAt')
            ->orderByDesc('tanggalMulai')
            ->first($select);
        if (! $latest) {
            throw ApiException::notFound('Periode belum tersedia');
        }

        return $this->periodeRef($latest);
    }

    private function periodeRef(Periode $periode): array
    {
        return [
            'id' => $periode->id,
            'kode' => $periode->kode,
            'nama' => $periode->nama,
        ];
    }

    /**
     * @param  array<string, mixed>  $actor
     * @param  array<string, mixed>  $q
     */
    private function meta(array $actor, array $q): array
    {
        $scope = $this->resolveScope($actor, $q);
        $periode = $this->resolvePeriode(isset($q['periodeId']) && is_string($q['periodeId']) ? $q['periodeId'] : null);

        $periodes = Periode::query()
            ->whereNull('deletedAt')
            ->orderByDesc('tanggalMulai')
            ->get(['id', 'kode', 'nama'])
            ->map(fn (Periode $p) => $this->periodeRef($p))
            ->values()
            ->all();

        $mataKuliah = MataKuliah::query()
            ->whereNull('deletedAt')
            ->whereIn('prodiId', $scope['prodiIds'])
            ->orderBy('kode')
            ->get(['id', 'kode', 'nama', 'prodiId'])
            ->map(fn (MataKuliah $m) => [
                'id' => $m->id,
                'kode' => $m->kode,
                'nama' => $m->nama,
                'prodiId' => $m->prodiId,
            ])
            ->values()
            ->all();

        return [
            'scope' => $scope,
            'periode' => $periode,
            'common' => [
                'prodis' => $scope['prodis'],
                'prodiId' => count($scope['prodis']) === 1 ? $scope['prodis'][0]['id'] : null,
                'periodes' => $periodes,
                'periodeId' => $periode['id'],
                'periode' => $periode,
                'mataKuliah' => $mataKuliah,
                'canWrite' => ($actor['role'] ?? null) === 'KAPRODI',
                'peranLabel' => self::PERAN_LABEL,
            ],
        ];
    }

    /**
     * @param  IncentiveRate&Model  $rate
     */
    private function serializeRate($rate): array
    {
        return [
            'id' => $rate->id,
            'prodiId' => $rate->prodiId,
            'prodi' => $this->rateRelation($rate, 'prodi'),
            'mataKuliahId' => $rate->mataKuliahId,
            'mataKuliah' => $this->rateRelation($rate, 'mataKuliah'),
            'periodeId' => $rate->periodeId,
            'periode' => $this->rateRelation($rate, 'periode'),
            'peran' => $rate->peran,
            'peranLabel' => self::PERAN_LABEL[$rate->peran] ?? $rate->peran,
            'nominalPerPertemuan' => $rate->nominalPerPertemuan,
            'nominalTransportasi' => $rate->nominalTransportasi ?? 0,
            'scopeKey' => $rate->scopeKey,
            'scope' => $rate->mataKuliahId ? 'Mata kuliah' : 'Default prodi',
            'createdBy' => $rate->createdBy,
            'updatedBy' => $rate->updatedBy,
            'updatedAt' => $this->isoDateTime($rate->updatedAt),
        ];
    }

    /**
     * Relasi hanya ikut bila benar-benar di-include (seperti Prisma); relasi
     * yang belum dimuat dianggap null, bukan lazy-load.
     */
    private function rateRelation($rate, string $relation): ?array
    {
        if (! $rate->relationLoaded($relation)) {
            return null;
        }
        $related = $rate->getRelation($relation);
        if (! $related) {
            return null;
        }

        return ['id' => $related->id, 'kode' => $related->kode, 'nama' => $related->nama];
    }

    /**
     * @param  array<string, mixed>  $actor
     * @param  array<string, mixed>  $q
     */
    public function rates(array $actor, array $q): array
    {
        ['scope' => $scope, 'common' => $common] = $this->meta($actor, $q);

        $rates = IncentiveRate::query()
            ->whereNull('IncentiveRate.deletedAt')
            ->whereIn('IncentiveRate.prodiId', $scope['prodiIds'])
            ->where('IncentiveRate.periodeId', $common['periodeId'])
            ->with(['prodi:id,kode,nama', 'mataKuliah:id,kode,nama', 'periode:id,kode,nama'])
            ->get();

        // Urutan Prisma: prodi.nama asc, peran asc, mataKuliahId asc (NULL terakhir).
        $prodiNames = [];
        foreach ($scope['prodis'] as $p) {
            $prodiNames[$p['id']] = $p['nama'];
        }
        $list = $rates->all();
        usort($list, function (IncentiveRate $a, IncentiveRate $b) use ($prodiNames): int {
            $prodiA = $prodiNames[$a->prodiId] ?? '';
            $prodiB = $prodiNames[$b->prodiId] ?? '';
            if ($prodiA !== $prodiB) {
                return $this->cmp($prodiA, $prodiB);
            }
            if ((string) $a->peran !== (string) $b->peran) {
                return $this->cmp((string) $a->peran, (string) $b->peran);
            }
            if ($a->mataKuliahId === $b->mataKuliahId) {
                return 0;
            }
            if ($a->mataKuliahId === null) {
                return 1;
            }
            if ($b->mataKuliahId === null) {
                return -1;
            }

            return $this->cmp((string) $a->mataKuliahId, (string) $b->mataKuliahId);
        });

        return array_merge($common, [
            'rates' => array_map(fn (IncentiveRate $r) => $this->serializeRate($r), $list),
        ]);
    }

    /**
     * @param  array<string, mixed>  $actor
     * @param  array<string, mixed>  $body
     */
    public function upsertRate(array $actor, array $body)
    {
        if (($actor['role'] ?? null) !== 'KAPRODI') {
            throw ApiException::forbidden('Hanya kepala prodi yang dapat mengatur tarif insentif');
        }
        $scope = $this->resolveScope($actor, []);

        $periodeId = $body['periodeId'] ?? null;
        if (! is_string($periodeId) || $periodeId === '') {
            throw ApiException::badRequest('Periode wajib dipilih');
        }
        $this->resolvePeriode($periodeId);

        $peran = $body['peran'] ?? null;
        if (! in_array($peran, self::PERAN, true)) {
            throw ApiException::badRequest('Peran harus INSTRUKTUR atau ASISTEN_DOSEN');
        }

        $hasNominal = array_key_exists('nominalPerPertemuan', $body) && $body['nominalPerPertemuan'] !== null;
        $hasTransportasi = array_key_exists('nominalTransportasi', $body) && $body['nominalTransportasi'] !== null;

        $nominal = null;
        if ($hasNominal) {
            $nominal = $this->parseNominal($body['nominalPerPertemuan'], 'Nominal harus bilangan bulat tidak negatif');
        } elseif (! $hasTransportasi) {
            throw ApiException::badRequest('Nominal wajib diisi');
        }

        $mataKuliahId = null;
        if (! empty($body['mataKuliahId'])) {
            if (! is_string($body['mataKuliahId'])) {
                throw ApiException::badRequest('Mata kuliah tidak valid');
            }
            $course = MataKuliah::query()
                ->where('id', $body['mataKuliahId'])
                ->whereNull('deletedAt')
                ->where('prodiId', $scope['prodiIds'][0])
                ->first(['id']);
            if (! $course) {
                throw ApiException::notFound('Mata kuliah tidak ditemukan');
            }
            $mataKuliahId = $course->id;
        }

        $nominalTransportasi = null;
        if ($hasTransportasi) {
            $nominalTransportasi = $this->parseNominal(
                $body['nominalTransportasi'],
                'Nominal transportasi harus bilangan bulat tidak negatif',
            );
            if ($peran !== 'INSTRUKTUR' || $mataKuliahId) {
                throw ApiException::badRequest('Transportasi hanya berlaku untuk tarif default prodi peran instruktur');
            }
        }

        $key = $this->scopeKey($scope['prodiIds'][0], $mataKuliahId, $periodeId, (string) $peran);
        // findUnique tanpa filter deletedAt (unik di level database).
        $existing = IncentiveRate::query()->where('scopeKey', $key)->first();
        // Snapshot lama sebelum berubah: relasi tidak di-include (sama seperti NestJS).
        $oldValue = $existing ? $this->serializeRate($existing) : null;

        $data = [
            'updatedBy' => $actor['sub'] ?? null,
            'updatedAt' => new \DateTime('now', new \DateTimeZone('UTC')),
        ];
        if ($hasNominal) {
            $data['nominalPerPertemuan'] = $nominal;
        }
        if ($hasTransportasi) {
            $data['nominalTransportasi'] = $nominalTransportasi;
        }

        if ($existing) {
            $existing->update($data);
            $saved = $existing;
        } else {
            $saved = IncentiveRate::create([
                'prodiId' => $scope['prodiIds'][0],
                'mataKuliahId' => $mataKuliahId,
                'periodeId' => $periodeId,
                'peran' => $peran,
                'nominalPerPertemuan' => $nominal ?? 0,
                'nominalTransportasi' => $nominalTransportasi ?? 0,
                'scopeKey' => $key,
                'createdBy' => $actor['sub'] ?? null,
                'updatedBy' => $actor['sub'] ?? null,
            ]);
        }
        $saved->load(['prodi:id,kode,nama', 'mataKuliah:id,kode,nama', 'periode:id,kode,nama']);

        $this->audit->log([
            'actorId' => $actor['sub'] ?? '',
            'action' => $existing ? 'UPDATE_INCENTIVE_RATE' : 'CREATE_INCENTIVE_RATE',
            'objectType' => 'IncentiveRate',
            'objectId' => $saved->id,
            'oldValue' => $oldValue,
            'newValue' => $this->serializeRate($saved),
        ]);

        return $this->serializeRate($saved);
    }

    /** Number(value) ala JS lalu validasi bilangan bulat tak negatif. */
    private function parseNominal(mixed $raw, string $message): int
    {
        $value = is_numeric($raw) ? (float) $raw : NAN;
        if (! is_finite($value) || floor($value) != $value || $value < 0) {
            throw ApiException::badRequest($message);
        }

        return (int) $value;
    }

    /**
     * @param  array<string, mixed>  $actor
     */
    public function removeRate(array $actor, string $id): array
    {
        if (($actor['role'] ?? null) !== 'KAPRODI') {
            throw ApiException::forbidden('Hanya kepala prodi yang dapat mengatur tarif insentif');
        }
        $rate = IncentiveRate::query()->where('id', $id)->whereNull('deletedAt')->first();
        if (! $rate) {
            throw ApiException::notFound('Tarif insentif tidak ditemukan');
        }
        if (empty($actor['prodiId']) || $rate->prodiId !== $actor['prodiId']) {
            throw ApiException::forbidden('Tarif insentif di luar program studi Anda');
        }
        // Prisma `delete` = hapus fisik.
        $rate->delete();
        $this->audit->log([
            'actorId' => $actor['sub'] ?? '',
            'action' => 'DELETE_INCENTIVE_RATE',
            'objectType' => 'IncentiveRate',
            'objectId' => $id,
            'oldValue' => $this->serializeRate($rate),
        ]);

        return ['ok' => true];
    }

    /**
     * @param  array<string, mixed>  $actor
     * @param  array<string, mixed>  $q
     */
    public function rekap(array $actor, array $q): array
    {
        ['scope' => $scope, 'common' => $common] = $this->meta($actor, $q);

        $query = Attendance::query()
            ->whereNull('Attendance.deletedAt')
            ->where('qrTokenScanned', self::TEAM_MARK)
            ->where('status', 'HADIR')
            ->whereNotNull('validatedBy')
            ->whereNotNull('kaprodiValidatedAt')
            ->whereIn('Attendance.prodiId', $scope['prodiIds'])
            ->where('Attendance.periodeId', $common['periodeId']);

        if (! empty($q['mataKuliahId'])) {
            $course = MataKuliah::query()
                ->where('id', $q['mataKuliahId'])
                ->whereNull('deletedAt')
                ->whereIn('prodiId', $scope['prodiIds'])
                ->first(['id']);
            if (! $course) {
                throw ApiException::notFound('Mata kuliah tidak ditemukan');
            }
            $query->whereHas('sesi', fn ($sesi) => $sesi->where('mataKuliahId', $course->id));
        }
        if (! empty($scope['selfId'])) {
            // Instruktur melihat barisnya sendiri (userId) dan baris asisten
            // dosen (userId null) dari mata kuliah yang ia ampu.
            $query->where(function ($q) use ($scope) {
                $q->where('Attendance.userId', $scope['selfId'])
                    ->orWhere(function ($q2) use ($scope) {
                        $q2->whereNull('Attendance.userId')
                            ->whereHas('sesi.course', fn ($c) => $c->where('instrukturId', $scope['selfId']));
                    });
            });
        }

        if (! empty($q['bulan'])) {
            if (! preg_match(self::BULAN_REGEX, (string) $q['bulan'])) {
                throw ApiException::badRequest('Bulan harus berformat YYYY-MM');
            }
            [$year, $month] = array_map('intval', explode('-', (string) $q['bulan']));
            $start = new \DateTime(sprintf('%04d-%02d-01 00:00:00', $year, $month), new \DateTimeZone('UTC'));
            $end = (clone $start)->modify('+1 month');
            $query->where('Attendance.tanggal', '>=', $start)->where('Attendance.tanggal', '<', $end);
        }

        $dariRaw = $q['pertemuanDari'] ?? null;
        $sampaiRaw = $q['pertemuanSampai'] ?? null;
        if ($dariRaw !== null || $sampaiRaw !== null) {
            $dari = $dariRaw !== null ? $this->numberOrNull($dariRaw) : null;
            $sampai = $sampaiRaw !== null ? $this->numberOrNull($sampaiRaw) : null;
            if ($dari !== null && (! is_finite($dari) || floor($dari) != $dari || $dari < 1)) {
                throw ApiException::badRequest('Pertemuan dari harus bilangan bulat positif');
            }
            if ($sampai !== null && (! is_finite($sampai) || floor($sampai) != $sampai || $sampai < 1)) {
                throw ApiException::badRequest('Pertemuan sampai harus bilangan bulat positif');
            }
            if ($dari !== null && $sampai !== null && $dari > $sampai) {
                throw ApiException::badRequest('Pertemuan dari tidak boleh lebih besar dari pertemuan sampai');
            }
            if ($dari !== null) {
                $query->where('pertemuanKe', '>=', (int) $dari);
            }
            if ($sampai !== null) {
                $query->where('pertemuanKe', '<=', (int) $sampai);
            }
        }

        $attendances = $query
            ->with([
                'user' => fn ($q) => $q->select(['id', 'nama', 'email', 'role', 'subRoles']),
                'sesi' => fn ($q) => $q->select(['id', 'kelas', 'jamMulai', 'jamSelesai', 'mataKuliahId', 'labId']),
                'sesi.lab' => fn ($q) => $q->select(['id', 'kode']),
                'sesi.course' => fn ($q) => $q->select(['id', 'kode', 'nama', 'prodiId']),
            ])
            ->orderByDesc('Attendance.tanggal')
            ->orderByDesc('Attendance.pertemuanKe')
            ->orderByDesc('Attendance.scannedAt')
            ->get();

        $rates = IncentiveRate::query()
            ->whereNull('deletedAt')
            ->whereIn('prodiId', $scope['prodiIds'])
            ->where('periodeId', $common['periodeId'])
            ->get(['prodiId', 'mataKuliahId', 'peran', 'nominalPerPertemuan', 'nominalTransportasi']);

        $rateMap = [];
        // Transportasi hanya memakai tarif default prodi untuk instruktur, bukan override MK.
        $transportMap = [];
        foreach ($rates as $r) {
            $rateMap[$this->scopeKey($r->prodiId, $r->mataKuliahId, $common['periodeId'], (string) $r->peran)]
                = $r->nominalPerPertemuan;
            if ($r->peran === 'INSTRUKTUR' && ! $r->mataKuliahId && ($r->nominalTransportasi ?? 0) > 0) {
                $transportMap[$r->prodiId] = $r->nominalTransportasi;
            }
        }

        $buckets = [];
        $seenMeeting = [];

        foreach ($attendances as $a) {
            $course = $a->sesi?->course;
            if (! $course) {
                continue;
            }

            // Asisten dosen: userId null, asistenNama terisi (data teks, bukan User).
            if ($a->userId) {
                $peran = PeranPengajar::peran($a->user);
                if (! $peran) {
                    continue;
                }
                $identity = $a->userId;
                $userData = [
                    'id' => $a->user->id,
                    'nama' => $a->user->nama,
                    'email' => $a->user->email,
                ];
            } else {
                $peran = 'ASISTEN_DOSEN';
                $identity = $a->asistenNama;
                $userData = [
                    'id' => null,
                    'nama' => $a->asistenNama,
                    'email' => null,
                ];
            }

            $meetingKey = implode('|', [
                $identity,
                $a->sesiId,
                Time::isoDate($a->tanggal),
                $a->pertemuanKe !== null ? $a->pertemuanKe : '*',
            ]);
            if (isset($seenMeeting[$meetingKey])) {
                continue;
            }
            $seenMeeting[$meetingKey] = true;

            $bucketKey = implode('|', [$identity, $course->id, $peran]);
            if (! isset($buckets[$bucketKey])) {
                $buckets[$bucketKey] = [
                    'key' => $bucketKey,
                    'prodiId' => $a->prodiId ?: ($course->prodiId ?: ''),
                    'user' => $userData,
                    'peran' => $peran,
                    'mataKuliah' => [
                        'id' => $course->id,
                        'kode' => $course->kode,
                        'nama' => $course->nama,
                    ],
                    'pertemuan' => [],
                ];
            }
            $buckets[$bucketKey]['pertemuan'][] = [
                'id' => $a->id,
                'tanggal' => Time::isoDate($a->tanggal),
                'pertemuanKe' => $a->pertemuanKe,
                'kelas' => $a->sesi->kelas,
                'labKode' => $a->sesi?->lab?->kode ?: '',
                'jamMulai' => $a->sesi->jamMulai,
                'jamSelesai' => $a->sesi->jamSelesai,
                'materi' => $a->materi,
                'validatedAt' => $this->isoDateTime($a->validatedAt),
                'kaprodiValidatedAt' => $this->isoDateTime($a->kaprodiValidatedAt),
            ];
        }

        $prodiMap = [];
        foreach ($scope['prodis'] as $p) {
            $prodiMap[$p['id']] = $p;
        }
        $search = is_string($q['search'] ?? null) ? mb_strtolower(trim($q['search'])) : '';

        $rows = [];
        foreach ($buckets as $bucket) {
            $overrideKey = $this->scopeKey($bucket['prodiId'], $bucket['mataKuliah']['id'], $common['periodeId'], $bucket['peran']);
            $defaultKey = $this->scopeKey($bucket['prodiId'], null, $common['periodeId'], $bucket['peran']);
            $override = array_key_exists($overrideKey, $rateMap) ? $rateMap[$overrideKey] : null;
            $fallback = array_key_exists($defaultKey, $rateMap) ? $rateMap[$defaultKey] : null;
            $tarif = $override ?? $fallback;
            $pertemuanCount = count($bucket['pertemuan']);
            $rows[] = [
                'key' => $bucket['key'],
                'prodiId' => $bucket['prodiId'],
                'prodi' => $prodiMap[$bucket['prodiId']] ?? null,
                'user' => $bucket['user'],
                'peran' => $bucket['peran'],
                'peranLabel' => self::PERAN_LABEL[$bucket['peran']],
                'mataKuliah' => $bucket['mataKuliah'],
                'pertemuanCount' => $pertemuanCount,
                'tarif' => $tarif,
                'tarifSumber' => $override !== null ? 'override' : ($fallback !== null ? 'default' : null),
                'belumDiatur' => $tarif === null,
                'tarifTransportasi' => $bucket['peran'] === 'INSTRUKTUR' ? ($transportMap[$bucket['prodiId']] ?? 0) : 0,
                'total' => ($tarif ?? 0) * $pertemuanCount,
                'pertemuan' => $bucket['pertemuan'],
            ];
        }

        if ($search !== '') {
            $rows = array_values(array_filter($rows, fn (array $row) => str_contains(
                mb_strtolower(implode(' ', [
                    $row['user']['nama'],
                    $row['user']['email'],
                    $row['mataKuliah']['kode'],
                    $row['mataKuliah']['nama'],
                    $row['peranLabel'],
                ])),
                $search,
            )));
        }

        usort($rows, function (array $a, array $b): int {
            $prodiA = isset($a['prodi']['nama']) ? $a['prodi']['nama'] : '';
            $prodiB = isset($b['prodi']['nama']) ? $b['prodi']['nama'] : '';
            if ($prodiA !== $prodiB) {
                return $this->cmp($prodiA, $prodiB);
            }
            if ($a['mataKuliah']['kode'] !== $b['mataKuliah']['kode']) {
                return $this->cmp($a['mataKuliah']['kode'], $b['mataKuliah']['kode']);
            }
            if ($a['user']['nama'] !== $b['user']['nama']) {
                return $this->cmp($a['user']['nama'], $b['user']['nama']);
            }

            return $this->cmp($a['peran'], $b['peran']);
        });

        // Transport dihitung sekali per pengajar per hari, bukan per sesi/kelas.
        // Bila pengajar mencakup beberapa prodi, pakai tarif transport tertinggi
        // agar satu hari tetap satu kali bayar dan hasilnya deterministik.
        $hariTransportasi = [];
        foreach ($rows as $row) {
            if ($row['peran'] !== 'INSTRUKTUR' || $row['tarifTransportasi'] <= 0) {
                continue;
            }
            $uid = $row['user']['id'];
            if (! isset($hariTransportasi[$uid])) {
                $hariTransportasi[$uid] = ['tarif' => $row['tarifTransportasi'], 'tanggal' => []];
            } elseif ($row['tarifTransportasi'] > $hariTransportasi[$uid]['tarif']) {
                $hariTransportasi[$uid]['tarif'] = $row['tarifTransportasi'];
            }
            foreach ($row['pertemuan'] as $pertemuan) {
                $hariTransportasi[$uid]['tanggal'][$pertemuan['tanggal']] = true;
            }
        }
        $totalTransportasi = 0;
        foreach ($hariTransportasi as $entry) {
            $totalTransportasi += $entry['tarif'] * count($entry['tanggal']);
        }

        $summary = [
            'totalPertemuan' => array_sum(array_map(fn (array $r) => $r['pertemuanCount'], $rows)),
            'totalNominal' => array_sum(array_map(fn (array $r) => $r['total'], $rows)) + $totalTransportasi,
            'totalTransportasi' => $totalTransportasi,
            'pengajarCount' => count($rows),
            'mataKuliahCount' => count(array_unique(array_map(fn (array $r) => $r['mataKuliah']['id'], $rows))),
            'belumDiaturCount' => count(array_filter($rows, fn (array $r) => $r['belumDiatur'])),
        ];

        return array_merge($common, [
            'canWrite' => ($actor['role'] ?? null) === 'KAPRODI',
            'summary' => $summary,
            'rows' => $rows,
        ]);
    }

    /** Number(query) ala JS: non-numerik menjadi NaN. */
    private function numberOrNull(mixed $raw): float
    {
        return is_numeric($raw) ? (float) $raw : NAN;
    }

    /**
     * Berkas Excel memakai data rekap yang sama dengan layar, sehingga filter
     * prodi, mata kuliah, bulan, dan pencarian selalu identik dengan tampilan.
     *
     * @param  array<string, mixed>  $actor
     * @param  array<string, mixed>  $q
     * @return array{buffer: string, filename: string}
     */
    public function exportXlsx(array $actor, array $q): array
    {
        $data = $this->rekap($actor, $q);

        // Tarif hanya boleh dibaca kaprodi; pengajar tetap mendapat rekap
        // pribadinya tanpa lembar tarif.
        $canReadRates = ($actor['role'] ?? null) === 'KAPRODI';
        $rates = $canReadRates ? ($this->rates($actor, $q)['rates']) : [];

        $prodiIds = array_map(fn (array $p) => $p['id'], $data['prodis']);
        $kaprodiByProdi = [];
        if (count($prodiIds) > 0) {
            $kaprodiRows = Prodi::query()
                ->whereIn('id', $prodiIds)
                ->with(['kaprodi:id,nama'])
                ->get(['id']);
            foreach ($kaprodiRows as $prodi) {
                $kaprodiByProdi[$prodi->id] = $prodi->kaprodi?->nama ?: null;
            }
        }

        $options = [
            'rates' => $rates,
            'filters' => [
                'prodiId' => is_string($q['prodiId'] ?? null) ? $q['prodiId'] : null,
                'mataKuliahId' => is_string($q['mataKuliahId'] ?? null) ? $q['mataKuliahId'] : null,
                'bulan' => is_string($q['bulan'] ?? null) ? $q['bulan'] : null,
                'pertemuanDari' => is_string($q['pertemuanDari'] ?? null) ? (float) $q['pertemuanDari'] : null,
                'pertemuanSampai' => is_string($q['pertemuanSampai'] ?? null) ? (float) $q['pertemuanSampai'] : null,
                'search' => is_string($q['search'] ?? null) ? trim($q['search']) : null,
            ],
            'kaprodiByProdi' => $kaprodiByProdi,
            'printedAt' => new \DateTime('now', new \DateTimeZone('UTC')),
        ];

        $buffer = InsentifWorkbook::build($data, $options);

        return ['buffer' => $buffer, 'filename' => InsentifWorkbook::filename($data, $options)];
    }
}
