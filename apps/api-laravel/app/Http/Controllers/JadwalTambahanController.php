<?php

namespace App\Http\Controllers;

use App\Services\JadwalTambahanService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/jadwal-tambahan/jadwal-tambahan.controller.ts.
 *
 * Validasi DTO mengikuti dto/jadwal-tambahan.dto.ts (class-validator dengan
 * ValidationPipe global `whitelist: true, transform: true`): pesan dibuat
 * sedekat mungkin dengan pesan bawaan class-validator, dan response 400
 * dirender bootstrap/app.php sebagai {message, error, statusCode}.
 */
class JadwalTambahanController extends Controller
{
    public function __construct(private JadwalTambahanService $svc)
    {
    }

    public function index(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->findAll($request->query() ?? [], [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
            'nama' => $actor['nama'],
        ]);
    }

    public function store(Request $request)
    {
        // CreateJadwalTambahanDto: hari tidak dikirim dari klien karena selalu
        // diturunkan dari tanggal agar tidak bisa berbeda.
        $data = $request->validate([
            'mataKuliah' => ['required', 'string', 'min:3', 'max:100'],
            'kelas' => ['required', 'string', 'min:1', 'max:10'],
            'labId' => ['required', 'string'],
            'jamMulai' => ['required', 'string', 'min:4'],
            'jamSelesai' => ['required', 'string', 'min:4'],
            /** Tanggal pelaksanaan (wajib). Sesi bersifat sekali pakai pada tanggal ini. */
            'tanggal' => ['required', 'date'],
            'pertemuanKe' => ['required', 'integer', 'min:1'],
            'keterangan' => ['required', 'string', 'min:5', 'max:1000'],
            /** Referensi mata kuliah saat ajukan dibuat dari halaman kelas absensi. */
            'mataKuliahId' => ['nullable', 'string'],
        ], [
            'mataKuliah.required' => 'mataKuliah should be a string',
            'mataKuliah.min' => 'mataKuliah must be longer than or equal to 3 characters',
            'mataKuliah.max' => 'mataKuliah must be shorter than or equal to 100 characters',
            'kelas.required' => 'kelas should be a string',
            'kelas.min' => 'kelas must be longer than or equal to 1 characters',
            'kelas.max' => 'kelas must be shorter than or equal to 10 characters',
            'labId.required' => 'labId should be a string',
            'jamMulai.required' => 'jamMulai should be a string',
            'jamMulai.min' => 'jamMulai must be longer than or equal to 4 characters',
            'jamSelesai.required' => 'jamSelesai should be a string',
            'jamSelesai.min' => 'jamSelesai must be longer than or equal to 4 characters',
            'tanggal.required' => 'tanggal must be an ISO 8601 date string',
            'tanggal.date' => 'tanggal must be an ISO 8601 date string',
            'pertemuanKe.required' => 'pertemuanKe must be an integer number',
            'pertemuanKe.integer' => 'pertemuanKe must be an integer number',
            'pertemuanKe.min' => 'pertemuanKe must not be less than 1',
            'keterangan.required' => 'keterangan should be a string',
            'keterangan.min' => 'keterangan must be longer than or equal to 5 characters',
            'keterangan.max' => 'keterangan must be shorter than or equal to 1000 characters',
        ]);

        $actor = $request->attributes->get('authUser');
        return $this->svc->create(
            $data,
            [
                'sub' => $actor['sub'],
                'role' => $actor['role'],
                'nama' => $actor['nama'],
            ],
            $request->query('periodeId'),
        );
    }

    public function setujui(Request $request, string $id)
    {
        // SetujuiJadwalTambahanDto.
        $request->validate([
            'catatan' => ['nullable', 'string', 'max:500'],
        ], [
            'catatan.string' => 'catatan should be a string',
            'catatan.max' => 'catatan must be shorter than or equal to 500 characters',
        ]);

        $actor = $request->attributes->get('authUser');
        return $this->svc->setujui($id, $request->input('catatan'), $actor['sub']);
    }

    public function tolak(Request $request, string $id)
    {
        // TolakJadwalTambahanDto.
        $request->validate([
            'alasan' => ['required', 'string', 'min:3', 'max:500'],
        ], [
            'alasan.required' => 'alasan should be a string',
            'alasan.min' => 'alasan must be longer than or equal to 3 characters',
            'alasan.max' => 'alasan must be shorter than or equal to 500 characters',
        ]);

        $actor = $request->attributes->get('authUser');
        return $this->svc->tolak($id, (string) $request->input('alasan'), $actor['sub']);
    }
}