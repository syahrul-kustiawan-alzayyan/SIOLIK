<?php

namespace App\Http\Controllers;

use App\Services\InventoryService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/inventory/inventory.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard (lihat routes/api.php).
 */
class InventoryController extends Controller
{
    public function __construct(private InventoryService $svc)
    {
    }

    public function index(Request $request)
    {
        return $this->svc->findAll($request->query() ?? []);
    }

    public function summary(Request $request)
    {
        return $this->svc->summary($request->query('periodeId'));
    }

    public function show(string $id)
    {
        $item = $this->svc->findOne($id);
        // Prisma findUnique mengembalikan null (HTTP 200) bila tidak ditemukan.
        return $item === null ? response()->json(null) : $item;
    }

    public function store(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->create($request->all(), $actor['sub'] ?? null);
    }

    public function update(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->update($id, $request->all(), $actor['sub'] ?? null);
    }

    public function mutate(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->mutate($id, $request->input('labTujuanId'), $actor['sub'] ?? '');
    }

    public function destroy(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->remove($id, $actor['sub'] ?? null);
    }

    public function importCsv(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->importCsv($request->input('rows', []), $actor['sub'] ?? null);
    }
}