<?php

namespace App\Http\Controllers;

use App\Services\AuditService;

/** Port dari apps/api/src/audit/audit.controller.ts (GET /audit-logs). */
class AuditController extends Controller
{
    public function __construct(private AuditService $audit)
    {
    }

    public function index()
    {
        return $this->audit->findAll();
    }
}
