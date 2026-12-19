<?php

namespace App\Http\Controllers;

use App\Services\LabsService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/labs/labs.controller.ts.
 *
 * Baca lab bersifat PUBLIK (tanpa auth, sama seperti NestJS); tulis
 * membutuhkan ADMIN_SYSTEM / COORDINATOR (pasang middleware ada di
 * routes/api.php).
 */
class LabsController extends Controller
{
    public function __construct(private LabsService $labs)
    {
    }

    public function index(Request $request)
    {
        return $this->labs->findAll();
    }

    public function show(string $id)
    {
        $lab = $this->labs->findOne($id);
        if ($lab === null) {
            // NestJS mengembalikan body `null` (HTTP 200), bukan 404.
            // response()->json(null) akan menghasilkan `{}`, jadi kirim `null` mentah.
            return response('null', 200)->header('Content-Type', 'application/json');
        }
        return $lab;
    }

    public function store(Request $request)
    {
        // response()->json() memaksa status 200; tanpa ini Laravel mengembalikan
        // 201 untuk model yang baru dibuat (padahal NestJS/konvensi memakai 200).
        return response()->json($this->labs->create($request->all(), $request->attributes->get('authUser')['sub'] ?? null));
    }

    public function update(Request $request, string $id)
    {
        return $this->labs->update($id, $request->all(), $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function regenerateQr(Request $request, string $id)
    {
        return $this->labs->regenerateQr($id, $request->attributes->get('authUser')['sub'] ?? null);
    }

    public function destroy(Request $request, string $id)
    {
        return $this->labs->remove($id, $request->attributes->get('authUser')['sub'] ?? null);
    }
}