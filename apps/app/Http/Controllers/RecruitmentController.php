<?php

namespace App\Http\Controllers;

use App\Services\RecruitmentService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/recruitment/recruitment.controller.ts:
 * pengelolaan periode rekrutmen dan lamaran (butuh login).
 */
class RecruitmentController extends Controller
{
    public function __construct(private RecruitmentService $svc)
    {
    }

    // Periods

    public function periods(Request $request)
    {
        return $this->svc->findPeriods($request->query('status'), $request->query('periodeId'));
    }

    public function period(string $id)
    {
        return $this->svc->findPeriod($id);
    }

    public function createPeriod(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->createPeriod($request->all(), $actor['sub']);
    }

    public function updatePeriod(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->updatePeriod($id, $request->all(), $actor['sub']);
    }

    public function closePeriod(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->closePeriod($id, $actor['sub']);
    }

    // Applications

    public function applications(Request $request)
    {
        return $this->svc->findApplications($request->all());
    }

    public function mine(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->findMyApplications($actor['sub']);
    }

    public function apply(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->apply($request->all(), $actor['sub']);
    }

    public function updateStatus(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->updateStatus($id, $request->input('status'), $request->input('catatan'), $actor['sub']);
    }

    public function markProcess(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->markProcess($id, $request->input('catatan'), $actor['sub']);
    }
}