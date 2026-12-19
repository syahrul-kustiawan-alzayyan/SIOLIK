<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\SystemBug;

/**
 * Port dari apps/api/src/system-bug/system-bug.service.ts.
 */
class SystemBugService
{
    private const MAX_LIMIT = 500;

    public function __construct(private AuditService $audit)
    {
    }

    public function findAll(array $q = []): array
    {
        $query = SystemBug::query();
        if (!empty($q['status'])) {
            $query->where('status', $q['status']);
        }
        if (!empty($q['severity'])) {
            $query->where('severity', $q['severity']);
        }
        if (!empty($q['search'])) {
            $s = $q['search'];
            $query->where(function ($w) use ($s) {
                $w->where('title', 'ilike', "%{$s}%")
                    ->orWhere('description', 'ilike', "%{$s}%")
                    ->orWhere('errorMessage', 'ilike', "%{$s}%")
                    ->orWhere('page', 'ilike', "%{$s}%");
            });
        }
        // Setara `Number(q.page) || 1` / `Number(q.limit) || 100`: nilai kosong,
        // 0, atau non-numerik jatuh ke default.
        $pageNum = is_numeric($q['page'] ?? null) ? (int) $q['page'] : 0;
        $limitNum = is_numeric($q['limit'] ?? null) ? (int) $q['limit'] : 0;
        $page = max(1, $pageNum ?: 1);
        $limit = min(self::MAX_LIMIT, max(1, $limitNum ?: 100));

        return $query
            ->with(['reporter:id,nama,email,role', 'resolver:id,nama,email'])
            ->orderByDesc('createdAt')
            ->forPage($page, $limit)
            ->get()
            ->toArray();
    }

    /** Prisma groupBy status: [{status, _count: {_all}}]. */
    public function countByStatus(): array
    {
        return $this->groupByField('status');
    }

    /** Prisma groupBy severity: [{severity, _count: {_all}}]. */
    public function countBySeverity(): array
    {
        return $this->groupByField('severity');
    }

    private function groupByField(string $field): array
    {
        return SystemBug::query()
            ->selectRaw("{$field}, count(*) as total")
            ->groupBy($field)
            ->orderBy($field)
            ->get()
            ->map(fn ($row) => [
                $field => $row->{$field},
                '_count' => ['_all' => (int) $row->total],
            ])
            ->all();
    }

    public function findOne(string $id): ?array
    {
        $bug = SystemBug::query()
            ->with(['reporter:id,nama,email,role', 'resolver:id,nama,email'])
            ->find($id);
        return $bug ? $bug->toArray() : null;
    }

    public function create(array $data, ?string $actorId = null): array
    {
        $validSeverities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
        $severityInput = isset($data['severity']) ? strtoupper((string) $data['severity']) : null;
        $severity = in_array($severityInput, $validSeverities, true) ? $severityInput : 'MEDIUM';

        $bug = SystemBug::create([
            'title' => $data['title'] ?? null,
            'description' => $data['description'] ?? null,
            'severity' => $severity,
            'page' => $data['page'] ?? null,
            'errorMessage' => $data['errorMessage'] ?? null,
            'stackTrace' => $data['stackTrace'] ?? null,
            'reportedBy' => $actorId ?: null,
            'reportedByName' => $data['reportedByName'] ?? null,
        ]);
        $bug->load('reporter:id,nama,email,role');

        if ($actorId) {
            $this->audit->log([
                'actorId' => $actorId,
                'action' => 'REPORT_SYSTEM_BUG',
                'objectType' => 'SystemBug',
                'objectId' => $bug->id,
                'newValue' => $bug->toArray(),
            ]);
        }
        return $bug->toArray();
    }

    public function updateStatus(string $id, string $status, string $actorId): array
    {
        $validStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
        $statusUpper = strtoupper($status);
        if (!in_array($statusUpper, $validStatuses, true)) {
            throw ApiException::badRequest('Status tidak valid');
        }
        $before = SystemBug::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Bug tidak ditemukan');
        }

        $updateData = ['status' => $statusUpper];
        if ($statusUpper === 'RESOLVED' || $statusUpper === 'CLOSED') {
            $updateData['resolvedAt'] = now();
            $updateData['resolvedBy'] = $actorId;
        }
        $before->fill($updateData)->save();
        $bug = $before->load(['reporter:id,nama,email,role', 'resolver:id,nama,email']);

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'UPDATE_SYSTEM_BUG_STATUS',
            'objectType' => 'SystemBug',
            'objectId' => $id,
            'oldValue' => ['status' => $before->getOriginal('status')],
            'newValue' => ['status' => $bug->status],
        ]);
        return $bug->toArray();
    }

    public function addResolutionNote(string $id, ?string $note, string $actorId): array
    {
        $before = SystemBug::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Bug tidak ditemukan');
        }

        $updateData = [
            'status' => $before->status === 'OPEN' ? 'RESOLVED' : $before->status,
            'resolvedAt' => now(),
            'resolvedBy' => $actorId,
        ];
        // Prisma mengabaikan `resolutionNote: undefined`; kirim null dianggap
        // tidak ada catatan baru.
        if ($note !== null) {
            $updateData['resolutionNote'] = $note;
        }
        $before->fill($updateData)->save();
        $bug = $before->load('resolver:id,nama,email');

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'RESOLVE_SYSTEM_BUG',
            'objectType' => 'SystemBug',
            'objectId' => $id,
            'oldValue' => ['status' => $before->getOriginal('status'), 'resolutionNote' => $before->getOriginal('resolutionNote')],
            'newValue' => ['status' => $bug->status, 'resolutionNote' => $note],
        ]);
        return $bug->toArray();
    }

    public function remove(string $id, string $actorId): array
    {
        $before = SystemBug::query()->find($id);
        if (!$before) {
            throw ApiException::notFound('Bug tidak ditemukan');
        }
        $oldData = $before->toArray();

        $before->delete();

        $this->audit->log([
            'actorId' => $actorId,
            'action' => 'DELETE_SYSTEM_BUG',
            'objectType' => 'SystemBug',
            'objectId' => $id,
            'oldValue' => $oldData,
        ]);
        return ['ok' => true];
    }
}