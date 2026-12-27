<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Program;
use App\Models\ProgramField;
use App\Models\ProgramSubmission;
use App\Models\ProgramSubmissionValue;
use App\Models\User;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Program/kegiatan fakultas beserta field pendaftaran dinamis dan
 * penyimpanan jawaban pendaftar dari halaman informasi publik.
 */
class ProgramService
{
    private const STATUSES = ['DIBUKA', 'DITUTUP'];

    private const FIELD_TYPES = ['TEXT', 'TEXTAREA', 'NUMBER', 'EMAIL', 'DATE', 'FILE'];

    public function __construct(
        private AuditService $audit,
        private NotificationsService $notif,
    ) {}

    // ── Publik ────────────────────────────────────────────────────────────

    /** Semua program aktif untuk halaman informasi publik (pendaftaran dibuka lebih dulu). */
    public function findPublicPrograms(): array
    {
        $programs = Program::query()
            ->notDeleted()
            ->with(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')])
            ->orderByDesc('createdAt')
            ->orderByDesc('id')
            ->get();

        $open = [];
        $closed = [];
        foreach ($programs as $program) {
            $data = $this->serializeProgram($program);
            if ($data['bisaDaftar']) {
                $open[] = $data;
            } else {
                $closed[] = $data;
            }
        }

        return array_merge($open, $closed);
    }

    /**
     * Kirim pendaftaran publik. Jawaban hanya disimpan untuk field yang
     * terdaftar pada program; field wajib dan format nilainya divalidasi.
     */
    public function submitPublic(string $programId, array $payload): array
    {
        $program = Program::query()
            ->notDeleted()
            ->with(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')])
            ->find($programId);

        if (! $program) {
            throw ApiException::notFound('Program tidak ditemukan');
        }
        if ($program->status !== 'DIBUKA') {
            throw ApiException::badRequest('Pendaftaran program sudah ditutup');
        }
        if ($this->isDeadlinePassed($program)) {
            throw ApiException::badRequest('Tenggat pendaftaran sudah lewat');
        }
        if ($program->fields->isEmpty()) {
            throw ApiException::badRequest('Formulir pendaftaran program belum tersedia');
        }

        $valuesInput = $payload['values'] ?? [];
        if (! is_array($valuesInput) || ($valuesInput !== [] && array_is_list($valuesInput))) {
            throw ApiException::badRequest('Data pendaftaran tidak valid');
        }

        $fileNamesInput = $payload['fileNames'] ?? [];
        if (! is_array($fileNamesInput) || ($fileNamesInput !== [] && array_is_list($fileNamesInput))) {
            throw ApiException::badRequest('Data nama berkas tidak valid');
        }

        $prepared = [];
        foreach ($program->fields as $index => $field) {
            $raw = $valuesInput[$field->id] ?? null;
            if (is_array($raw) || is_object($raw)) {
                throw ApiException::badRequest("Nilai {$field->label} tidak valid");
            }
            $value = $raw === null ? '' : trim((string) $raw);
            $label = $field->label;

            if ($value === '') {
                if ($field->wajib) {
                    throw ApiException::badRequest("{$label} wajib diisi");
                }

                continue;
            }

            $namaBerkas = null;
            switch ($field->tipe) {
                case 'TEXT':
                    if (mb_strlen($value) > 500) {
                        throw ApiException::badRequest("{$label} maksimal 500 karakter");
                    }
                    break;
                case 'TEXTAREA':
                    if (mb_strlen($value) > 5000) {
                        throw ApiException::badRequest("{$label} maksimal 5000 karakter");
                    }
                    break;
                case 'NUMBER':
                    if (! is_numeric($value) || mb_strlen($value) > 60) {
                        throw ApiException::badRequest("{$label} harus berupa angka");
                    }
                    break;
                case 'EMAIL':
                    if (mb_strlen($value) > 254 || ! filter_var($value, FILTER_VALIDATE_EMAIL)) {
                        throw ApiException::badRequest("Format {$label} tidak valid");
                    }
                    break;
                case 'DATE':
                    if (! $this->isValidDateOnly($value)) {
                        throw ApiException::badRequest("Format {$label} tidak valid");
                    }
                    break;
                case 'FILE':
                    if (
                        mb_strlen($value) > 500
                        || str_contains($value, '..')
                        || ! preg_match('#^/uploads/[A-Za-z0-9._-]+$#', $value)
                    ) {
                        throw ApiException::badRequest("{$label} harus berupa berkas yang sudah diunggah");
                    }
                    $rawName = $fileNamesInput[$field->id] ?? null;
                    if ($rawName !== null && $rawName !== '') {
                        if (! is_string($rawName) && ! is_int($rawName)) {
                            throw ApiException::badRequest("Nama berkas {$label} tidak valid");
                        }
                        $namaBerkas = mb_substr(
                            basename(str_replace('\\', '/', trim((string) $rawName))),
                            0,
                            180,
                        );
                    }
                    if ($namaBerkas === null || $namaBerkas === '') {
                        $namaBerkas = basename($value);
                    }
                    break;
                default:
                    throw ApiException::badRequest("Tipe field {$label} tidak didukung");
            }

            $prepared[] = [
                'fieldId' => $field->id,
                'label' => $label,
                'tipe' => $field->tipe,
                'nilai' => $value,
                'namaBerkas' => $namaBerkas,
                'urutan' => $index,
            ];
        }

        $submission = DB::transaction(function () use ($program, $prepared) {
            $submission = ProgramSubmission::create([
                'programId' => $program->id,
                'createdAt' => now(),
            ]);
            foreach ($prepared as $value) {
                ProgramSubmissionValue::create($value + ['submissionId' => $submission->id]);
            }

            $recipients = User::query()
                ->whereIn('role', ['ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI'])
                ->where('status', 'ACTIVE')
                ->whereNull('deletedAt')
                ->get(['id']);
            foreach ($recipients as $recipient) {
                $this->notif->create(
                    $recipient->id,
                    'PROGRAM_PENDAFTARAN',
                    "Pendaftaran baru untuk program {$program->judul}",
                );
            }

            return $submission;
        });

        return [
            'id' => $submission->id,
            'message' => 'Pendaftaran berhasil dikirim',
        ];
    }

    // ── Pengelolaan ───────────────────────────────────────────────────────

    public function listAdmin(?string $search = null): array
    {
        $query = Program::query()
            ->notDeleted()
            ->with(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')])
            ->withCount('submissions')
            ->orderByDesc('createdAt')
            ->orderByDesc('id');

        $keyword = trim((string) $search);
        if ($keyword !== '') {
            $pattern = '%'.addcslashes($keyword, '%_\\').'%';
            $query->where(function ($q) use ($pattern) {
                $q->whereRaw('LOWER("judul") LIKE LOWER(?) ESCAPE ?', [$pattern, '\\'])
                    ->orWhereRaw('LOWER(COALESCE("kategori", \'\')) LIKE LOWER(?) ESCAPE ?', [$pattern, '\\']);
            });
        }

        return $query->get()
            ->map(fn (Program $program) => $this->serializeProgram($program, true))
            ->all();
    }

    public function findAdmin(string $id): array
    {
        return $this->serializeProgram($this->findProgramOrFail($id), true);
    }

    public function create(array $data, string $actorId): array
    {
        $attributes = $this->buildAttributes($data, null);
        $fields = $this->normalizeFields($data['fields'] ?? [], null) ?? [];

        $program = DB::transaction(function () use ($attributes, $fields, $actorId) {
            $program = Program::create($attributes);
            $this->syncFields($program, $fields);
            $program->refresh()->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
            $program->loadCount('submissions');

            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'CREATE_PROGRAM',
                'objectType' => 'Program',
                'objectId' => $program->id,
                'newValue' => $this->serializeProgram($program, true),
            ]);

            return $program;
        });

        return $this->serializeProgram($program, true);
    }

    public function update(string $id, array $data, string $actorId): array
    {
        $program = $this->findProgramOrFail($id);
        $program->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
        $program->loadCount('submissions');
        $before = $this->serializeProgram($program, true);

        $attributes = $this->buildAttributes($data, $program);
        $fields = array_key_exists('fields', $data)
            ? ($this->normalizeFields($data['fields'] === null ? [] : $data['fields'], $program) ?? [])
            : null;

        $program = DB::transaction(function () use ($program, $attributes, $fields, $before, $actorId) {
            if ($attributes !== []) {
                $program->update($attributes);
            }
            $this->syncFields($program, $fields);
            $program->refresh()->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
            $program->loadCount('submissions');

            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'UPDATE_PROGRAM',
                'objectType' => 'Program',
                'objectId' => $program->id,
                'oldValue' => $before,
                'newValue' => $this->serializeProgram($program, true),
            ]);

            return $program;
        });

        return $this->serializeProgram($program, true);
    }

    public function updateStatus(string $id, mixed $rawStatus, string $actorId): array
    {
        $program = $this->findProgramOrFail($id);
        $status = is_string($rawStatus) ? strtoupper(trim($rawStatus)) : '';
        if (! in_array($status, self::STATUSES, true)) {
            throw ApiException::badRequest('Status program tidak valid. Gunakan: '.implode(', ', self::STATUSES));
        }

        $oldStatus = $program->status;
        $program->update(['status' => $status]);
        $program->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
        $program->loadCount('submissions');

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_PROGRAM_STATUS',
            'objectType' => 'Program',
            'objectId' => $program->id,
            'oldValue' => ['status' => $oldStatus],
            'newValue' => ['status' => $status],
        ]);

        return $this->serializeProgram($program, true);
    }

    public function delete(string $id, string $actorId): array
    {
        $program = $this->findProgramOrFail($id);
        $program->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
        $program->loadCount('submissions');
        $before = $this->serializeProgram($program, true);

        $program->update(['deletedAt' => now()]);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'DELETE_PROGRAM',
            'objectType' => 'Program',
            'objectId' => $program->id,
            'oldValue' => $before,
            'newValue' => ['deletedAt' => $program->deletedAt?->toJSON()],
        ]);

        return ['ok' => true];
    }

    public function listSubmissions(string $programId): array
    {
        $program = Program::query()->notDeleted()->find($programId);
        if (! $program) {
            throw ApiException::notFound('Program tidak ditemukan');
        }

        return ProgramSubmission::query()
            ->where('programId', $programId)
            ->with(['values' => fn ($q) => $q->orderBy('urutan')->orderBy('id')])
            ->orderByDesc('createdAt')
            ->orderByDesc('id')
            ->get()
            ->map(fn (ProgramSubmission $submission) => [
                'id' => $submission->id,
                'programId' => $submission->programId,
                'createdAt' => $submission->createdAt?->toJSON(),
                'values' => $submission->values->map(fn (ProgramSubmissionValue $value) => [
                    'id' => $value->id,
                    'fieldId' => $value->fieldId,
                    'label' => $value->label,
                    'tipe' => $value->tipe,
                    'nilai' => $value->nilai,
                    'namaBerkas' => $value->namaBerkas,
                ])->all(),
            ])
            ->all();
    }

    // ── Internal ──────────────────────────────────────────────────────────

    private function findProgramOrFail(string $id): Program
    {
        $program = Program::query()->notDeleted()->find($id);
        if (! $program) {
            throw ApiException::notFound('Program tidak ditemukan');
        }

        return $program;
    }

    private function isRegistrationOpen(Program $program): bool
    {
        return $program->status === 'DIBUKA' && ! $this->isDeadlinePassed($program);
    }

    private function isDeadlinePassed(Program $program): bool
    {
        if (! $program->tenggatPendaftaran) {
            return false;
        }

        $deadlineDate = $program->tenggatPendaftaran->format('Y-m-d');
        $today = CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d');

        return $deadlineDate < $today;
    }

    private function serializeProgram(Program $program, bool $admin = false): array
    {
        if (! $program->relationLoaded('fields')) {
            $program->load(['fields' => fn ($q) => $q->orderBy('urutan')->orderBy('id')]);
        }

        $data = [
            'id' => $program->id,
            'judul' => $program->judul,
            'deskripsi' => $program->deskripsi,
            'kategori' => $program->kategori,
            'penyelenggara' => $program->penyelenggara,
            'lokasi' => $program->lokasi,
            'foto' => $program->foto,
            'tanggalMulai' => $program->tanggalMulai?->toJSON(),
            'tanggalSelesai' => $program->tanggalSelesai?->toJSON(),
            'tenggatPendaftaran' => $program->tenggatPendaftaran?->toJSON(),
            'status' => $program->status,
            'bisaDaftar' => $this->isRegistrationOpen($program),
            'fields' => $program->fields->map(fn (ProgramField $field) => [
                'id' => $field->id,
                'programId' => $field->programId,
                'label' => $field->label,
                'tipe' => $field->tipe,
                'wajib' => (bool) $field->wajib,
                'placeholder' => $field->placeholder,
                'bantuan' => $field->bantuan,
                'urutan' => (int) $field->urutan,
            ])->values()->all(),
            'createdAt' => $program->createdAt?->toJSON(),
            'updatedAt' => $program->updatedAt?->toJSON(),
        ];

        if ($admin) {
            $data['jumlahPendaftar'] = array_key_exists('submissions_count', $program->getAttributes())
                ? (int) $program->submissions_count
                : $program->submissions()->count();
        }

        return $data;
    }

    private function buildAttributes(array $data, ?Program $existing): array
    {
        $attributes = [];

        if (array_key_exists('judul', $data) || ! $existing) {
            $attributes['judul'] = $this->requiredString($data['judul'] ?? null, 'Judul program', 180);
        }

        foreach ([
            'deskripsi' => ['Deskripsi', 5000],
            'kategori' => ['Kategori', 80],
            'penyelenggara' => ['Penyelenggara', 150],
            'lokasi' => ['Lokasi', 150],
        ] as $key => [$label, $max]) {
            if (array_key_exists($key, $data)) {
                $attributes[$key] = $this->optionalString($data[$key], $label, $max);
            }
        }

        if (array_key_exists('foto', $data)) {
            $foto = $this->optionalString($data['foto'], 'Foto program', 500);
            if (
                $foto !== null
                && ! str_starts_with($foto, '/uploads/')
                && ! str_starts_with($foto, '/images/')
                && ! preg_match('#^https?://#i', $foto)
            ) {
                throw ApiException::badRequest('Alamat foto program tidak valid');
            }
            $attributes['foto'] = $foto;
        }

        foreach ([
            'tanggalMulai' => 'Tanggal mulai',
            'tanggalSelesai' => 'Tanggal selesai',
            'tenggatPendaftaran' => 'Tenggat pendaftaran',
        ] as $key => $label) {
            if (array_key_exists($key, $data)) {
                $attributes[$key] = $this->normalizeDate($data[$key], $label);
            }
        }

        $start = $attributes['tanggalMulai']
            ?? ($existing?->tanggalMulai ? $existing->tanggalMulai->format('Y-m-d').' 00:00:00' : null);
        $end = $attributes['tanggalSelesai']
            ?? ($existing?->tanggalSelesai ? $existing->tanggalSelesai->format('Y-m-d').' 00:00:00' : null);
        if ($start && $end && substr($end, 0, 10) < substr($start, 0, 10)) {
            throw ApiException::badRequest('Tanggal selesai tidak boleh sebelum tanggal mulai');
        }

        if (array_key_exists('status', $data)) {
            $status = is_string($data['status']) ? strtoupper(trim($data['status'])) : '';
            if (! in_array($status, self::STATUSES, true)) {
                throw ApiException::badRequest('Status program tidak valid. Gunakan: '.implode(', ', self::STATUSES));
            }
            $attributes['status'] = $status;
        } elseif (! $existing) {
            $attributes['status'] = 'DIBUKA';
        }

        return $attributes;
    }

    /**
     * @return list<array{model: ?ProgramField, attributes: array<string, mixed>}>|null
     */
    private function normalizeFields(mixed $rawFields, ?Program $existing): ?array
    {
        if ($rawFields === null) {
            return null;
        }
        if (! is_array($rawFields) || ($rawFields !== [] && ! array_is_list($rawFields))) {
            throw ApiException::badRequest('Daftar field pendaftaran tidak valid');
        }
        if (count($rawFields) > 50) {
            throw ApiException::badRequest('Jumlah field pendaftaran maksimal 50');
        }

        $existingById = [];
        if ($existing) {
            foreach ($existing->fields()->get() as $field) {
                $existingById[$field->id] = $field;
            }
        }

        $result = [];
        $usedIds = [];
        foreach ($rawFields as $index => $item) {
            if (! is_array($item) || ($item !== [] && array_is_list($item))) {
                throw ApiException::badRequest('Field pendaftaran ke-'.($index + 1).' tidak valid');
            }

            $model = null;
            if (isset($item['id']) && is_string($item['id']) && trim($item['id']) !== '') {
                $id = trim($item['id']);
                if (! isset($existingById[$id]) || isset($usedIds[$id])) {
                    throw ApiException::badRequest('Field pendaftaran ke-'.($index + 1).' tidak ditemukan pada program ini');
                }
                $model = $existingById[$id];
                $usedIds[$id] = true;
            }

            $label = $this->requiredString($item['label'] ?? null, 'Label field ke-'.($index + 1), 120);

            $rawType = $item['tipe'] ?? ($model?->tipe ?? 'TEXT');
            $tipe = is_string($rawType) ? strtoupper(trim($rawType)) : '';
            if (! in_array($tipe, self::FIELD_TYPES, true)) {
                throw ApiException::badRequest(
                    'Tipe field ke-'.($index + 1).' tidak valid. Gunakan: '.implode(', ', self::FIELD_TYPES)
                );
            }

            $wajib = array_key_exists('wajib', $item)
                ? filter_var($item['wajib'], FILTER_VALIDATE_BOOLEAN)
                : ($model?->wajib ?? true);
            $placeholder = array_key_exists('placeholder', $item)
                ? $this->optionalString($item['placeholder'], 'Placeholder field ke-'.($index + 1), 160)
                : $model?->placeholder;
            $bantuan = array_key_exists('bantuan', $item)
                ? $this->optionalString($item['bantuan'], 'Keterangan field ke-'.($index + 1), 300)
                : $model?->bantuan;

            $result[] = [
                'model' => $model,
                'attributes' => [
                    'label' => $label,
                    'tipe' => $tipe,
                    'wajib' => $wajib,
                    'placeholder' => $placeholder,
                    'bantuan' => $bantuan,
                ],
            ];
        }

        return $result;
    }

    /**
     * @param  list<array{model: ?ProgramField, attributes: array<string, mixed>}>|null  $fields
     */
    private function syncFields(Program $program, ?array $fields): void
    {
        if ($fields === null) {
            return;
        }

        $existing = $program->fields()->get()->keyBy('id');
        $keepIds = [];

        foreach ($fields as $index => $entry) {
            $attributes = $entry['attributes'] + ['urutan' => $index];
            /** @var ProgramField|null $model */
            $model = $entry['model'];
            if ($model) {
                $model->update($attributes);
                $keepIds[] = $model->id;
            } else {
                $created = $program->fields()->create($attributes);
                $keepIds[] = $created->id;
            }
        }

        $removeIds = $existing->keys()
            ->filter(fn ($id) => ! in_array($id, $keepIds, true))
            ->values()
            ->all();
        if ($removeIds !== []) {
            ProgramSubmissionValue::query()->whereIn('fieldId', $removeIds)->update(['fieldId' => null]);
            ProgramField::query()->whereIn('id', $removeIds)->delete();
        }
    }

    private function requiredString(mixed $value, string $label, int $max): string
    {
        $text = $this->optionalString($value, $label, $max);
        if ($text === null) {
            throw ApiException::badRequest("{$label} wajib diisi");
        }

        return $text;
    }

    private function optionalString(mixed $value, string $label, int $max): ?string
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) && ! is_int($value) && ! is_float($value)) {
            throw ApiException::badRequest("{$label} tidak valid");
        }

        $text = trim((string) $value);
        if ($text === '') {
            return null;
        }
        if (mb_strlen($text) > $max) {
            throw ApiException::badRequest("{$label} maksimal {$max} karakter");
        }

        return $text;
    }

    private function normalizeDate(mixed $value, string $label): ?string
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value)) {
            throw ApiException::badRequest("{$label} tidak valid");
        }

        $raw = trim($value);
        if ($raw === '') {
            return null;
        }
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $raw, $matches)) {
            if (! checkdate((int) $matches[2], (int) $matches[3], (int) $matches[1])) {
                throw ApiException::badRequest("{$label} tidak valid");
            }

            return $raw.' 00:00:00';
        }

        try {
            return Carbon::parse($raw)->utc()->format('Y-m-d').' 00:00:00';
        } catch (\Throwable) {
            throw ApiException::badRequest("{$label} tidak valid");
        }
    }

    private function isValidDateOnly(string $value): bool
    {
        if (! preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $matches)) {
            return false;
        }

        return checkdate((int) $matches[2], (int) $matches[3], (int) $matches[1]);
    }
}
