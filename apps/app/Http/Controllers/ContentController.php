<?php

namespace App\Http\Controllers;

use App\Services\ContentService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/content/content.controller.ts: pengelolaan konten
 * halaman publik dan identitas laboratorium (Admin System).
 */
class ContentController extends Controller
{
    public function __construct(private ContentService $svc) {}

    public function content()
    {
        return $this->svc->getContent();
    }

    public function saveContent(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        // Setara `body?.content ?? body` di NestJS.
        $payload = $request->input('content');
        if ($payload === null) {
            $payload = $request->all();
        }

        return $this->svc->saveContent($payload, $actor['sub']);
    }

    public function savePrestasi(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        $payload = $request->input('prestasi');
        if ($payload === null) {
            $payload = $request->all();
        }

        return $this->svc->savePrestasi($payload, $actor['sub']);
    }

    public function settings()
    {
        return $this->svc->getSettings();
    }

    public function saveSettings(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        // Setara `body?.settings ?? body` di NestJS.
        $payload = $request->input('settings');
        if ($payload === null) {
            $payload = $request->all();
        }

        return $this->svc->saveSettings($payload, $actor['sub']);
    }
}
