<?php

namespace App\Http\Controllers;

use App\Services\BookingsService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/**
 * Port dari apps/api/src/bookings/bookings.controller.ts.
 * Semua rute di bawah middleware auth.jwt + roles (lihat routes/api.php).
 */
class BookingsController extends Controller
{
    public function __construct(private BookingsService $svc)
    {
    }

    /** GET /bookings */
    public function index(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->findAll($request->query(), [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
        ]);
    }

    /** GET /bookings/availability/check */
    public function checkAvailability(Request $request)
    {
        $q = $request->query();

        return $this->svc->checkAvailability(
            $q['labId'] ?? null,
            $q['tanggal'] ?? null,
            $q['jamMulai'] ?? null,
            $q['jamSelesai'] ?? null,
        );
    }

    /** GET /bookings/{id} */
    public function show(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->findOne($id, [
            'sub' => $actor['sub'],
            'role' => $actor['role'],
        ]);
    }

    /** POST /bookings — validasi CreateBookingDto. */
    public function store(Request $request)
    {
        Validator::make($request->all(), [
            'labId' => ['required', 'string'],
            'tanggal' => ['required', 'date'],
            'jamMulai' => ['required', 'string', 'min:4'],
            'jamSelesai' => ['required', 'string', 'min:4'],
            'keperluan' => ['required', 'string', 'min:3', 'max:500'],
            'jumlahPeserta' => ['nullable', 'integer', 'min:1'],
            'kebutuhanKhusus' => ['nullable', 'string', 'max:500'],
            'lampiranUrl' => ['nullable', 'string'],
            'peminjamId' => ['nullable', 'string'],
            'status' => ['nullable', 'string'],
        ], self::defaultMessages())->validate();

        $actor = $request->attributes->get('authUser');

        return $this->svc->create($request->all(), $actor['sub'], $actor['role']);
    }

    /** PATCH /bookings/{id}/approve */
    public function approve(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->approve($id, $actor['sub']);
    }

    /** PATCH /bookings/{id}/reject — validasi RejectBookingDto. */
    public function reject(Request $request, string $id)
    {
        Validator::make($request->all(), [
            'alasan' => ['required', 'string', 'min:3', 'max:500'],
        ], self::defaultMessages())->validate();

        $actor = $request->attributes->get('authUser');

        return $this->svc->reject($id, $request->input('alasan'), $actor['sub']);
    }

    /** PATCH /bookings/{id}/cancel */
    public function cancel(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->cancel($id, $actor['sub'], $actor['role']);
    }

    /** PATCH /bookings/{id}/complete */
    public function complete(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->svc->markComplete($id, $actor['sub']);
    }

    /** Pesan umum untuk aturan yang di DTO tidak punya pesan kustom. */
    private static function defaultMessages(): array
    {
        return [
            'required' => ':attribute wajib diisi',
            'string' => ':attribute harus berupa teks',
            'date' => ':attribute harus berupa tanggal yang valid',
            'integer' => ':attribute harus berupa bilangan bulat',
            'min' => ':attribute minimal :min',
            'max' => ':attribute maksimal :max',
        ];
    }
}