<?php

namespace App\Http\Controllers;

use App\Services\SchedulesService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/schedules/schedules.controller.ts.
 *
 * Baca jadwal (index/show) bersifat publik; `mine` dan semua operasi tulis
 * membutuhkan autentikasi (middleware ada di routes/api.php).
 */
class SchedulesController extends Controller
{
    public function __construct(private SchedulesService $svc)
    {
    }

    public function index(Request $request)
    {
        return $this->svc->findAll($request->query());
    }

    public function mine(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->findMine($actor['sub'], $request->query('periodeId'));
    }

    public function show(string $id)
    {
        $schedule = $this->svc->findOne($id);
        if ($schedule === null) {
            // NestJS mengembalikan body `null` (HTTP 200), bukan 404.
            // response()->json(null) akan menghasilkan `{}`, jadi kirim `null` mentah.
            return response('null', 200)->header('Content-Type', 'application/json');
        }
        return $schedule;
    }

    public function store(Request $request)
    {
        // response()->json() memaksa status 200; tanpa ini Laravel mengembalikan
        // 201 untuk model yang baru dibuat (padahal NestJS/konvensi memakai 200).
        return response()->json($this->svc->create($request->all(), $request->attributes->get('authUser')['sub'] ?? null));
    }

    public function update(Request $request, string $id)
    {
        return $this->svc->update($id, $request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function destroy(Request $request, string $id)
    {
        return $this->svc->remove($id, $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function duplicate(Request $request, string $id)
    {
        // response()->json() memaksa status 200 (duplicate membuat jadwal baru).
        return response()->json($this->svc->duplicate($id, $request->all(), $request->attributes->get('authUser')['sub'] ?? null));
    }

    public function importCsv(Request $request)
    {
        $rows = $request->input('rows');
        return $this->svc->importCsv(is_array($rows) ? $rows : [], $request->attributes->get('authUser')['sub'] ?? null);
    }
}