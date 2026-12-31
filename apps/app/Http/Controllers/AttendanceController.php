<?php

namespace App\Http\Controllers;

use App\Services\AttendanceService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/attendance/attendance.controller.ts.
 *
 * Satu method publik per rute di routes/api.php (bagian Attendance).
 * Aktor diambil dari atribut `authUser` yang diisi middleware `auth.jwt`;
 * rute validasi QR bersifat publik sehingga aktor default 'KM_CLASS'
 * (meniru `(req as any).user?.sub ?? "KM_CLASS"`).
 */
class AttendanceController extends Controller
{
    public function __construct(private AttendanceService $svc)
    {
    }

    /** Aktor dari JWT (null pada rute publik). */
    private function actor(Request $request): ?array
    {
        return $request->attributes->get('authUser');
    }

    /** `user.sub` dari JWT. */
    private function actorSub(Request $request): string
    {
        return (string) ($this->actor($request)['sub'] ?? '');
    }

    /** @see AttendanceController.scan */
    public function scan(Request $request)
    {
        return $this->svc->scan((string) $request->input('qrToken'), $this->actorSub($request));
    }

    /** @see AttendanceController.manual */
    public function manual(Request $request)
    {
        return $this->svc->manual(
            (string) $request->input('sesiId'),
            (string) $request->input('userId'),
            (string) $request->input('status'),
            (string) $request->input('reason'),
            $this->actorSub($request),
            $request->input('tanggal'),
        );
    }

    /**
     * Pengguna mengajukan koreksi absensi; actor diambil dari JWT oleh service.
     * @see AttendanceController.requestCorrection
     */
    public function requestCorrection(Request $request)
    {
        return $this->svc->requestCorrection(
            (string) $request->input('sesiId'),
            (string) $request->input('reason'),
        );
    }

    /** @see AttendanceController.list */
    public function list(Request $request)
    {
        return $this->svc->list($request->query(), $this->actor($request));
    }

    /** @see AttendanceController.team */
    public function team(Request $request)
    {
        return $this->svc->team($request->query('date'), $this->actor($request) ?? []);
    }

    /** @see AttendanceController.markTeam */
    public function markTeam(Request $request)
    {
        return $this->svc->markTeam(
            (string) $request->input('sesiId'),
            $request->input('records'),
            $this->actor($request) ?? [],
            $request->input('date'),
        );
    }

    /** @see AttendanceController.createInstrukturSession */
    public function createInstrukturSession(Request $request)
    {
        return $this->svc->createInstrukturSession($request->all(), $this->actor($request) ?? []);
    }

    /** @see AttendanceController.updateInstrukturSession */
    public function updateInstrukturSession(Request $request, string $sesiId)
    {
        return $this->svc->updateInstrukturSession($sesiId, $request->all(), $this->actor($request) ?? []);
    }

    /** @see AttendanceController.instrukturSessionQr */
    public function instrukturSessionQr(Request $request, string $sesiId)
    {
        return $this->svc->instrukturSessionQr($sesiId, $request->all(), $this->actor($request) ?? []);
    }

    /**
     * Status validasi KM untuk memantau sesi yang baru dibuat (polling ringan).
     * @see AttendanceController.instrukturSessionStatus
     */
    public function instrukturSessionStatus(Request $request, string $sesiId)
    {
        return $this->svc->instrukturSessionStatus($sesiId, $request->query(), $this->actor($request) ?? []);
    }

    /**
     * Hapus sesi absensi instruktur yang belum divalidasi KM (soft delete catatan).
     * @see AttendanceController.instrukturSessionDelete
     */
    public function instrukturSessionDelete(Request $request, string $sesiId)
    {
        return $this->svc->instrukturSessionDelete($sesiId, $request->query(), $this->actor($request) ?? []);
    }

    /**
     * Validasi token QR oleh KM kelas tanpa perlu login (rute publik).
     * @see AttendanceController.validateScan
     */
    public function validateScan(Request $request)
    {
        $actor = $this->actor($request);

        return $this->svc->validateScan((string) $request->input('qrToken'), $actor['sub'] ?? 'KM_CLASS');
    }

    /**
     * Konfirmasi validasi QR oleh KM kelas tanpa perlu login (rute publik).
     * @see AttendanceController.confirmValidation
     */
    public function confirmValidation(Request $request)
    {
        $actor = $this->actor($request);

        return $this->svc->confirmValidation((string) $request->input('qrToken'), $actor['sub'] ?? 'KM_CLASS');
    }

    /**
     * Statistik rekap absensi untuk halaman admin. Tidak perlu data aktor JWT.
     * @see AttendanceController.adminStats
     */
    public function adminStats(Request $request)
    {
        return $this->svc->adminStats($request->query('periodeId'));
    }

    /**
     * Daftar mata kuliah yang dikelola admin untuk tampilan daftar absensi.
     * @see AttendanceController.adminCourses
     */
    public function adminCourses(Request $request)
    {
        return $this->svc->adminCourses($request->query('periodeId'));
    }

    /** @see AttendanceController.adminCourseDetail */
    public function adminCourseDetail(Request $request, string $courseId)
    {
        return $this->svc->adminCourseDetail($courseId, $request->query('periodeId'));
    }

    /** @see AttendanceController.adminAdjust */
    public function adminAdjust(Request $request)
    {
        return $this->svc->adminAdjustSession($request->all(), $this->actor($request) ?? []);
    }

    /** @see AttendanceController.kaprodiRecap */
    public function kaprodiRecap(Request $request)
    {
        return $this->svc->kaprodiRecap(
            [
                'periodeId' => $request->query('periodeId'),
                'prodiId' => $request->query('prodiId'),
            ],
            $this->actor($request) ?? [],
        );
    }

    /** @see AttendanceController.dekanRecap */
    public function dekanRecap(Request $request)
    {
        return $this->svc->dekanRecap(
            [
                'periodeId' => $request->query('periodeId'),
            ],
            $this->actor($request) ?? [],
        );
    }

    /** @see AttendanceController.kaprodiValidate */
    public function kaprodiValidate(Request $request)
    {
        return $this->svc->kaprodiValidate(
            (string) $request->input('attendanceId'),
            (bool) $request->input('validated'),
            $this->actor($request) ?? [],
        );
    }

    /** @see AttendanceController.kaprodiValidateSession */
    public function kaprodiValidateSession(Request $request)
    {
        return $this->svc->kaprodiValidateSession($request->all(), $this->actor($request) ?? []);
    }

    /** @see AttendanceController.instrukturCourses */
    public function instrukturCourses(Request $request)
    {
        return $this->svc->instrukturCourses($this->actorSub($request), $request->query('periodeId'));
    }

    /** @see AttendanceController.instrukturSessions */
    public function instrukturSessions(Request $request)
    {
        return $this->svc->instrukturSessions(
            $this->actorSub($request),
            (int) $request->query('limit'),
            $request->query('periodeId'),
        );
    }

    /** @see AttendanceController.recap */
    public function recap(string $sesiId)
    {
        return $this->svc->recap($sesiId);
    }

    /** @see AttendanceController.enrollments */
    public function enrollments(string $sesiId)
    {
        return $this->svc->enrollments($sesiId);
    }

    /** @see AttendanceController.addEnrollment */
    public function addEnrollment(Request $request)
    {
        return $this->svc->addEnrollment(
            (string) $request->input('sesiId'),
            (string) $request->input('userId'),
            $this->actorSub($request),
        );
    }

    /** @see AttendanceController.removeEnrollment */
    public function removeEnrollment(Request $request, string $id)
    {
        return $this->svc->removeEnrollment($id, $this->actorSub($request));
    }

    /** @see AttendanceController.createSessionToken */
    public function createSessionToken(Request $request)
    {
        return $this->svc->createSessionToken((string) $request->input('sesiId'), $this->actorSub($request));
    }

    /** @see AttendanceController.mySessionTokens */
    public function mySessionTokens(Request $request)
    {
        return $this->svc->activeSessionTokens($this->actorSub($request));
    }
}