<?php

namespace App\Http\Controllers;

/** GET /health — status dasar API. */
class HealthController extends Controller
{
    public function check()
    {
        return ['status' => 'ok', 'time' => now()->toIso8601String()];
    }
}
