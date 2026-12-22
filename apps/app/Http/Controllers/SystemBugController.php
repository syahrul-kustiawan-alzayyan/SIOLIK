<?php

namespace App\Http\Controllers;

use App\Services\SystemBugService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/system-bug/system-bug.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard (lihat routes/api.php).
 */
class SystemBugController extends Controller
{
    public function __construct(private SystemBugService $svc)
    {
    }

    public function index(Request $request)
    {
        return $this->svc->findAll($request->query() ?? []);
    }

    /** Promise.all([countByStatus, countBySeverity]) → array 2 elemen. */
    public function stats()
    {
        return [
            $this->svc->countByStatus(),
            $this->svc->countBySeverity(),
        ];
    }

    public function show(string $id)
    {
        $bug = $this->svc->findOne($id);
        // Prisma findUnique mengembalikan null (HTTP 200) bila tidak ditemukan.
        return $bug === null ? response()->json(null) : $bug;
    }

    public function store(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->create($request->all(), $actor['sub'] ?? null);
    }

    public function updateStatus(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->updateStatus($id, (string) $request->input('status'), $actor['sub']);
    }

    public function resolve(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->addResolutionNote($id, $request->input('note'), $actor['sub']);
    }

    public function destroy(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->remove($id, $actor['sub']);
    }
}