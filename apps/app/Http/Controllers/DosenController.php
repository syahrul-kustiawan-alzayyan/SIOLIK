<?php

namespace App\Http\Controllers;

use App\Models\Dosen;
use Illuminate\Http\Request;

/**
 * CRUD sederhana untuk data dosen (nama saja, tanpa mata kuliah atau jadwal).
 */
class DosenController extends Controller
{
    public function index(Request $request)
    {
        $query = Dosen::query()->notDeleted()->orderBy('nama');

        if ($search = $request->query('search')) {
            $query->where('nama', 'ilike', "%{$search}%");
        }

        if ($jenis = $request->query('jenis')) {
            $query->where('jenis', $jenis);
        }

        return $query->get();
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'nama' => 'required|string|max:255',
            'kode' => 'nullable|string|max:20|unique:dosen',
            'jenis' => 'required|in:PENGAMPU,ASISTEN',
        ]);

        $dosen = Dosen::create($validated);

        return response()->json($dosen, 201);
    }

    public function update(Request $request, string $id)
    {
        $dosen = Dosen::notDeleted()->find($id);
        if (! $dosen) {
            return response()->json(['message' => 'Dosen tidak ditemukan'], 404);
        }

        $validated = $request->validate([
            'nama' => 'sometimes|required|string|max:255',
            'kode' => 'nullable|string|max:20|unique:dosen,kode,' . $id,
            'jenis' => 'sometimes|in:PENGAMPU,ASISTEN',
        ]);

        $dosen->update($validated);

        return response()->json($dosen);
    }

    public function destroy(string $id)
    {
        $dosen = Dosen::notDeleted()->find($id);
        if (! $dosen) {
            return response()->json(['message' => 'Dosen tidak ditemukan'], 404);
        }

        $dosen->delete();

        return response()->json(['ok' => true]);
    }
}
