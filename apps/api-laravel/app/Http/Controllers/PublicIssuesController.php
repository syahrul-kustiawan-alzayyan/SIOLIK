<?php

namespace App\Http\Controllers;

use App\Services\IssuesService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/**
 * Port dari apps/api/src/issues/issues-public.controller.ts.
 *
 * Endpoint publik untuk halaman informasi. Tidak memakai guard:
 * pelaporan kendala dapat dilakukan tanpa akun.
 */
class PublicIssuesController extends Controller
{
    public function __construct(private IssuesService $svc)
    {
    }

    /** POST /public/issues — validasi CreatePublicIssueDto. */
    public function create(Request $request)
    {
        Validator::make($request->all(), [
            'labId' => ['required', 'string'],
            'kategori' => ['required', 'in:PERANGKAT,JARINGAN,LISTRIK,PERANGKAT_LUNAK,FASILITAS,LAINNYA'],
            'deskripsi' => ['required', 'string', 'min:10', 'max:2000'],
            'fotoUrls' => ['nullable', 'array'],
            'fotoUrls.*' => ['string'],
            'namaPelapor' => ['nullable', 'string', 'max:120'],
            'nim' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:120'],
        ], [
            'required' => ':attribute wajib diisi',
            'string' => ':attribute harus berupa teks',
            'array' => ':attribute harus berupa daftar',
            'min' => ':attribute minimal :min',
            'max' => ':attribute maksimal :max',
            // Pesan kustom dari dto/public-issue.dto.ts
            'kategori.in' => 'Kategori tidak valid',
            'deskripsi.min' => 'Deskripsi minimal 10 karakter',
            'email.email' => 'Format email tidak valid',
        ])->validate();

        return $this->svc->createPublic($request->all());
    }

    /** GET /public/issues/status */
    public function status(Request $request)
    {
        return $this->svc->findPublicStatus(
            $request->query('nomorTiket'),
            $request->query('email'),
            $request->query('nim'),
        );
    }
}