<?php

namespace App\Services;

use App\Models\AuditLog;

class AuditService
{
    /**
     * Catat jejak audit.
     *
     * @param array{actorId:string, action:string, objectType:string, objectId:string, oldValue?:mixed, newValue?:mixed} $params
     */
    public function log(array $params): AuditLog
    {
        return AuditLog::create([
            'actorId' => $params['actorId'],
            'action' => $params['action'],
            'objectType' => $params['objectType'],
            'objectId' => $params['objectId'],
            'oldValue' => $params['oldValue'] ?? null,
            'newValue' => $params['newValue'] ?? null,
        ]);
    }

    /** 100 jejak audit terbaru. */
    public function findAll(): array
    {
        return AuditLog::query()
            ->with(['actor:id,nama,email'])
            ->orderByDesc('createdAt')
            ->take(100)
            ->get()
            ->map(function (AuditLog $log) {
                $data = $log->only(['id', 'actorId', 'action', 'objectType', 'objectId', 'oldValue', 'newValue', 'createdAt']);
                $data['actor'] = $log->actor ? $log->actor->only(['id', 'nama', 'email']) : null;
                return $data;
            })
            ->values()
            ->all();
    }
}
