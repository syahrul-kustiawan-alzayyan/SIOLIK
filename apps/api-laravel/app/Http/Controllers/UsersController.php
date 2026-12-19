<?php

namespace App\Http\Controllers;

use App\Services\UsersPeriodeSyncService;
use App\Services\UsersService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/users/users.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard (lihat routes/api.php).
 */
class UsersController extends Controller
{
    public function __construct(
        private UsersService $users,
        private UsersPeriodeSyncService $usersSync,
    ) {
    }

    public function index(Request $request)
    {
        // Pastikan status akun per-periode sudah sesuai periode sebelum ditampilkan.
        $this->usersSync->sinkronOtomatis();
        return $this->users->findAll($request->query() ?? []);
    }

    public function dosen(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->findDosen($request->query() ?? [], [
            'id' => $actor['sub'],
            'role' => $actor['role'],
            'prodiId' => $actor['prodiId'],
        ]);
    }

    public function show(string $id)
    {
        return $this->users->findOne($id);
    }

    public function store(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->create($request->all(), ['id' => $actor['sub'], 'role' => $actor['role']]);
    }

    public function update(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->update($id, $request->all(), ['id' => $actor['sub'], 'role' => $actor['role']]);
    }

    public function deactivate(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->deactivate($id, ['id' => $actor['sub'], 'role' => $actor['role']]);
    }

    public function activate(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->activate($id, ['periodeId' => $request->input('periodeId')], ['id' => $actor['sub'], 'role' => $actor['role']]);
    }

    public function resetPassword(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->resetPassword($id, (string) $request->input('password'), ['id' => $actor['sub'], 'role' => $actor['role']]);
    }

    public function importCsv(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->users->importCsv($request->input('rows', []), $actor['sub'] ?? null);
    }

    /**
     * Jalankan rekonsiliasi kelompok per-periode sekarang (dipakai tombol
     * "Segarkan status periode" di halaman pengguna).
     */
    public function syncPeriode()
    {
        return $this->usersSync->sinkronSemuaPeriode('manual');
    }
}
