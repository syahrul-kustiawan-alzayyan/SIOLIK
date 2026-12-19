<?php

namespace App\Http\Controllers;

use App\Exceptions\ApiException;
use App\Services\UploadService;
use Illuminate\Http\Request;

/**
 * POST /public/files/upload — publik untuk pelamar (surat lamaran, CV,
 * transkrip). Tanpa guard, tetapi tetap dibatasi tipe berkas dan ukuran.
 */
class PublicFilesController extends Controller
{
    public function __construct(private UploadService $uploads)
    {
    }

    public function upload(Request $request)
    {
        $file = $request->file('file');
        if (!$file) {
            throw ApiException::badRequest('File tidak ditemukan');
        }
        return $this->uploads->store($file);
    }
}
