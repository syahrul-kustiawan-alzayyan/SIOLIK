<?php

namespace App\Http\Controllers;

use App\Services\IssuesService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/issues/issues.controller.ts.
 *
 * Catatan: create/verify/updateStatus/reopen di NestJS memakai body object
 * tanpa DTO bertenor class-validator, sehingga tidak ada validasi request
 * additional — perilaku dipertahankan apa adanya.
 */
class IssuesController extends Controller
{
    public function __construct(private IssuesService $svc)
    {
    }

    /** GET /issues */
    public function index(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->findAll($request->query(), [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
            'prodiId' => $actor['prodiId'] ?? null,
        ]);
    }

    /** GET /issues/{id} */
    public function show(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->findOne($id, [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
            'prodiId' => $actor['prodiId'] ?? null,
        ]);
    }

    /** POST /issues */
    public function store(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->create($request->all(), $actor['sub']);
    }

    /** PATCH /issues/{id}/verify */
    public function verify(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->verify(
            $id,
            $request->input('penanggungJawabId'),
            $request->input('catatan'),
            $actor['sub'],
        );
    }

    /** PATCH /issues/{id}/status */
    public function updateStatus(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->updateStatus(
            $id,
            $request->input('status'),
            $request->input('catatan'),
            $actor['sub'],
        );
    }

    /** PATCH /issues/{id}/reopen */
    public function reopen(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->reopen($id, $request->input('catatan'), [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
        ]);
    }
}