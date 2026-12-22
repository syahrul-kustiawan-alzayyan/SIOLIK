<?php

namespace App\Http\Controllers;

use App\Services\BookingsService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/**
 * Port dari apps/api/src/bookings/bookings-public.controller.ts.
 *
 * Endpoint publik untuk halaman informasi. Tidak memakai guard:
 * mahasiswa dapat mengajukan peminjaman tanpa akun.
 */
class PublicBookingsController extends Controller
{
    public function __construct(private BookingsService $svc)
    {
    }

    /** GET /public/bookings/availability */
    public function availability(Request $request)
    {
        $q = $request->query();

        return $this->svc->checkAvailability(
            $q['labId'] ?? null,
            $q['tanggal'] ?? null,
            $q['jamMulai'] ?? null,
            $q['jamSelesai'] ?? null,
        );
    }

    /** POST /public/bookings — validasi CreatePublicBookingDto. */
    public function create(Request $request)
    {
        Validator::make($request->all(), [
            'labId' => ['required', 'string'],
            'tanggal' => ['required', 'date'],
            'jamMulai' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'jamSelesai' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'keperluan' => ['required', 'string', 'min:3', 'max:500'],
            'jumlahPeserta' => ['nullable', 'integer', 'min:1'],
            'kebutuhanKhusus' => ['nullable', 'string', 'max:500'],
            'namaPeminjam' => ['required', 'string', 'min:3', 'max:120'],
            'emailPeminjam' => ['required', 'email', 'max:160'],
            'noWhatsapp' => ['nullable', 'string', 'max:30'],
            'nim' => ['nullable', 'string', 'max:30'],
        ], [
            'required' => ':attribute wajib diisi',
            'string' => ':attribute harus berupa teks',
            'date' => ':attribute harus berupa tanggal yang valid',
            'integer' => ':attribute harus berupa bilangan bulat',
            'min' => ':attribute minimal :min',
            'max' => ':attribute maksimal :max',
            // Pesan kustom dari dto/public-booking.dto.ts
            'jamMulai.regex' => 'Jam mulai tidak valid (HH:MM)',
            'jamSelesai.regex' => 'Jam selesai tidak valid (HH:MM)',
            'emailPeminjam.email' => 'Email tidak valid',
        ])->validate();

        return $this->svc->createPublic($request->all());
    }

    /** GET /public/bookings/status */
    public function status(Request $request)
    {
        return $this->svc->findPublicStatus($request->query('kode'), $request->query('email'));
    }
}