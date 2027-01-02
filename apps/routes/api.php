<?php

use App\Http\Controllers;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Rute API SIOLIK (pengganti apps/api NestJS)
|--------------------------------------------------------------------------
|
| Prefiks TIDAK memakai /api — frontend memanggil path apa adanya
| (mis. /auth/login). Rute dengan hanya "roles" tanpa "auth.jwt" adalah
| PUBLIK meniru @Roles tanpa @UseGuards di NestJS.
|
*/

// ── Health ──────────────────────────────────────────────────────────────────
Route::get('/health', [Controllers\HealthController::class, 'check']);

// ── Auth ────────────────────────────────────────────────────────────────────
Route::post('/auth/login', [Controllers\AuthController::class, 'login']);
Route::post('/auth/refresh', [Controllers\AuthController::class, 'refresh']);
Route::post('/auth/logout', [Controllers\AuthController::class, 'logout']);

Route::middleware('auth.jwt')->group(function () {
    Route::get('/auth/me', [Controllers\AuthController::class, 'me']);
    Route::get('/auth/profile', [Controllers\AuthController::class, 'profile']);
    Route::patch('/auth/profile', [Controllers\AuthController::class, 'updateProfile']);
    Route::patch('/auth/password', [Controllers\AuthController::class, 'changePassword']);
});

// ── Publik: peminjaman, kendala, rekrutmen, konten, unggah berkas ───────────
Route::get('/public/bookings/availability', [Controllers\PublicBookingsController::class, 'availability']);
Route::post('/public/bookings', [Controllers\PublicBookingsController::class, 'create']);
Route::get('/public/bookings/status', [Controllers\PublicBookingsController::class, 'status']);

Route::post('/public/issues', [Controllers\PublicIssuesController::class, 'create']);
Route::get('/public/issues/status', [Controllers\PublicIssuesController::class, 'status']);

Route::get('/public/recruitment/periods', [Controllers\PublicRecruitmentController::class, 'periods']);
Route::post('/public/recruitment/applications', [Controllers\PublicRecruitmentController::class, 'apply']);
Route::get('/public/recruitment/status', [Controllers\PublicRecruitmentController::class, 'status'])
    ->middleware('throttle:20,1');

Route::get('/public/programs', [Controllers\PublicProgramController::class, 'index']);
Route::post('/public/programs/{id}/submissions', [Controllers\PublicProgramController::class, 'submit'])
    ->middleware('throttle:30,1');

Route::get('/public/content', [Controllers\PublicContentController::class, 'content']);
Route::get('/public/settings', [Controllers\PublicContentController::class, 'settings']);

Route::post('/public/files/upload', [Controllers\PublicFilesController::class, 'upload']);

// ── Users (semua butuh login) ───────────────────────────────────────────────
Route::middleware('auth.jwt')->group(function () {
    Route::prefix('users')->group(function () {
        Route::get('/', [Controllers\UsersController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI,DEKAN');
        Route::get('/dosen', [Controllers\UsersController::class, 'dosen'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI,DEKAN');
        Route::post('/import', [Controllers\UsersController::class, 'importCsv'])->middleware('roles:ADMIN_SYSTEM');
        Route::post('/periode-sync', [Controllers\UsersController::class, 'syncPeriode'])->middleware('roles:ADMIN_SYSTEM');
        Route::get('/{id}', [Controllers\UsersController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
        Route::post('/', [Controllers\UsersController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::put('/{id}', [Controllers\UsersController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::patch('/{id}/deactivate', [Controllers\UsersController::class, 'deactivate'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::patch('/{id}/activate', [Controllers\UsersController::class, 'activate'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::patch('/{id}/reset-password', [Controllers\UsersController::class, 'resetPassword'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    });

    // Dosen (nama saja, tanpa mata kuliah atau jadwal)
    Route::prefix('dosen')->group(function () {
        Route::get('/', [Controllers\DosenController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI,DEKAN');
        Route::post('/', [Controllers\DosenController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::put('/{id}', [Controllers\DosenController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::delete('/{id}', [Controllers\DosenController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    });
});

// ── Labs (baca publik; tulis admin/koordinator) ─────────────────────────────
Route::get('/labs', [Controllers\LabsController::class, 'index']);
Route::get('/labs/{id}', [Controllers\LabsController::class, 'show']);
Route::middleware('auth.jwt')->group(function () {
    Route::post('/labs', [Controllers\LabsController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::put('/labs/{id}', [Controllers\LabsController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::delete('/labs/{id}', [Controllers\LabsController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Schedules (baca publik; mine + tulis terautentikasi) ────────────────────
Route::get('/schedules', [Controllers\SchedulesController::class, 'index']);
Route::get('/schedules/mine', [Controllers\SchedulesController::class, 'mine'])->middleware('auth.jwt')->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
Route::get('/schedules/{id}', [Controllers\SchedulesController::class, 'show']);
Route::middleware('auth.jwt')->group(function () {
    Route::post('/schedules', [Controllers\SchedulesController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::post('/schedules/import', [Controllers\SchedulesController::class, 'importCsv'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::put('/schedules/{id}', [Controllers\SchedulesController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::delete('/schedules/{id}', [Controllers\SchedulesController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::post('/schedules/{id}/duplicate', [Controllers\SchedulesController::class, 'duplicate'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Courses ─────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('courses')->group(function () {
    Route::get('/', [Controllers\CoursesController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI,DEKAN');
    Route::post('/personel', [Controllers\CoursesController::class, 'createPersonel'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::post('/', [Controllers\CoursesController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::get('/{id}', [Controllers\CoursesController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::put('/{id}', [Controllers\CoursesController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::delete('/{id}', [Controllers\CoursesController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::post('/{id}/kelas', [Controllers\CoursesController::class, 'createKelas'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::put('/{id}/kelas/{scheduleId}', [Controllers\CoursesController::class, 'updateKelas'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::delete('/{id}/kelas/{scheduleId}', [Controllers\CoursesController::class, 'removeKelas'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Bookings ────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('bookings')->group(function () {
    Route::get('/', [Controllers\BookingsController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,DEKAN');
    Route::get('/availability/check', [Controllers\BookingsController::class, 'checkAvailability'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::get('/{id}', [Controllers\BookingsController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,DEKAN');
    Route::post('/', [Controllers\BookingsController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::patch('/{id}/approve', [Controllers\BookingsController::class, 'approve'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/reject', [Controllers\BookingsController::class, 'reject'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/cancel', [Controllers\BookingsController::class, 'cancel'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::patch('/{id}/complete', [Controllers\BookingsController::class, 'complete'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Issues ──────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('issues')->group(function () {
    Route::get('/', [Controllers\IssuesController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI,DEKAN');
    Route::post('/', [Controllers\IssuesController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::get('/{id}', [Controllers\IssuesController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI,DEKAN');
    Route::patch('/{id}/verify', [Controllers\IssuesController::class, 'verify'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/status', [Controllers\IssuesController::class, 'updateStatus'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/reopen', [Controllers\IssuesController::class, 'reopen'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
});

// ── Inventory ───────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('inventory')->group(function () {
    Route::get('/', [Controllers\InventoryController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,DEKAN');
    Route::get('/summary', [Controllers\InventoryController::class, 'summary'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::post('/import', [Controllers\InventoryController::class, 'importCsv'])->middleware('roles:ADMIN_SYSTEM');
    Route::get('/{id}', [Controllers\InventoryController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::post('/', [Controllers\InventoryController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::put('/{id}', [Controllers\InventoryController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/mutate', [Controllers\InventoryController::class, 'mutate'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::delete('/{id}', [Controllers\InventoryController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Attendance ──────────────────────────────────────────────────────────────
Route::prefix('attendance')->group(function () {
    // Publik: validasi QR oleh KM kelas tanpa login.
    Route::post('/validate', [Controllers\AttendanceController::class, 'validateScan']);
    Route::post('/validate/confirm', [Controllers\AttendanceController::class, 'confirmValidation']);

    Route::middleware('auth.jwt')->group(function () {
        Route::get('/', [Controllers\AttendanceController::class, 'list'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI');
        Route::post('/scan', [Controllers\AttendanceController::class, 'scan'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
        Route::post('/manual', [Controllers\AttendanceController::class, 'manual'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::post('/request-correction', [Controllers\AttendanceController::class, 'requestCorrection'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
        Route::get('/team', [Controllers\AttendanceController::class, 'team'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
        Route::post('/team', [Controllers\AttendanceController::class, 'markTeam'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');

        Route::post('/instruktur/session', [Controllers\AttendanceController::class, 'createInstrukturSession'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
        Route::patch('/instruktur/sessions/{sesiId}', [Controllers\AttendanceController::class, 'updateInstrukturSession'])->middleware('roles:ADMIN_SYSTEM,INSTRUKTUR');
        Route::post('/instruktur/sessions/{sesiId}/qr', [Controllers\AttendanceController::class, 'instrukturSessionQr'])->middleware('roles:ADMIN_SYSTEM,INSTRUKTUR');
        Route::get('/instruktur/sessions/{sesiId}/status', [Controllers\AttendanceController::class, 'instrukturSessionStatus'])->middleware('roles:ADMIN_SYSTEM,INSTRUKTUR');
        Route::delete('/instruktur/sessions/{sesiId}', [Controllers\AttendanceController::class, 'instrukturSessionDelete'])->middleware('roles:ADMIN_SYSTEM,INSTRUKTUR');
        Route::get('/instruktur/courses', [Controllers\AttendanceController::class, 'instrukturCourses'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
        Route::get('/instruktur/sessions', [Controllers\AttendanceController::class, 'instrukturSessions'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');

        Route::get('/admin/stats', [Controllers\AttendanceController::class, 'adminStats'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::get('/admin/courses', [Controllers\AttendanceController::class, 'adminCourses'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::get('/admin/courses/{courseId}', [Controllers\AttendanceController::class, 'adminCourseDetail'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::post('/admin/adjust', [Controllers\AttendanceController::class, 'adminAdjust'])->middleware('roles:ADMIN_SYSTEM');

        Route::get('/kaprodi/recap', [Controllers\AttendanceController::class, 'kaprodiRecap'])->middleware('roles:KAPRODI');
        Route::get('/dekan/recap', [Controllers\AttendanceController::class, 'dekanRecap'])->middleware('roles:ADMIN_SYSTEM,DEKAN');
        Route::post('/kaprodi/validate', [Controllers\AttendanceController::class, 'kaprodiValidate'])->middleware('roles:KAPRODI');
        Route::post('/kaprodi/validate-session', [Controllers\AttendanceController::class, 'kaprodiValidateSession'])->middleware('roles:KAPRODI');

        Route::get('/recap/{sesiId}', [Controllers\AttendanceController::class, 'recap'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::get('/enrollments/{sesiId}', [Controllers\AttendanceController::class, 'enrollments'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::post('/enrollments', [Controllers\AttendanceController::class, 'addEnrollment'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::delete('/enrollments/{id}', [Controllers\AttendanceController::class, 'removeEnrollment'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::post('/session-token', [Controllers\AttendanceController::class, 'createSessionToken'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
        Route::get('/session-token/mine', [Controllers\AttendanceController::class, 'mySessionTokens'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    });
});

// ── Insentif ────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('insentif')->group(function () {
    Route::get('/rates', [Controllers\InsentifController::class, 'rates'])->middleware('roles:KAPRODI');
    Route::put('/rates', [Controllers\InsentifController::class, 'upsertRate'])->middleware('roles:KAPRODI');
    Route::delete('/rates/{id}', [Controllers\InsentifController::class, 'removeRate'])->middleware('roles:KAPRODI');
    Route::get('/rekap', [Controllers\InsentifController::class, 'rekap'])->middleware('roles:KAPRODI,ADMIN_SYSTEM,INSTRUKTUR');
    Route::get('/export', [Controllers\InsentifController::class, 'exportXlsx'])->middleware('roles:KAPRODI,ADMIN_SYSTEM,INSTRUKTUR');
});

// ── Recruitment ─────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('recruitment')->group(function () {
    Route::get('/periods', [Controllers\RecruitmentController::class, 'periods'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI');
    Route::post('/periods', [Controllers\RecruitmentController::class, 'createPeriod'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::get('/periods/{id}', [Controllers\RecruitmentController::class, 'period'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::patch('/periods/{id}', [Controllers\RecruitmentController::class, 'updatePeriod'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/periods/{id}/close', [Controllers\RecruitmentController::class, 'closePeriod'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::get('/applications', [Controllers\RecruitmentController::class, 'applications'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/applications/mine', [Controllers\RecruitmentController::class, 'mine'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::post('/applications', [Controllers\RecruitmentController::class, 'apply'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::patch('/applications/{id}/status', [Controllers\RecruitmentController::class, 'updateStatus'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/applications/{id}/process', [Controllers\RecruitmentController::class, 'markProcess'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Reports ─────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('programs')->group(function () {
    Route::get('/', [Controllers\ProgramController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::post('/', [Controllers\ProgramController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/{id}', [Controllers\ProgramController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::put('/{id}', [Controllers\ProgramController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::patch('/{id}/status', [Controllers\ProgramController::class, 'updateStatus'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::delete('/{id}', [Controllers\ProgramController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/{id}/submissions', [Controllers\ProgramController::class, 'submissions'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
});

Route::middleware('auth.jwt')->prefix('reports')->group(function () {
    Route::get('/today', [Controllers\ReportsController::class, 'today'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI');
    Route::get('/dashboard', [Controllers\ReportsController::class, 'dashboard'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/weekly', [Controllers\ReportsController::class, 'weekly'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/usage', [Controllers\ReportsController::class, 'usage'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});

// ── Notifications ───────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('notifications')->group(function () {
    Route::get('/', [Controllers\NotificationsController::class, 'index']);
    Route::get('/unread-count', [Controllers\NotificationsController::class, 'unreadCount']);
    Route::patch('/read-all', [Controllers\NotificationsController::class, 'markAllRead']);
    Route::patch('/{id}/read', [Controllers\NotificationsController::class, 'markRead']);
});

// ── Files ───────────────────────────────────────────────────────────────────
Route::post('/files/upload', [Controllers\FilesController::class, 'upload'])
    ->middleware('auth.jwt')
    ->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR,KAPRODI');

// ── Prodi ───────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('prodi')->group(function () {
    Route::get('/', [Controllers\ProdiController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::post('/', [Controllers\ProdiController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::get('/{id}', [Controllers\ProdiController::class, 'show'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::put('/{id}', [Controllers\ProdiController::class, 'update'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::delete('/{id}', [Controllers\ProdiController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
    Route::post('/{id}/kaprodi', [Controllers\ProdiController::class, 'setKaprodi'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,KAPRODI');
});

// ── Periode ─────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('periode')->group(function () {
    Route::get('/', [Controllers\PeriodeController::class, 'index']);
    Route::get('/{id}', [Controllers\PeriodeController::class, 'show'])->middleware('roles:ADMIN_SYSTEM');
    Route::post('/', [Controllers\PeriodeController::class, 'store'])->middleware('roles:ADMIN_SYSTEM');
    Route::put('/{id}', [Controllers\PeriodeController::class, 'update'])->middleware('roles:ADMIN_SYSTEM');
    Route::delete('/{id}', [Controllers\PeriodeController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM');
});

// ── Audit logs ──────────────────────────────────────────────────────────────
Route::get('/audit-logs', [Controllers\AuditController::class, 'index'])
    ->middleware('auth.jwt')
    ->middleware('roles:ADMIN_SYSTEM,COORDINATOR');

// ── Content ─────────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->group(function () {
    Route::get('/content', [Controllers\ContentController::class, 'content'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::put('/content', [Controllers\ContentController::class, 'saveContent'])->middleware('roles:ADMIN_SYSTEM');
    Route::put('/content/prestasi', [Controllers\ContentController::class, 'savePrestasi'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::get('/content/settings', [Controllers\ContentController::class, 'settings'])->middleware('roles:ADMIN_SYSTEM');
    Route::put('/content/settings', [Controllers\ContentController::class, 'saveSettings'])->middleware('roles:ADMIN_SYSTEM');
});

// ── System bugs ─────────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('system-bugs')->group(function () {
    Route::get('/', [Controllers\SystemBugController::class, 'index'])->middleware('roles:ADMIN_SYSTEM');
    Route::get('/stats', [Controllers\SystemBugController::class, 'stats'])->middleware('roles:ADMIN_SYSTEM');
    Route::post('/', [Controllers\SystemBugController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::get('/{id}', [Controllers\SystemBugController::class, 'show'])->middleware('roles:ADMIN_SYSTEM');
    Route::patch('/{id}/status', [Controllers\SystemBugController::class, 'updateStatus'])->middleware('roles:ADMIN_SYSTEM');
    Route::patch('/{id}/resolve', [Controllers\SystemBugController::class, 'resolve'])->middleware('roles:ADMIN_SYSTEM');
    Route::delete('/{id}', [Controllers\SystemBugController::class, 'destroy'])->middleware('roles:ADMIN_SYSTEM');
});

// ── Jadwal tambahan ─────────────────────────────────────────────────────────
Route::middleware('auth.jwt')->prefix('jadwal-tambahan')->group(function () {
    Route::get('/', [Controllers\JadwalTambahanController::class, 'index'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR,INSTRUKTUR');
    Route::post('/', [Controllers\JadwalTambahanController::class, 'store'])->middleware('roles:ADMIN_SYSTEM,INSTRUKTUR');
    Route::patch('/{id}/setujui', [Controllers\JadwalTambahanController::class, 'setujui'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
    Route::patch('/{id}/tolak', [Controllers\JadwalTambahanController::class, 'tolak'])->middleware('roles:ADMIN_SYSTEM,COORDINATOR');
});
