<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

/*
|--------------------------------------------------------------------------
| Halaman Web (Inertia + React)
|--------------------------------------------------------------------------
|
| Semua endpoint JSON tetap berada di routes/api.php dengan prefix /api,
| sehingga path halaman di sini bebas berdampingan dengan endpoint API.
| Path halaman yang tidak dikenal memakai fallback "BelumDimigrasi".
|
*/

// Halaman publik: dapat dibuka tanpa sesi.
Route::get('/', fn () => Inertia::render('landing/Page'))->name('landing');
Route::get('/login', fn () => Inertia::render('login/Page'))->name('login');
Route::get('/attendance/validate', fn () => Inertia::render('attendance/validate/Page'))->name('attendance.validate');

Route::prefix('informasi')->group(function () {
    Route::get('/galeri', fn () => Inertia::render('informasi/galeri/Page'))->name('informasi.galeri');
    Route::get('/jadwal', fn () => Inertia::render('informasi/jadwal/Page'))->name('informasi.jadwal');
    Route::get('/kendala', fn () => Inertia::render('informasi/kendala/Page'))->name('informasi.kendala');
    Route::get('/peminjaman', fn () => Inertia::render('informasi/peminjaman/Page'))->name('informasi.peminjaman');
    Route::get('/program', fn () => Inertia::render('informasi/program/Page'))->name('informasi.program');
    Route::get('/rekrutmen', fn () => Inertia::render('informasi/rekrutmen/Page'))->name('informasi.rekrutmen');
});

Route::middleware('page.access')->group(function () {
    Route::get('/courses', fn () => Inertia::render('courses/Page'))->name('courses');

    // Dasbor per peran
    Route::get('/dashboard', fn () => Inertia::render('dashboard/Page'))->name('dashboard');
    Route::get('/koordinator', fn () => Inertia::render('koordinator/Page'))->name('koordinator');
    Route::get('/kaprodi', fn () => Inertia::render('kaprodi/Page'))->name('kaprodi');
    Route::get('/kaprodi/attendance', fn () => Inertia::render('kaprodi/attendance/Page'))->name('kaprodi.attendance');
    Route::get('/dekan/attendance', fn () => Inertia::render('dekan/attendance/Page'))->name('dekan.attendance');
    Route::get('/dekan/dashboard', fn () => Inertia::render('dekan/dashboard/Page'))->name('dekan.dashboard');
    Route::get('/instruktur', fn () => Inertia::render('instruktur/Page'))->name('instruktur');

    // Modul operasional
    Route::get('/schedules', fn () => Inertia::render('schedules/Page'))->name('schedules');
    Route::get('/labs', fn () => Inertia::render('labs/Page'))->name('labs');
    Route::get('/inventory', fn () => Inertia::render('inventory/Page'))->name('inventory');
    Route::get('/bookings', fn () => Inertia::render('bookings/Page'))->name('bookings');
    Route::get('/issues', fn () => Inertia::render('issues/Page'))->name('issues');

    // Absensi & akademik
    Route::get('/attendance', fn () => Inertia::render('attendance/Page'))->name('attendance');
    Route::get('/attendance/admin', fn () => Inertia::render('attendance/admin/Page'))->name('attendance.admin');
    Route::get('/attendance/class/{courseId}/{kelas}', fn (string $courseId, string $kelas) => Inertia::render('attendance/class/Page', [
        'courseId' => $courseId,
        'kelas' => $kelas,
    ]))->name('attendance.class');
    Route::get('/attendance/class/{courseId}/{kelas}/sesi', fn (string $courseId, string $kelas) => Inertia::render('attendance/sesi/Page', [
        'courseId' => $courseId,
        'kelas' => $kelas,
    ]))->name('attendance.sesi');
    Route::get('/attendance/rekap/{courseId}', fn (string $courseId) => Inertia::render('attendance/rekap/Page', [
        'courseId' => $courseId,
    ]))->name('attendance.rekap');
    Route::get('/instruktur/matakuliah', fn () => Inertia::render('instruktur/matakuliah/Page'))->name('instruktur.matakuliah');
    Route::get('/insentif', fn () => Inertia::render('insentif/Page'))->name('insentif');
    Route::get('/jadwal-tambahan', fn () => Inertia::render('jadwal-tambahan/Page'))->name('jadwal-tambahan');

    // Admin, konten & rekrutmen
    Route::get('/users', fn () => Inertia::render('users/Page'))->name('users');
    Route::get('/periode', fn () => Inertia::render('periode/Page'))->name('periode');
    Route::get('/prodi', fn () => Inertia::render('prodi/Page'))->name('prodi');
    Route::get('/staff', fn () => Inertia::render('staff/Page'))->name('staff');
    Route::get('/dosen', fn () => Inertia::render('dosen/Page'))->name('dosen');
    Route::get('/program', fn () => Inertia::render('program/Page'))->name('program');
    Route::get('/recruitment', fn () => Inertia::render('recruitment/Page'))->name('recruitment');
    Route::get('/reports', fn () => Inertia::render('reports/Page'))->name('reports');
    Route::get('/audit', fn () => Inertia::render('audit/Page'))->name('audit');
    Route::get('/notifications', fn () => Inertia::render('notifications/Page'))->name('notifications');
    Route::get('/profile', fn () => Inertia::render('profile/Page'))->name('profile');
    Route::get('/bugs', fn () => Inertia::render('bugs/Page'))->name('bugs');
    Route::get('/pengaturan', fn () => Inertia::render('pengaturan/Page'))->name('pengaturan');
    Route::get('/konten', fn () => Inertia::render('konten/Page'))->name('konten');
});

Route::fallback(function (Request $request) {
    if ($request->is('api/*')) {
        abort(404);
    }

    return Inertia::render('BelumDimigrasi', [
        'path' => '/'.ltrim($request->path(), '/'),
    ]);
});
