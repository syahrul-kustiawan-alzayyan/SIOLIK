<?php

namespace App\Http\Controllers;

use App\Services\PeriodeService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/periode/periode.controller.ts.
 *
 * Daftar periode bersifat baca-saja untuk semua pengguna yang sudah masuk
 * (tanpa @Roles); sidebar membutuhkannya untuk menentukan periode aktif,
 * termasuk untuk instruktur/asisten yang tidak memiliki pemilih periode.
 */
class PeriodeController extends Controller
{
    public function __construct(private PeriodeService $svc)
    {
    }

    private function actor(Request $request): array
    {
        $actor = $request->attributes->get('authUser');
        return [
            'id' => $actor['sub'],
            'role' => $actor['role'],
        ];
    }

    public function index()
    {
        return $this->svc->findAll();
    }

    public function show(string $id)
    {
        return $this->svc->findOne($id);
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

    public function setCurrent(Request $request, string $id)
    {
        return $this->svc->setCurrent($id, $this->actor($request));
    }
}