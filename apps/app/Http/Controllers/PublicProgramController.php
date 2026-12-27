<?php

namespace App\Http\Controllers;

use App\Services\ProgramService;
use Illuminate\Http\Request;

/**
 * Endpoint publik program/kegiatan dan pengiriman formulir pendaftaran.
 */
class PublicProgramController extends Controller
{
    public function __construct(private ProgramService $svc) {}

    public function index()
    {
        return $this->svc->findPublicPrograms();
    }

    public function submit(Request $request, string $id)
    {
        return $this->svc->submitPublic($id, $request->all());
    }
}
