<?php

namespace App\Http\Controllers;

use App\Services\ContentService;

/**
 * Port dari apps/api/src/content/content-public.controller.ts.
 *
 * Endpoint publik: konten dan identitas lab untuk halaman informasi.
 */
class PublicContentController extends Controller
{
    public function __construct(private ContentService $svc)
    {
    }

    public function content()
    {
        return $this->svc->getContent();
    }

    public function settings()
    {
        return $this->svc->getSettings();
    }
}