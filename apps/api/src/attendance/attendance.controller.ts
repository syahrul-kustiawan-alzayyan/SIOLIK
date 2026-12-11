import { Body, Controller, Delete, Get, Patch, Post, Param, Query, UseGuards, Req } from "@nestjs/common";
import { Request } from "express";
import { AttendanceService } from "./attendance.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("attendance")
export class AttendanceController {
  constructor(private svc: AttendanceService) {}

  @Post("scan")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN")
  scan(@Body() body: { qrToken: string }, @Req() req: Request) {
    return this.svc.scan(body.qrToken, (req as any).user.sub);
  }

  @Post("manual")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  manual(@Body() body: { sesiId: string; userId: string; status: string; reason: string; tanggal?: string }, @Req() req: Request) {
    return this.svc.manual(body.sesiId, body.userId, body.status, body.reason, (req as any).user.sub, body.tanggal);
  }

  @Post("request-correction")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "INSTRUKTUR", "ASISTEN_DOSEN")
  /** Pengguna mengajukan koreksi absensi; actor diambil dari JWT oleh service. */
  requestCorrection(@Body() body: { sesiId: string; reason: string }) {
    return this.svc.requestCorrection(body.sesiId, body.reason);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN", "KAPRODI")
  list(@Query() q: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.svc.list(q, { sub: user.sub, role: user.role, subRoles: user.subRoles });
  }

  @Get("team")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN")
  team(@Query("date") date: string | undefined, @Req() req: Request) {
    return this.svc.team(date, (req as any).user);
  }

  @Post("team")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR")
  markTeam(
    @Body() body: { sesiId: string; date?: string; records: { userId: string; status: string; reason?: string }[] },
    @Req() req: Request,
  ) {
    return this.svc.markTeam(body.sesiId, body.records, (req as any).user, body.date);
  }

  @Post("instruktur/session")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR")
  createInstrukturSession(
    @Body() body: { mataKuliahId: string; kelas: string; tanggal?: string; pertemuanKe?: number; materi?: string; records: { userId: string; status: string; reason?: string }[] },
    @Req() req: Request,
  ) {
    return this.svc.createInstrukturSession(body, (req as any).user);
  }

  @Patch("instruktur/sessions/:sesiId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "INSTRUKTUR")
  updateInstrukturSession(
    @Param("sesiId") sesiId: string,
    @Body() body: { tanggal?: string; pertemuanKe?: number | null; materi?: string | null; records: { id: string; status: string }[] },
    @Req() req: Request,
  ) {
    return this.svc.updateInstrukturSession(sesiId, body, (req as any).user);
  }

  @Post("instruktur/sessions/:sesiId/qr")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "INSTRUKTUR")
  instrukturSessionQr(
    @Param("sesiId") sesiId: string,
    @Body() body: { tanggal?: string; pertemuanKe?: number | null },
    @Req() req: Request,
  ) {
    return this.svc.instrukturSessionQr(sesiId, body, (req as any).user);
  }

  @Get("instruktur/sessions/:sesiId/status")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "INSTRUKTUR", "ASISTEN_DOSEN")
  /** Status validasi KM untuk memantau sesi yang baru dibuat (polling ringan). */
  instrukturSessionStatus(
    @Param("sesiId") sesiId: string,
    @Query() q: any,
    @Req() req: Request,
  ) {
    return this.svc.instrukturSessionStatus(sesiId, q, (req as any).user);
  }

  @Delete("instruktur/sessions/:sesiId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "INSTRUKTUR")
  /** Hapus sesi absensi instruktur yang belum divalidasi KM (soft delete catatan). */
  instrukturSessionDelete(
    @Param("sesiId") sesiId: string,
    @Query() q: any,
    @Req() req: Request,
  ) {
    return this.svc.instrukturSessionDelete(sesiId, q, (req as any).user);
  }

  @Post("validate")
  /** Validasi token QR oleh KM kelas tanpa perlu login. */
  validateScan(@Body() body: { qrToken: string }, @Req() req: Request) {
    return this.svc.validateScan(body.qrToken, (req as any).user?.sub ?? "KM_CLASS");
  }

  @Post("validate/confirm")
  /** Konfirmasi validasi QR oleh KM kelas tanpa perlu login. */
  confirmValidation(@Body() body: { qrToken: string }, @Req() req: Request) {
    return this.svc.confirmValidation(body.qrToken, (req as any).user?.sub ?? "KM_CLASS");
  }

  @Get("admin/stats")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "LEADER")
  /** Statistik rekap absensi untuk halaman admin. Tidak perlu data aktor JWT. */
  adminStats(@Query() q: any) {
    return this.svc.adminStats(q?.periodeId);
  }

  @Get("admin/courses")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "LEADER")
  /** Daftar mata kuliah yang dikelola admin untuk tampilan daftar absensi. */
  adminCourses(@Query() q: any) {
    return this.svc.adminCourses(q?.periodeId);
  }

  @Get("admin/courses/:courseId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "LEADER")
  adminCourseDetail(@Param("courseId") courseId: string, @Query() q: any) {
    return this.svc.adminCourseDetail(courseId, q?.periodeId);
  }

  @Post("admin/adjust")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "LEADER")
  adminAdjust(@Body() body: any, @Req() req: Request) {
    return this.svc.adminAdjustSession(body, (req as any).user);
  }

  @Get("kaprodi/recap")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("KAPRODI")
  kaprodiRecap(@Query() q: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.svc.kaprodiRecap(
      { periodeId: q?.periodeId, prodiId: q?.prodiId },
      { sub: user.sub, role: user.role, prodiId: user.prodiId },
    );
  }

  @Post("kaprodi/validate")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("KAPRODI")
  kaprodiValidate(@Body() body: { attendanceId: string; validated: boolean }, @Req() req: Request) {
    const user = (req as any).user;
    return this.svc.kaprodiValidate(body.attendanceId, body.validated, {
      sub: user.sub,
      role: user.role,
      prodiId: user.prodiId,
    });
  }

  @Post("kaprodi/validate-session")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("KAPRODI")
  kaprodiValidateSession(
    @Body() body: { sesiId: string; tanggal: string; pertemuanKe?: number | null; validated?: boolean },
    @Req() req: Request,
  ) {
    const user = (req as any).user;
    return this.svc.kaprodiValidateSession(body, {
      sub: user.sub,
      role: user.role,
      prodiId: user.prodiId,
    });
  }

  @Get("instruktur/courses")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN")
  instrukturCourses(@Query() q: any, @Req() req: Request) {
    return this.svc.instrukturCourses((req as any).user.sub, q?.periodeId);
  }

  @Get("instruktur/sessions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN")
  instrukturSessions(@Query() q: any, @Req() req: Request) {
    return this.svc.instrukturSessions(
      (req as any).user.sub,
      Number(q.limit) || 20,
      q.periodeId,
    );
  }

  @Get("recap/:sesiId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "LEADER")
  recap(@Param("sesiId") sesiId: string) { return this.svc.recap(sesiId); }

  @Get("enrollments/:sesiId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  enrollments(@Param("sesiId") sesiId: string) { return this.svc.enrollments(sesiId); }

  @Post("enrollments")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  addEnrollment(@Body() body: { sesiId: string; userId: string }, @Req() req: Request) {
    return this.svc.addEnrollment(body.sesiId, body.userId, (req as any).user.sub);
  }

  @Delete("enrollments/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  removeEnrollment(@Param("id") id: string, @Req() req: Request) {
    return this.svc.removeEnrollment(id, (req as any).user.sub);
  }

  @Post("session-token")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  createSessionToken(@Body() body: { sesiId: string }, @Req() req: Request) {
    return this.svc.createSessionToken(body.sesiId, (req as any).user.sub);
  }

  @Get("session-token/mine")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  mySessionTokens(@Req() req: Request) {
    return this.svc.activeSessionTokens((req as any).user.sub);
  }
}
