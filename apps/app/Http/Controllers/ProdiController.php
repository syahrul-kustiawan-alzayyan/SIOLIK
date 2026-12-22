<?php

namespace App\Http\Controllers;

use App\Services\ProdiService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/prodi/prodi.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard (lihat routes/api.php).
 */
class ProdiController extends Controller
{
    public function __construct(private ProdiService $svc)
    {
    }

    private function actor(Request $request): array
    {
        $actor = $request->attributes->get('authUser');
        return [
            'id' => $actor['sub'],
            'role' => $actor['role'],
            'prodiId' => $actor['prodiId'] ?? null,
        ];
    }

    public function index(Request $request)
    {
        return $this->svc->findAll($this->actor($request));
    }

    public function show(Request $request, string $id)
    {
        return $this->svc->findOne($id, $this->actor($request));
    }

    public function store(Request $request)
    {
        return $this->svc->create($request->all(), $this->actor($request));
    }

    public function update(Request $request, string $id)
    {
        return $this->svc->update($id, $request->all(), $this->actor($request));
    }

    public function destroy(Request $request, string $id)
    {
        return $this->svc->remove($id, $this->actor($request));
    }

    public function setKaprodi(Request $request, string $id)
    {
        return $this->svc->setKaprodi($id, $request->input('kaprodiId'), $this->actor($request));
    }
}