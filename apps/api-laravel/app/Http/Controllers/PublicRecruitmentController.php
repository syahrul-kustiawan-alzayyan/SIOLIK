<?php

namespace App\Http\Controllers;

use App\Services\RecruitmentService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/recruitment/recruitment-public.controller.ts.
 *
 * Endpoint publik untuk halaman informasi. Tidak memakai guard: periode
 * yang dibuka memang ditujukan untuk umum.
 */
class PublicRecruitmentController extends Controller
{
    public function __construct(private RecruitmentService $svc)
    {
    }

    public function periods()
    {
        return $this->svc->findOpenPeriods();
    }

    public function apply(Request $request)
    {
        return $this->svc->applyPublic($request->all());
    }

    public function status(Request $request)
    {
        // Setara `email || nim || ""` di NestJS.
        $email = $request->query('email');
        $nim = $request->query('nim');
        $identitas = ($email !== null && $email !== '')
            ? (string) $email
            : (($nim !== null && $nim !== '') ? (string) $nim : '');

        return $this->svc->findPublicApplicationStatus($identitas);
    }
}