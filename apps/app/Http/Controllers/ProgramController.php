<?php

namespace App\Http\Controllers;

use App\Services\ProgramService;
use Illuminate\Http\Request;

/**
 * Pengelolaan program/kegiatan fakultas beserta field pendaftaran dan
 * daftar pendaftar (butuh login: admin, koordinator, kaprodi).
 */
class ProgramController extends Controller
{
    public function __construct(private ProgramService $svc) {}

    public function index(Request $request)
    {
        return $this->svc->listAdmin($request->query('search'));
    }

    public function show(string $id)
    {
        return $this->svc->findAdmin($id);
    }

    public function store(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->create($request->all(), $actor['sub']);
    }

    public function update(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->update($id, $request->all(), $actor['sub']);
    }

    public function updateStatus(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->updateStatus($id, $request->input('status'), $actor['sub']);
    }

    public function destroy(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->delete($id, $actor['sub']);
    }

    public function submissions(string $id)
    {
        return $this->svc->listSubmissions($id);
    }
}
