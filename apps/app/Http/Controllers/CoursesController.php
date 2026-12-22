<?php

namespace App\Http\Controllers;

use App\Services\CoursesService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/courses/courses.controller.ts.
 *
 * Seluruh endpoint courses membutuhkan login (auth.jwt + roles dipasang di
 * routes/api.php, setara @UseGuards(JwtAuthGuard, RolesGuard) di NestJS).
 */
class CoursesController extends Controller
{
    public function __construct(private CoursesService $svc)
    {
    }

    public function index(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->findAll($request->query(), [
            'role' => $actor['role'] ?? null,
            'prodiId' => $actor['prodiId'] ?? null,
        ]);
    }

    public function show(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->findOne($id, [
            'role' => $actor['role'] ?? null,
            'prodiId' => $actor['prodiId'] ?? null,
        ]);
    }

    public function createPersonel(Request $request)
    {
        return $this->svc->createPersonel($request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function store(Request $request)
    {
        return $this->svc->create($request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function update(Request $request, string $id)
    {
        return $this->svc->update($id, $request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function destroy(Request $request, string $id)
    {
        return $this->svc->remove($id, $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function createKelas(Request $request, string $id)
    {
        // response()->json() memaksa status 200; tanpa ini Laravel mengembalikan
        // 201 untuk model yang baru dibuat (padahal NestJS/konvensi memakai 200).
        return response()->json($this->svc->createKelas($id, $request->all(), $request->attributes->get('authUser')['sub'] ?? null));
    }

    public function updateKelas(Request $request, string $id, string $scheduleId)
    {
        return $this->svc->updateKelas($id, $scheduleId, $request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function removeKelas(Request $request, string $id, string $scheduleId)
    {
        return $this->svc->removeKelas($id, $scheduleId, $request->attributes->get('authUser')['sub'] ?? null);
    }
}