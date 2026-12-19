<?php

namespace App\Http\Controllers;

use App\Services\ReportsService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/reports/reports.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard.
 */
class ReportsController extends Controller
{
    public function __construct(private ReportsService $reports)
    {
    }

    public function today(Request $request)
    {
        return $this->reports->today($request->query('periodeId'));
    }

    public function dashboard(Request $request)
    {
        return $this->reports->dashboard($request->query('periodeId'));
    }

    public function weekly(Request $request)
    {
        return $this->reports->weekly(
            $request->query('weekStart'),
            $request->query('labId'),
            $request->query('mataKuliah'),
            $request->query('periodeId'),
        );
    }

    public function usage(Request $request)
    {
        return $this->reports->usage(
            $request->query('from'),
            $request->query('to'),
            $request->query('labId'),
            $request->query('periodeId'),
        );
    }
}