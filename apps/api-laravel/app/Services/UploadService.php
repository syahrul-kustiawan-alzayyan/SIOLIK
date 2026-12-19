<?php

namespace App\Services;

use App\Exceptions\ApiException;
use Illuminate\Http\UploadedFile;

/**
 * Port dari apps/api/src/files/upload.config.ts.
 *
 * Whitelist memetakan MIME ke ekstensi yang diizinkan, sehingga tipe
 * menyamar (mis. `.pdf` dengan MIME `image/png`) tetap ditolak karena kedua
 * sisi harus cocok. Berkas disimpan di public/uploads agar langsung
 * tersaji statis pada /uploads/<nama>.
 */
class UploadService
{
    public const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

    private const ALLOWED = [
        'image/png' => ['.png'],
        'image/jpeg' => ['.jpg', '.jpeg'],
        'image/webp' => ['.webp'],
        'application/pdf' => ['.pdf'],
    ];

    public function store(UploadedFile $file): array
    {
        if ($file->getSize() > self::MAX_UPLOAD_BYTES) {
            throw ApiException::badRequest('Ukuran file melebihi batas 10 MB');
        }

        $mime = $file->getMimeType() ?: '';
        $ext = strtolower($file->getClientOriginalExtension() ? '.' . $file->getClientOriginalExtension() : '');
        $allowedExt = self::ALLOWED[$mime] ?? null;
        if (!$allowedExt || !in_array($ext, $allowedExt, true)) {
            throw ApiException::badRequest('Tipe file tidak diizinkan. Gunakan PNG, JPG, WEBP, atau PDF.');
        }

        $dir = public_path('uploads');
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $filename = ((int) (microtime(true) * 1000)) . '-' . random_int(0, 1000000000) . $ext;
        // Ukuran & nama asli dibaca SEBELUM move() — berkas temp hilang
        // setelah dipindahkan.
        $size = $file->getSize();
        $originalName = $file->getClientOriginalName();
        $file->move($dir, $filename);

        return [
            'url' => '/uploads/' . $filename,
            'filename' => $filename,
            'originalname' => $originalName,
            'size' => $size,
            'mimeType' => $mime,
        ];
    }
}
