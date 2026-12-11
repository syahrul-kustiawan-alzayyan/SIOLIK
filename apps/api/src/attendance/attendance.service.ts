import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from "@nestjs/common";
import { randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  DAY_NAMES,
  dayOfWeekJakarta,
  jakartaParts,
  parseTimeToMinutes,
  startOfJakartaDay,
  todayJakarta,
} from "../common/time";

const TOLERANCE_MIN = 15;
const TOKEN_TTL_MIN = 15;
const MAX_LIMIT = 500;
const ATTENDANCE_STATUSES = ["HADIR", "TIDAK_HADIR"] as const;
const TEAM_MARK = "INSTRUKTUR";
type TeamStatus = (typeof ATTENDANCE_STATUSES)[number];

type SessionActor = { sub: string; role: string; subRoles?: string[] };

/**
 * Peran pengajar yang dapat absen pada sesi tim.
 *
 * Instruktur dan asisten dosen kini memakai `role` langsung (bukan subRole),
 * sedangkan akun lama masih menyimpan penandanya di `subRoles`. `role` diperiksa
 * lebih dulu karena itu sumber kebenaran terbaru; `subRoles` hanya jadi cadangan
 * untuk akun lama yang belum diperbarui.
 */
import { peranPengajar } from "../common/peran-pengajar";

type PeranPengajar = "INSTRUKTUR" | "ASISTEN_DOSEN" | null;

/**
 * Daftar tim pengajar selalu menampilkan instruktur di atas asisten dosen.
 * Urutan nama di dalam peran yang sama menjaga hasil tetap stabil.
 */
function sortPengajar<T extends { peran?: string | null; nama?: string | null }>(members: T[]): T[] {
  const urutan: Record<string, number> = { INSTRUKTUR: 0, ASISTEN_DOSEN: 1 };
  return [...members].sort(
    (a, b) =>
      (urutan[a.peran ?? ""] ?? 2) - (urutan[b.peran ?? ""] ?? 2) ||
      String(a.nama ?? "").localeCompare(String(b.nama ?? ""), "id"),
  );
}

@Injectable()
export class AttendanceService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notif: NotificationsService) {}

  /** ID periode akademik aktif, dipakai sebagai default filter data absensi. */
  private async currentPeriodeId(): Promise<string | null> {
    const current = await this.prisma.periode.findFirst({ where: { isCurrent: true, deletedAt: null }, select: { id: true } });
    return current?.id ?? null;
  }

  /** Sesi yang sedang berjalan di lab pada waktu sekarang (zona Jakarta). */
  private async findActiveSession(labId: string, now = new Date()) {
    const today = startOfJakartaDay(now);
    const hari = dayOfWeekJakarta(today);
    const minutes = jakartaParts(now).minutes;
    const sessions = await this.prisma.schedule.findMany({
      where: { labId, hari, deletedAt: null, status: "AKTIF" },
    });
    return (
      sessions.find((s) => {
        const mulai = startOfJakartaDay(s.tanggalMulai);
        const selesai = startOfJakartaDay(s.tanggalSelesai);
        if (today < mulai || today > selesai) return false;
        const start = parseTimeToMinutes(s.jamMulai);
        const end = parseTimeToMinutes(s.jamSelesai);
        return minutes >= start - 10 && minutes <= end + TOLERANCE_MIN;
      }) || null
    );
  }

  async scan(qrToken: string, userId: string) {
    if (!qrToken || !qrToken.trim()) throw new BadRequestException("QR code tidak valid");
    const now = new Date();

    // 1. Token sesi (berotasi, kedaluwarsa 15 menit)
    const sessionToken = await this.prisma.sessionQrToken.findUnique({
      where: { token: qrToken.trim() },
      include: { schedule: true },
    });
    let active = null;
    if (sessionToken && sessionToken.expiresAt > now) {
      const s = sessionToken.schedule;
      const today = startOfJakartaDay(now);
      const inRange = today >= startOfJakartaDay(s.tanggalMulai) && today <= startOfJakartaDay(s.tanggalSelesai);
      if (s.deletedAt || s.status !== "AKTIF" || !inRange) throw new BadRequestException("QR sesi tidak berlaku hari ini");
      active = s;
    }

    // 2. Token statis lab (kompatibel dengan QR cetak) — tetap butuh sesi aktif + enrollment
    if (!active) {
      const lab = await this.prisma.lab.findUnique({ where: { qrToken: qrToken.trim() } });
      if (!lab || lab.deletedAt) throw new BadRequestException("QR code tidak valid");
      active = await this.findActiveSession(lab.id, now);
      if (!active) throw new BadRequestException("Tidak ada sesi praktikum yang sedang berlangsung di lab ini");
    }

    // 3. Hanya peserta terdaftar pada sesi tersebut
    const enrollment = await this.prisma.classEnrollment.findUnique({
      where: { scheduleId_userId: { scheduleId: active.id, userId } },
    });
    if (!enrollment || enrollment.deletedAt) {
      throw new ForbiddenException("Anda tidak terdaftar pada kelas praktikum ini");
    }

    const today = todayJakarta();
    const existing = await this.prisma.attendance.findFirst({
      where: { sesiId: active.id, userId, tanggal: today, pertemuanKe: null, deletedAt: null },
    });
    if (existing) throw new BadRequestException("Anda sudah melakukan absensi untuk sesi ini");

    // Dengan status biner, setiap pemindaian QR yang valid dalam jendela sesi
    // dicatat sebagai HADIR. Keterlambatan tidak memiliki status tersendiri.
    const status = "HADIR" as const;

    const att = await this.prisma.attendance.create({
      data: {
        sesiId: active.id,
        userId,
        labId: active.labId,
        periodeId: active.periodeId ?? null,
        tanggal: today,
        scannedAt: now,
        status: status as any,
        qrTokenScanned: qrToken.trim(),
      },
    });
    await this.audit.log({ actorId: userId, action: "SCAN_ATTENDANCE", objectType: "Attendance", objectId: att.id, newValue: att });
    return {
      attendance: att,
      session: { id: active.id, mataKuliah: active.mataKuliah, kelas: active.kelas, jamMulai: active.jamMulai, jamSelesai: active.jamSelesai },
      status,
    };
  }

  async createSessionToken(
    sesiId: string,
    actorId: string,
    scope?: { tanggal?: Date; pertemuanKe?: number | null },
  ) {
    const sesi = await this.prisma.schedule.findUnique({ where: { id: sesiId } });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi tidak ditemukan");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TOKEN_TTL_MIN * 60 * 1000);
    // bersihkan token kedaluwarsa milik sesi ini
    await this.prisma.sessionQrToken.deleteMany({ where: { scheduleId: sesiId, expiresAt: { lt: now } } });
    const token = randomBytes(9).toString("base64url");
    const created = await this.prisma.sessionQrToken.create({
      data: {
        scheduleId: sesiId,
        token,
        expiresAt,
        createdBy: actorId,
        tanggal: scope?.tanggal ?? null,
        pertemuanKe: scope?.pertemuanKe ?? null,
      },
    });
    await this.audit.log({
      actorId,
      action: "CREATE_SESSION_QR",
      objectType: "Schedule",
      objectId: sesiId,
      newValue: { expiresAt, tanggal: scope?.tanggal ?? null, pertemuanKe: scope?.pertemuanKe ?? null },
    });
    return { token: created.token, expiresAt: created.expiresAt, sesi: { id: sesi.id, mataKuliah: sesi.mataKuliah, kelas: sesi.kelas } };
  }

  async activeSessionTokens(actorId: string) {
    const now = new Date();
    return this.prisma.sessionQrToken.findMany({
      where: { expiresAt: { gt: now }, createdBy: actorId },
      include: { schedule: { select: { id: true, mataKuliah: true, kelas: true, jamMulai: true, jamSelesai: true, lab: { select: { kode: true, nama: true } } } } },
      orderBy: { createdAt: "desc" },
    });
  }

  private teamMember(
    users: Map<string, { id: string; nama: string; email: string }>,
    attendance: Map<string, any>,
    userId: string,
    peran: "INSTRUKTUR" | "ASISTEN_DOSEN",
  ) {
    const user = users.get(userId);
    if (!user) return null;
    const att = attendance.get(userId) || null;
    return {
      id: user.id,
      nama: user.nama,
      email: user.email,
      peran,
      status: att?.status ?? null,
      attendanceId: att?.id ?? null,
      scannedAt: att?.scannedAt ?? null,
      source: att?.qrTokenScanned ?? null,
    };
  }

  /**
   * Sesi milik instruktur pada tanggal tertentu, lengkap dengan status absensi
   * instruktur dan asisten dosen. Dipakai halaman Absensi tim pengajar.
   */
  async team(dateStr: string | undefined, actor: SessionActor) {
    const day = dateStr ? startOfJakartaDay(dateStr) : todayJakarta();
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const today = todayJakarta();
    const hari = dayOfWeekJakarta(day);
    const isToday = day.getTime() === today.getTime();

    const sessions = await this.prisma.schedule.findMany({
      where: {
        deletedAt: null,
        status: "AKTIF",
        hari,
        tanggalMulai: { lte: day },
        tanggalSelesai: { gte: day },
        course: { instrukturId: actor.sub, deletedAt: null },
      },
      include: {
        lab: { select: { id: true, kode: true, nama: true } },
        course: {
          select: { id: true, kode: true, nama: true, instrukturId: true, asistenIds: true },
        },
        attendances: { where: { tanggal: day, deletedAt: null } },
      },
      orderBy: [{ jamMulai: "asc" }, { kelas: "asc" }],
    });

    const teamIds = new Set<string>([actor.sub]);
    for (const s of sessions) {
      if (s.course?.instrukturId) teamIds.add(s.course.instrukturId);
      for (const id of s.course?.asistenIds ?? []) teamIds.add(id);
      for (const id of s.asistenIds ?? []) teamIds.add(id);
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...teamIds] }, deletedAt: null },
      select: { id: true, nama: true, email: true },
    });
    const byId = new Map<string, { id: string; nama: string; email: string }>(
      users.map((u) => [u.id, u] as const),
    );
    const nowMinutes = jakartaParts(new Date()).minutes;

    return {
      date: day.toISOString().slice(0, 10),
      hari,
      hariNama: DAY_NAMES[hari],
      isToday,
      canMark: day.getTime() <= today.getTime(),
      sessions: sessions.map((s) => {
        const attendance = new Map<string, (typeof s.attendances)[number]>(
          s.attendances.map((a) => [a.userId, a] as const),
        );
        const asistenIds = [...new Set([...(s.course?.asistenIds ?? []), ...s.asistenIds])];
        const members = [
          s.course?.instrukturId ? this.teamMember(byId, attendance, s.course.instrukturId, "INSTRUKTUR") : null,
          ...asistenIds.map((id) => this.teamMember(byId, attendance, id, "ASISTEN_DOSEN")),
        ].filter((m): m is NonNullable<typeof m> => Boolean(m));

        const start = parseTimeToMinutes(s.jamMulai);
        const end = parseTimeToMinutes(s.jamSelesai);
        return {
          id: s.id,
          mataKuliah: s.course?.nama ?? s.mataKuliah,
          kode: s.course?.kode ?? null,
          kelas: s.kelas,
          semester: s.semester,
          jamMulai: s.jamMulai,
          jamSelesai: s.jamSelesai,
          lab: s.lab,
          members,
          complete: members.length > 0 && members.every((m) => m.status),
          ongoing: isToday && nowMinutes >= start - 10 && nowMinutes <= end + TOLERANCE_MIN,
        };
      }),
    };
  }

  /** Instruktur mencatat kehadiran dirinya dan asisten dosen untuk satu pertemuan. */
  async markTeam(
    sesiId: string,
    records: { userId: string; status: string; reason?: string }[],
    actor: SessionActor,
    dateStr?: string,
  ) {
    if (!Array.isArray(records) || records.length === 0) throw new BadRequestException("Tidak ada anggota tim yang dipilih");
    const day = dateStr ? startOfJakartaDay(dateStr) : todayJakarta();
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: sesiId },
      include: { course: { select: { instrukturId: true, asistenIds: true } } },
    });
    if (!sesi || sesi.deletedAt || sesi.status !== "AKTIF") throw new NotFoundException("Sesi tidak ditemukan");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");
    if (actor.role !== "ADMIN_SYSTEM" && sesi.course.instrukturId !== actor.sub) {
      throw new ForbiddenException("Hanya instruktur pengampu yang dapat mengisi absensi tim ini");
    }

    const today = todayJakarta();
    if (day.getTime() > today.getTime()) throw new BadRequestException("Absensi belum dapat diisi sebelum hari pelaksanaan");
    if (day < startOfJakartaDay(sesi.tanggalMulai) || day > startOfJakartaDay(sesi.tanggalSelesai)) {
      throw new BadRequestException("Tanggal di luar periode sesi praktikum");
    }
    if (dayOfWeekJakarta(day) !== sesi.hari) throw new BadRequestException("Tanggal tidak sesuai hari jadwal sesi");

    const allowed = new Set<string>();
    if (sesi.course.instrukturId) allowed.add(sesi.course.instrukturId);
    for (const id of [...sesi.course.asistenIds, ...sesi.asistenIds]) allowed.add(id);

    const saved: any[] = [];
    for (const record of records) {
      if (!record?.userId || !allowed.has(record.userId)) {
        throw new BadRequestException("Anggota tim tidak terdaftar pada mata kuliah ini");
      }
      if (!ATTENDANCE_STATUSES.includes(record.status as TeamStatus)) {
        throw new BadRequestException("Status absensi tidak valid");
      }
      const reason = record.reason?.trim() || "Absensi tim pengajar oleh instruktur";
      const existing = await this.prisma.attendance.findFirst({
        where: { sesiId, userId: record.userId, tanggal: day, pertemuanKe: null, deletedAt: null },
      });
      if (existing) {
        const updated = await this.prisma.attendance.update({
          where: { id: existing.id },
          data: {
            status: record.status as any,
            correctedBy: actor.sub,
            correctionReason: reason,
            oldValue: existing.status,
          },
        });
        await this.audit.log({
          actorId: actor.sub,
          action: "TEAM_ATTENDANCE_CORRECTION",
          objectType: "Attendance",
          objectId: existing.id,
          oldValue: { status: existing.status },
          newValue: { status: record.status, sesiId, tanggal: day },
        });
        saved.push(updated);
      } else {
        const created = await this.prisma.attendance.create({
          data: {
            sesiId,
            userId: record.userId,
            labId: sesi.labId,
            periodeId: sesi.periodeId ?? null,
            tanggal: day,
            scannedAt: new Date(),
            status: record.status as any,
            qrTokenScanned: TEAM_MARK,
            correctedBy: actor.sub,
            correctionReason: reason,
          },
        });
        await this.audit.log({
          actorId: actor.sub,
          action: "TEAM_ATTENDANCE",
          objectType: "Attendance",
          objectId: created.id,
          newValue: { userId: record.userId, status: record.status, sesiId, tanggal: day },
        });
        saved.push(created);
      }
    }

    return { ok: true, date: day.toISOString().slice(0, 10), marked: saved.length, records: saved };
  }

  /**
   * Instruktur membuat sesi absensi: memilih mata kuliah + kelas, menandai siapa hadir,
   * lalu menghasilkan token QR yang akan dipindai KM kelas untuk validasi.
   */
  async createInstrukturSession(
    body: {
      mataKuliahId: string;
      kelas: string;
      tanggal?: string;
      pertemuanKe?: number;
      materi?: string;
      records: { userId: string; status: string; reason?: string }[];
    },
    actor: SessionActor,
  ) {
    if (!body?.mataKuliahId || !body?.kelas) throw new BadRequestException("Mata kuliah dan kelas wajib diisi");
    if (!Array.isArray(body.records) || body.records.length === 0) throw new BadRequestException("Tidak ada anggota tim yang dipilih");

    const day = body.tanggal ? startOfJakartaDay(body.tanggal) : todayJakarta();
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const today = todayJakarta();
    if (day.getTime() > today.getTime()) throw new BadRequestException("Sesi belum dapat dibuat sebelum hari pelaksanaan");

    const hari = dayOfWeekJakarta(day);

    // Cari jadwal yang cocok: mata kuliah + kelas + hari + periode aktif
    const sesi = await this.prisma.schedule.findFirst({
      where: {
        deletedAt: null,
        status: "AKTIF",
        mataKuliahId: body.mataKuliahId,
        kelas: body.kelas,
        hari,
        tanggalMulai: { lte: day },
        tanggalSelesai: { gte: day },
      },
      include: {
        lab: { select: { id: true, kode: true, nama: true } },
        course: {
          select: {
            id: true,
            kode: true,
            nama: true,
            instrukturId: true,
            asistenIds: true,
            prodiId: true,
          },
        },
      },
    });
    if (!sesi) throw new NotFoundException("Jadwal praktikum tidak ditemukan untuk mata kuliah dan kelas ini pada hari ini");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");
    // Turunkan program studi dari mata kuliah sesi agar rekap insentif (yang
    // memfilter per prodi) dapat menemukan baris pertemuan ini.
    const prodiIdFromCourse = sesi.course.prodiId ?? null;

    // Hanya instruktur pengampu mata kuliah (atau admin) yang boleh membuat sesi
    if (actor.role !== "ADMIN_SYSTEM" && sesi.course.instrukturId !== actor.sub) {
      throw new ForbiddenException("Hanya instruktur pengampu mata kuliah ini yang dapat membuat sesi absensi");
    }

    // Validasi anggota yang diizinkan: instruktur + asdos
    const allowed = new Set<string>();
    if (sesi.course.instrukturId) allowed.add(sesi.course.instrukturId);
    for (const id of [...sesi.course.asistenIds, ...sesi.asistenIds]) allowed.add(id);

    // Tandai kehadiran setiap anggota
    const saved: any[] = [];
    for (const record of body.records) {
      if (!record?.userId || !allowed.has(record.userId)) {
        throw new BadRequestException("Anggota tim tidak terdaftar pada mata kuliah ini");
      }
      if (!ATTENDANCE_STATUSES.includes(record.status as TeamStatus)) {
        throw new BadRequestException("Status absensi tidak valid");
      }
      const reason = record.reason?.trim() || "Absensi tim pengajar oleh instruktur";
      const existing = await this.prisma.attendance.findFirst({
        where: { sesiId: sesi.id, userId: record.userId, tanggal: day, pertemuanKe: body.pertemuanKe ?? null, deletedAt: null },
      });
      if (existing) {
        // Lengkapi program studi untuk baris yang dibuat sebelum kolom ini
        // diadopsi (pertemuan lama), agar ikut dihitung di rekap insentif.
        const data: any = {
          status: record.status as any,
          pertemuanKe: body.pertemuanKe ?? null,
          materi: body.materi ?? null,
          correctedBy: actor.sub,
          correctionReason: reason,
          oldValue: existing.status,
        };
        if (existing.prodiId !== prodiIdFromCourse) data.prodiId = prodiIdFromCourse;
        const updated = await this.prisma.attendance.update({
          where: { id: existing.id },
          data,
        });
        await this.audit.log({
          actorId: actor.sub,
          action: "INSTRUKTUR_SESSION_CORRECTION",
          objectType: "Attendance",
          objectId: existing.id,
          oldValue: { status: existing.status },
          newValue: { status: record.status, sesiId: sesi.id, tanggal: day, pertemuanKe: body.pertemuanKe },
        });
        saved.push(updated);
      } else {
        const created = await this.prisma.attendance.create({
          data: {
            sesiId: sesi.id,
            userId: record.userId,
            labId: sesi.labId,
            prodiId: prodiIdFromCourse,
            periodeId: sesi.periodeId ?? null,
            tanggal: day,
            pertemuanKe: body.pertemuanKe ?? null,
            materi: body.materi ?? null,
            scannedAt: new Date(),
            status: record.status as any,
            qrTokenScanned: "INSTRUKTUR_SESSION",
            correctedBy: actor.sub,
            correctionReason: reason,
          },
        });
        await this.audit.log({
          actorId: actor.sub,
          action: "INSTRUKTUR_SESSION_CREATE",
          objectType: "Attendance",
          objectId: created.id,
          newValue: { userId: record.userId, status: record.status, sesiId: sesi.id, tanggal: day, pertemuanKe: body.pertemuanKe },
        });
        saved.push(created);
      }
    }

    // Buat token QR untuk sesi ini (berlaku 15 menit), terikat pada tanggal + pertemuan
    const tokenResult = await this.createSessionToken(sesi.id, actor.sub, {
      tanggal: day,
      pertemuanKe: body.pertemuanKe ?? null,
    });

    return {
      ok: true,
      date: day.toISOString().slice(0, 10),
      pertemuanKe: body.pertemuanKe,
      materi: body.materi,
      sesi: {
        id: sesi.id,
        mataKuliah: sesi.course.nama,
        kode: sesi.course.kode,
        kelas: sesi.kelas,
        semester: sesi.semester,
        jamMulai: sesi.jamMulai,
        jamSelesai: sesi.jamSelesai,
        lab: sesi.lab,
      },
      qrToken: tokenResult.token,
      qrExpiresAt: tokenResult.expiresAt,
      marked: saved.length,
      records: saved.map((r) => ({ userId: r.userId, status: r.status })),
    };
  }

  /**
   * Validasi token QR yang dipindai KM kelas. Mengembalikan data sesi dan
   * daftar anggota yang telah ditandai oleh instruktur.
   */
  async validateScan(qrToken: string, actorId: string) {
    if (!qrToken || !qrToken.trim()) throw new BadRequestException("QR code tidak valid");
    const now = new Date();

    const token = await this.prisma.sessionQrToken.findUnique({
      where: { token: qrToken.trim() },
      include: {
        schedule: {
          include: {
            lab: { select: { id: true, kode: true, nama: true } },
            course: { select: { id: true, kode: true, nama: true, instrukturId: true, asistenIds: true } },
          },
        },
      },
    });
    if (!token || token.expiresAt <= now) throw new BadRequestException("QR code tidak valid atau sudah kedaluwarsa");
    const s = token.schedule;
    if (s.deletedAt || s.status !== "AKTIF") throw new BadRequestException("Sesi praktikum tidak aktif");

    const day = startOfJakartaDay(token.tanggal ?? token.createdAt);
    const atts = await this.prisma.attendance.findMany({
      where: {
        sesiId: s.id,
        tanggal: day,
        deletedAt: null,
        ...(token.pertemuanKe != null ? { pertemuanKe: token.pertemuanKe } : {}),
      },
      include: { user: { select: { id: true, nama: true, email: true, role: true, subRoles: true } } },
      orderBy: { user: { nama: "asc" } },
    });

    const members = sortPengajar(
      atts.map((a) => ({
        id: a.user.id,
        nama: a.user.nama,
        email: a.user.email,
        peran: peranPengajar(a.user) ?? "LAINNYA",
        status: a.status,
        pertemuanKe: a.pertemuanKe,
        materi: a.materi,
        validatedBy: a.validatedBy,
        validatedAt: a.validatedAt,
      })),
    );

    // Tandai sudah dipindai (audit only, tidak mengubah status kehadiran)
    try {
      await this.audit.log({
        actorId,
        action: "QR_VALIDATE_SCAN",
        objectType: "SessionQrToken",
        objectId: token.id,
        newValue: { sesiId: s.id, scannedBy: actorId, scannedAt: now },
      });
    } catch {
      // audit log tidak boleh mencegah validasi
    }

    return {
      valid: true,
      tokenId: token.id,
      expiresAt: token.expiresAt,
      sesi: {
        id: s.id,
        mataKuliah: s.course?.nama ?? s.mataKuliah,
        kode: s.course?.kode ?? null,
        kelas: s.kelas,
        semester: s.semester,
        jamMulai: s.jamMulai,
        jamSelesai: s.jamSelesai,
        lab: s.lab,
      },
      scannedAt: now,
      scannedBy: actorId,
      pertemuanKe: token.pertemuanKe ?? members[0]?.pertemuanKe ?? null,
      materi: members.find((m) => m.materi)?.materi ?? null,
      members,
      totalHadir: members.filter((m) => m.status === "HADIR").length,
      totalMembers: members.length,
    };
  }

  /**
   * KM kelas mengonfirmasi validasi kehadiran setelah memindai QR.
   * Menandai attendance records sebagai divalidasi oleh petugas scan.
   */
  async confirmValidation(qrToken: string, actorId: string) {
    if (!qrToken || !qrToken.trim()) throw new BadRequestException("QR code tidak valid");
    const now = new Date();

    const token = await this.prisma.sessionQrToken.findUnique({
      where: { token: qrToken.trim() },
      include: { schedule: true },
    });
    if (!token || token.expiresAt <= now) throw new BadRequestException("QR code tidak valid atau sudah kedaluwarsa");
    const s = token.schedule;
    if (s.deletedAt || s.status !== "AKTIF") throw new BadRequestException("Sesi praktikum tidak aktif");

    const day = startOfJakartaDay(token.tanggal ?? token.createdAt);

    const atts = await this.prisma.attendance.findMany({
      where: {
        sesiId: s.id,
        tanggal: day,
        deletedAt: null,
        ...(token.pertemuanKe != null ? { pertemuanKe: token.pertemuanKe } : {}),
      },
    });

    for (const a of atts) {
      await this.prisma.attendance.update({
        where: { id: a.id },
        data: { validatedBy: actorId, validatedAt: now, validationSource: "QR_KM" },
      });
      try {
        await this.audit.log({
          actorId,
          action: "QR_VALIDATE_CONFIRM",
          objectType: "Attendance",
          objectId: a.id,
          newValue: { validatedBy: actorId, validatedAt: now, validationSource: "QR_KM" },
        });
      } catch {
        // audit log tidak boleh mencegah validasi
      }
    }

    return { ok: true, sesiId: s.id, validated: atts.length, date: day.toISOString().slice(0, 10) };
  }

  /** Daftar mata kuliah yang diampu instruktur atau diikuti asisten dosen (untuk dropdown pembuatan sesi). */
  async instrukturCourses(actorId: string, periodeId?: string) {
    const targetPeriode = periodeId ?? (await this.currentPeriodeId());
    const courses = await this.prisma.mataKuliah.findMany({
      where: {
        deletedAt: null,
        status: "AKTIF",
        ...(targetPeriode ? { periodeId: targetPeriode } : {}),
        OR: [{ instrukturId: actorId }, { asistenIds: { has: actorId } }],
      },
      select: {
        id: true,
        kode: true,
        nama: true,
        asistenIds: true,
        instrukturId: true,
        dosen: { select: { nama: true } },
      },
      orderBy: { kode: "asc" },
    });
    // Ambil daftar kelas unik dari jadwal aktif hari ini dan mendatang
    const today = todayJakarta();
    const todayDow = dayOfWeekJakarta(today);
    const schedules = await this.prisma.schedule.findMany({
      where: {
        mataKuliahId: { in: courses.map((c) => c.id) },
        deletedAt: null,
        status: "AKTIF",
        tanggalSelesai: { gte: today },
        ...(targetPeriode ? { periodeId: targetPeriode } : {}),
      },
      select: {
        id: true,
        mataKuliahId: true,
        kelas: true,
        hari: true,
        jamMulai: true,
        jamSelesai: true,
        tanggalMulai: true,
        tanggalSelesai: true,
        lab: { select: { kode: true } },
      },
      orderBy: { jamMulai: "asc" },
    });
    const kelasByCourse = new Map<string, Set<string>>();
    const kelasDetailByCourse = new Map<
      string,
      Array<{ id: string; kelas: string; hari: number; jamMulai: string; jamSelesai: string; labKode: string | null }>
    >();
    const jadwalHariIniByCourse = new Map<string, Array<{ kelas: string; jamMulai: string; jamSelesai: string; labKode: string | null }>>();
    for (const s of schedules) {
      if (!kelasByCourse.has(s.mataKuliahId)) kelasByCourse.set(s.mataKuliahId, new Set());
      kelasByCourse.get(s.mataKuliahId)!.add(s.kelas);
      if (!kelasDetailByCourse.has(s.mataKuliahId)) kelasDetailByCourse.set(s.mataKuliahId, []);
      kelasDetailByCourse.get(s.mataKuliahId)!.push({
        id: s.id,
        kelas: s.kelas,
        hari: s.hari,
        jamMulai: s.jamMulai,
        jamSelesai: s.jamSelesai,
        labKode: s.lab?.kode ?? null,
      });
      if (s.hari === todayDow && s.tanggalMulai <= today && s.tanggalSelesai >= today) {
        if (!jadwalHariIniByCourse.has(s.mataKuliahId)) jadwalHariIniByCourse.set(s.mataKuliahId, []);
        jadwalHariIniByCourse.get(s.mataKuliahId)!.push({
          kelas: s.kelas,
          jamMulai: s.jamMulai,
          jamSelesai: s.jamSelesai,
          labKode: s.lab?.kode ?? null,
        });
      }
    }
    const results = await Promise.all(
      courses.map(async (c) => {
        const userDetails: Record<string, { nama: string; email: string; nim: string | null; subRoles: string[] }> = {};
        const allIds = new Set<string>([c.instrukturId, ...c.asistenIds]);
        for (const id of allIds) {
          if (!id) continue;
          const u = await this.prisma.user.findUnique({
            where: { id },
            select: { nama: true, email: true, nim: true, subRoles: true },
          });
          if (u) userDetails[id] = u;
        }
        return {
          id: c.id,
          kode: c.kode,
          nama: c.nama,
          instrukturId: c.instrukturId,
          asistenIds: c.asistenIds,
          dosen: c.dosen,
          kelas: [...(kelasByCourse.get(c.id) || [])].sort(),
          kelasDetail: (kelasDetailByCourse.get(c.id) || []).sort(
            (a, b) => a.hari - b.hari || a.jamMulai.localeCompare(b.jamMulai) || a.kelas.localeCompare(b.kelas),
          ),
          jadwalHariIni: jadwalHariIniByCourse.get(c.id) || [],
          asistenCount: c.asistenIds.length,
          team: [
            c.instrukturId ? { id: c.instrukturId, ...userDetails[c.instrukturId], peran: "INSTRUKTUR" } : null,
            ...c.asistenIds.map((id) => ({ id, ...userDetails[id], peran: "ASISTEN_DOSEN" })),
          ].filter(Boolean),
        };
      }),
    );
    return results;
  }

  /** Riwayat sesi absensi yang dibuat oleh instruktur atau asisten dosen (dikelompokkan per sesi + tanggal + pertemuan). */
  async instrukturSessions(actorId: string, limit = 20, periodeId?: string) {
    const take = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || 20));
    const where: any = {
      deletedAt: null,
      qrTokenScanned: "INSTRUKTUR_SESSION",
      OR: [
        { sesi: { course: { instrukturId: actorId } } },
        { sesi: { course: { asistenIds: { has: actorId } } } },
        { sesi: { asistenIds: { has: actorId } } },
      ],
    };
    if (periodeId) where.periodeId = periodeId;
    const rows = await this.prisma.attendance.findMany({
      where,
      include: {
        sesi: {
          select: {
            id: true,
            mataKuliah: true,
            mataKuliahId: true,
            kelas: true,
            jamMulai: true,
            jamSelesai: true,
            lab: { select: { kode: true } },
          },
        },
        user: { select: { id: true, nama: true, role: true, subRoles: true } },
      },
      orderBy: [{ tanggal: "desc" }, { pertemuanKe: "desc" }],
    });

    const groups = new Map<string, any>();
    for (const row of rows) {
      const tanggal = row.tanggal ? row.tanggal.toISOString().slice(0, 10) : null;
      const key = `${row.sesiId}|${tanggal ?? "-"}|${row.pertemuanKe ?? 0}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          sesiId: row.sesiId,
          mataKuliahId: row.sesi.mataKuliahId,
          mataKuliah: row.sesi.mataKuliah,
          kelas: row.sesi.kelas,
          labKode: row.sesi.lab?.kode ?? null,
          jamMulai: row.sesi.jamMulai,
          jamSelesai: row.sesi.jamSelesai,
          tanggal,
          pertemuanKe: row.pertemuanKe,
          materi: row.materi,
          total: 0,
          hadir: 0,
          validated: 0,
          members: [] as Array<{
            id: string;
            nama: string;
            peran: PeranPengajar;
            status: string;
            validated: boolean;
          }>,
        });
      }
      const group = groups.get(key);
      group.total += 1;
      if (row.status === "HADIR") group.hadir += 1;
      if (row.validatedAt) group.validated += 1;
      group.members.push({
        id: row.user.id,
        attendanceId: row.id,
        nama: row.user.nama,
        peran: peranPengajar(row.user),
        status: row.status,
        validated: !!row.validatedAt,
      });
      if (!group.materi && row.materi) group.materi = row.materi;
    }

    return [...groups.values()].slice(0, take).map((group) => ({
      ...group,
      members: sortPengajar(group.members),
      // Data hanya boleh dikoreksi selama belum ada satu pun catatan yang divalidasi KM.
      canEdit: group.validated === 0,
    }));
  }

  /**
   * Instruktur mengoreksi status kehadiran/materi pada satu sesi selama KM
   * belum memvalidasi. Setelah ada catatan tervalidasi, data bersifat baca-saja.
   */
  async updateInstrukturSession(
    sesiId: string,
    body: {
      tanggal?: string;
      pertemuanKe?: number | null;
      materi?: string | null;
      records: { id: string; status: string }[];
    },
    actor: SessionActor,
  ) {
    if (!Array.isArray(body?.records) || body.records.length === 0) {
      throw new BadRequestException("Tidak ada data absensi yang akan diperbarui");
    }
    if (!body.tanggal) throw new BadRequestException("Tanggal absensi wajib diisi");
    const day = startOfJakartaDay(body.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: sesiId },
      include: { course: { select: { id: true, instrukturId: true } } },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi absensi tidak ditemukan");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");

    if (actor.role !== "ADMIN_SYSTEM" && sesi.course.instrukturId !== actor.sub) {
      throw new ForbiddenException("Hanya instruktur pengampu mata kuliah ini yang dapat mengoreksi absensi");
    }

    const records = await this.prisma.attendance.findMany({
      where: {
        sesiId,
        tanggal: day,
        pertemuanKe: body.pertemuanKe ?? null,
        deletedAt: null,
      },
    });
    if (records.length === 0) throw new NotFoundException("Catatan absensi tidak ditemukan");
    if (records.some((r) => r.validatedAt || r.validatedBy)) {
      throw new BadRequestException("Absensi sudah divalidasi KM dan hanya dapat dilihat");
    }

    const allowedIds = new Set(records.map((r) => r.id));
    const statusById = new Map<string, string>();
    for (const record of body.records) {
      if (!record?.id || !allowedIds.has(record.id)) {
        throw new BadRequestException("Catatan absensi tidak sesuai dengan sesi ini");
      }
      if (!ATTENDANCE_STATUSES.includes(record.status as TeamStatus)) {
        throw new BadRequestException("Status absensi tidak valid");
      }
      statusById.set(record.id, record.status);
    }

    const materi = body.materi !== undefined ? body.materi?.trim() || null : undefined;
    for (const record of records) {
      const status = statusById.get(record.id) ?? record.status;
      const updated = await this.prisma.attendance.update({
        where: { id: record.id },
        data: {
          status: status as any,
          ...(materi !== undefined ? { materi } : {}),
          correctedBy: actor.sub,
          correctionReason: "Koreksi absensi instruktur sebelum validasi KM",
          oldValue: record.status,
        },
      });
      await this.audit.log({
        actorId: actor.sub,
        action: "INSTRUKTUR_SESSION_UPDATE",
        objectType: "Attendance",
        objectId: record.id,
        oldValue: { status: record.status, materi: record.materi },
        newValue: { status: updated.status, materi: updated.materi, sesiId, tanggal: day, pertemuanKe: body.pertemuanKe ?? null },
      });
    }

    return {
      ok: true,
      sesiId,
      date: day.toISOString().slice(0, 10),
      pertemuanKe: body.pertemuanKe ?? null,
      updated: records.length,
    };
  }

  /**
   * Tampilkan kembali QR validasi KM untuk sesi absensi yang sudah tersimpan.
   * Hanya berlaku selama belum ada catatan yang divalidasi KM.
   */
  async instrukturSessionQr(
    sesiId: string,
    body: { tanggal?: string; pertemuanKe?: number | null },
    actor: SessionActor,
  ) {
    if (!body?.tanggal) throw new BadRequestException("Tanggal absensi wajib diisi");
    const day = startOfJakartaDay(body.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: sesiId },
      include: {
        lab: { select: { kode: true } },
        course: { select: { kode: true, nama: true, instrukturId: true } },
      },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi absensi tidak ditemukan");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");
    if (actor.role !== "ADMIN_SYSTEM" && sesi.course.instrukturId !== actor.sub) {
      throw new ForbiddenException("Hanya instruktur pengampu mata kuliah ini yang dapat menampilkan QR sesi");
    }

    const records = await this.prisma.attendance.findMany({
      where: {
        sesiId,
        tanggal: day,
        pertemuanKe: body.pertemuanKe ?? null,
        deletedAt: null,
      },
      select: { id: true, materi: true, validatedAt: true, validatedBy: true },
    });
    if (records.length === 0) throw new NotFoundException("Catatan absensi tidak ditemukan");
    if (records.some((r) => r.validatedAt || r.validatedBy)) {
      throw new BadRequestException("Absensi sudah divalidasi KM dan hanya dapat dilihat");
    }

    const tokenResult = await this.createSessionToken(sesi.id, actor.sub, {
      tanggal: day,
      pertemuanKe: body.pertemuanKe ?? null,
    });

    return {
      ok: true,
      date: day.toISOString().slice(0, 10),
      pertemuanKe: body.pertemuanKe ?? null,
      materi: records.find((r) => r.materi)?.materi ?? null,
      sesi: {
        id: sesi.id,
        mataKuliah: sesi.course.nama,
        kode: sesi.course.kode,
        kelas: sesi.kelas,
        jamMulai: sesi.jamMulai,
        jamSelesai: sesi.jamSelesai,
        lab: sesi.lab,
      },
      qrToken: tokenResult.token,
      qrExpiresAt: tokenResult.expiresAt,
      marked: records.length,
    };
  }

  /**
   * Status ringan untuk memantau validasi KM pada sesi yang baru dibuat.
   * Dipakai halaman buat sesi untuk menutup modal QR otomatis setelah KM
   * mengonfirmasi validasi.
   */
  async instrukturSessionStatus(
    sesiId: string,
    query: { tanggal?: string; pertemuanKe?: string | number | null },
    actor: SessionActor,
  ) {
    if (!query?.tanggal) throw new BadRequestException("Tanggal absensi wajib diisi");
    const day = startOfJakartaDay(query.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const rawPertemuan = query.pertemuanKe;
    const pertemuanKe =
      rawPertemuan === undefined || rawPertemuan === null || rawPertemuan === ""
        ? null
        : Number(rawPertemuan);

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: sesiId },
      include: {
        course: { select: { instrukturId: true, asistenIds: true } },
      },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi absensi tidak ditemukan");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");

    const isOwner = sesi.course.instrukturId === actor.sub;
    const isAssistant = sesi.course.asistenIds.includes(actor.sub);
    if (actor.role !== "ADMIN_SYSTEM" && !isOwner && !isAssistant) {
      throw new ForbiddenException("Anda tidak terdaftar pada sesi absensi ini");
    }

    const records = await this.prisma.attendance.findMany({
      where: {
        sesiId,
        tanggal: day,
        pertemuanKe,
        deletedAt: null,
      },
      select: { status: true, validatedAt: true, validatedBy: true },
    });
    const total = records.length;
    const validated = records.filter((r) => r.validatedAt || r.validatedBy).length;
    const hadir = records.filter((r) => r.status === "HADIR").length;

    return {
      sesiId,
      tanggal: day.toISOString().slice(0, 10),
      pertemuanKe,
      total,
      validated,
      hadir,
      fullyValidated: total > 0 && validated >= total,
    };
  }

  /**
   * Hapus semua catatan absensi pada satu sesi instruktur (sesiId + tanggal +
   * pertemuanKe) yang belum divalidasi KM. Soft delete (deletedAt) agar audit
   * trail tetap tercatat. Hanya instruktur pengampu / admin yang boleh.
   */
  async instrukturSessionDelete(
    sesiId: string,
    query: { tanggal?: string; pertemuanKe?: string | number | null },
    actor: SessionActor,
  ) {
    if (!query?.tanggal) throw new BadRequestException("Tanggal absensi wajib diisi");
    const day = startOfJakartaDay(query.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const rawPertemuan = query.pertemuanKe;
    const pertemuanKe =
      rawPertemuan === undefined || rawPertemuan === null || rawPertemuan === ""
        ? null
        : Number(rawPertemuan);

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: sesiId },
      include: {
        course: { select: { instrukturId: true, asistenIds: true } },
      },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi absensi tidak ditemukan");
    if (!sesi.course) throw new BadRequestException("Sesi belum tertaut dengan mata kuliah");

    const isOwner = sesi.course.instrukturId === actor.sub;
    const isAssistant = sesi.course.asistenIds.includes(actor.sub);
    if (actor.role !== "ADMIN_SYSTEM" && !isOwner && !isAssistant) {
      throw new ForbiddenException("Anda tidak terdaftar pada sesi absensi ini");
    }

    const records = await this.prisma.attendance.findMany({
      where: {
        sesiId,
        tanggal: day,
        pertemuanKe,
        deletedAt: null,
      },
      select: { id: true, validatedAt: true, status: true, userId: true },
    });
    if (records.length === 0) throw new NotFoundException("Tidak ada catatan absensi pada sesi ini");

    // Sesi yang sudah divalidasi KM (minimal satu catatan) tidak boleh dihapus.
    if (records.some((r) => r.validatedAt)) {
      throw new BadRequestException(
        "Tidak dapat menghapus sesi yang sudah divalidasi KM. Catatan sudah terkunci.",
      );
    }

    const now = new Date();
    await this.prisma.attendance.updateMany({
      where: { id: { in: records.map((r) => r.id) } },
      data: { deletedAt: now },
    });

    await this.audit.log({
      actorId: actor.sub,
      action: "INSTRUKTUR_SESSION_DELETE",
      objectType: "Attendance",
      objectId: sesiId,
      oldValue: {
        count: records.length,
        tanggal: day.toISOString().slice(0, 10),
        pertemuanKe,
      },
      newValue: { deletedAt: now.toISOString() },
    });

    return {
      deleted: records.length,
      sesiId,
      tanggal: day.toISOString().slice(0, 10),
      pertemuanKe,
    };
  }

  /** Admin: KPI absensi keseluruhan. */
  async adminStats(periodeId?: string) {
    const perFilter = periodeId ? { periodeId } : {};
    const [totalSessions, totalAttendance, hadirCount] = await Promise.all([
      this.prisma.attendance.groupBy({
        by: ["sesiId"],
        where: { deletedAt: null, ...perFilter },
        _count: { sesiId: true },
      }),
      this.prisma.attendance.count({ where: { deletedAt: null, ...perFilter } }),
      this.prisma.attendance.count({ where: { deletedAt: null, status: "HADIR", ...perFilter } }),
    ]);

    // Count distinct sesi with attendance
    const distinctSesi = new Set(totalSessions.map((s) => s.sesiId));

    // Get all attendance records to compute per-course stats
    const allAtts = await this.prisma.attendance.findMany({
      where: { deletedAt: null, ...perFilter },
      include: {
        sesi: { select: { mataKuliah: true, kelas: true, mataKuliahId: true } },
        user: { select: { nama: true, email: true, role: true, subRoles: true } },
      },
    });

    // Group by mataKuliahId
    const byCourse: Record<string, { kode: string; nama: string; total: number; hadir: number; pertemuan: Set<number> }> = {};
    for (const a of allAtts) {
      const mkId = a.sesi.mataKuliahId;
      if (!mkId) continue;
      if (!byCourse[mkId]) {
        byCourse[mkId] = {
          kode: a.sesi.mataKuliah,
          nama: a.sesi.mataKuliah,
          total: 0,
          hadir: 0,
          pertemuan: new Set(),
        };
      }
      byCourse[mkId].total += 1;
      if (a.status === "HADIR") byCourse[mkId].hadir += 1;
      if (a.pertemuanKe != null) byCourse[mkId].pertemuan.add(a.pertemuanKe);
    }

    return {
      totalSessions: distinctSesi.size,
      totalAttendance: totalAttendance,
      hadirCount,
      notHadirCount: totalAttendance - hadirCount,
      hadirRate: totalAttendance > 0 ? Math.round((hadirCount / totalAttendance) * 100) : 0,
      courses: Object.values(byCourse).map((c) => ({
        kode: c.kode,
        nama: c.nama,
        total: c.total,
        hadir: c.hadir,
        notHadir: c.total - c.hadir,
        pertemuanCount: c.pertemuan.size,
        hadirRate: c.total > 0 ? Math.round((c.hadir / c.total) * 100) : 0,
      })),
    };
  }

  /** Admin: daftar mata kuliah dengan ringkasan absensi. */
  async adminCourses(periodeId?: string) {
    const perFilter = periodeId ? { periodeId } : {};
    const atts = await this.prisma.attendance.findMany({
      where: { deletedAt: null, ...perFilter },
      include: {
        sesi: { select: { mataKuliahId: true, mataKuliah: true, kelas: true } },
        user: { select: { nama: true, role: true, subRoles: true } },
      },
      orderBy: { scannedAt: "desc" },
    });

    const byCourse: Record<string, {
      id: string; kode: string; nama: string; total: number; hadir: number;
      instruktur: Set<string>; asdos: Set<string>; pertemuan: Set<number>;
    }> = {};

    for (const a of atts) {
      const mkId = a.sesi.mataKuliahId;
      if (!mkId) continue;
      if (!byCourse[mkId]) {
        byCourse[mkId] = {
          id: mkId,
          kode: a.sesi.mataKuliah,
          nama: a.sesi.mataKuliah,
          total: 0, hadir: 0,
          instruktur: new Set(), asdos: new Set(), pertemuan: new Set(),
        };
      }
      byCourse[mkId].total += 1;
      if (a.status === "HADIR") byCourse[mkId].hadir += 1;
      const peran = peranPengajar(a.user);
      if (peran === "INSTRUKTUR") byCourse[mkId].instruktur.add(a.userId);
      if (peran === "ASISTEN_DOSEN") byCourse[mkId].asdos.add(a.userId);
      if (a.pertemuanKe != null) byCourse[mkId].pertemuan.add(a.pertemuanKe);
    }

    return Object.values(byCourse).map((c) => ({
      id: c.id,
      kode: c.kode,
      nama: c.nama,
      total: c.total,
      hadir: c.hadir,
      notHadir: c.total - c.hadir,
      hadirRate: c.total > 0 ? Math.round((c.hadir / c.total) * 100) : 0,
      instrukturCount: c.instruktur.size,
      asdosCount: c.asdos.size,
      pertemuanCount: c.pertemuan.size,
    }));
  }

  /** Admin: detail absensi per mata kuliah per pertemuan (instruktur + asdos). */
  async adminCourseDetail(courseId: string, periodeId?: string) {
    const perFilter = periodeId ? { periodeId } : {};
    const atts = await this.prisma.attendance.findMany({
      where: { deletedAt: null, sesi: { mataKuliahId: courseId }, ...perFilter },
      include: {
        sesi: {
          select: {
            id: true, mataKuliah: true, kelas: true, hari: true,
            jamMulai: true, jamSelesai: true, tanggalMulai: true, tanggalSelesai: true,
            lab: { select: { kode: true } },
          },
        },
        user: { select: { id: true, nama: true, email: true, role: true, subRoles: true } },
      },
      orderBy: [{ scannedAt: "asc" }],
    });

    // Ringkasan per pertemuan (dipakai tabel utama halaman admin).
    // Satu mata kuliah bisa terdiri dari beberapa kelas dan pengajar yang sama
    // mengajar di lebih dari satu kelas, sehingga anggota digabung per pengguna
    // agar tidak tampil berulang pada pertemuan yang sama.
    const byPertemuan: Record<number, {
      pertemuanKe: number;
      instruktur: Map<string, { id: string; nama: string; status: string; classes: Set<string> }>;
      asdos: Map<string, { id: string; nama: string; status: string; classes: Set<string> }>;
    }> = {};

    // Riwayat per sesi + tanggal (dipakai panel koreksi cadangan admin).
    const riwayatMap = new Map<string, any>();

    let courseNama = "";
    let courseKode = "";

    for (const a of atts) {
      if (!courseNama) {
        courseNama = a.sesi.mataKuliah;
        courseKode = a.sesi.mataKuliah;
      }
      const pk = a.pertemuanKe ?? 0;
      if (!byPertemuan[pk]) {
        byPertemuan[pk] = { pertemuanKe: pk, instruktur: new Map(), asdos: new Map() };
      }
      const peran = peranPengajar(a.user);
      const bucket =
        peran === "INSTRUKTUR"
          ? byPertemuan[pk].instruktur
          : peran === "ASISTEN_DOSEN"
            ? byPertemuan[pk].asdos
            : null;
      if (bucket) {
        const kelas = a.sesi.kelas ?? "";
        const existing = bucket.get(a.userId);
        if (!existing) {
          bucket.set(a.userId, {
            id: a.userId,
            nama: a.user.nama,
            status: a.status,
            classes: new Set(kelas ? [kelas] : []),
          });
        } else {
          // Hadir di salah satu kelas sudah dianggap hadir pada pertemuan ini.
          if (a.status === "HADIR") existing.status = "HADIR";
          if (kelas) existing.classes.add(kelas);
        }
      }

      const tanggal = a.tanggal ? a.tanggal.toISOString().slice(0, 10) : null;
      const key = `${a.sesi.id}|${tanggal ?? "-"}|${pk}`;
      if (!riwayatMap.has(key)) {
        riwayatMap.set(key, {
          key,
          sesiId: a.sesi.id,
          tanggal,
          pertemuanKe: a.pertemuanKe,
          kelas: a.sesi.kelas,
          labKode: a.sesi.lab?.kode ?? null,
          jamMulai: a.sesi.jamMulai,
          jamSelesai: a.sesi.jamSelesai,
          materi: a.materi,
          members: new Map<string, any>(),
        });
      }
      const group = riwayatMap.get(key);
      if (!group.materi && a.materi) group.materi = a.materi;
      const existing = group.members.get(a.userId);
      if (!existing) {
        group.members.set(a.userId, {
          attendanceId: a.id,
          id: a.userId,
          nama: a.user.nama,
          peran: peranPengajar(a.user),
          status: a.status,
          validated: !!a.validatedAt,
          validatedAt: a.validatedAt,
          validatedBy: a.validatedBy,
          validationSource: a.validationSource,
          kaprodiValidated: !!a.kaprodiValidatedAt,
          kaprodiValidatedAt: a.kaprodiValidatedAt,
        });
      } else {
        if (a.status === "HADIR") existing.status = "HADIR";
        if (a.validatedAt) {
          existing.validated = true;
          existing.validatedAt = a.validatedAt;
          existing.validatedBy = a.validatedBy;
          existing.validationSource = a.validationSource;
        }
        if (a.kaprodiValidatedAt) {
          existing.kaprodiValidated = true;
          existing.kaprodiValidatedAt = a.kaprodiValidatedAt;
        }
      }
    }

    // Instruktur selalu tampil di atas asisten di setiap pertemuan.
    const byNama = (a: { nama?: string }, b: { nama?: string }) =>
      String(a.nama ?? "").localeCompare(String(b.nama ?? ""), "id");
    const pertemuan = Object.values(byPertemuan)
      .map((p) => {
        const instruktur = [...p.instruktur.values()]
          .sort(byNama)
          .map((m) => ({ ...m, classes: [...m.classes].sort() }));
        const asdos = [...p.asdos.values()]
          .sort(byNama)
          .map((m) => ({ ...m, classes: [...m.classes].sort() }));
        const members = [...instruktur, ...asdos];
        const allClasses = new Set<string>();
        for (const m of members) {
          for (const c of m.classes) allClasses.add(c);
        }
        return {
          pertemuanKe: p.pertemuanKe,
          classes: [...allClasses].sort(),
          total: members.length,
          hadir: members.filter((m) => m.status === "HADIR").length,
          instruktur,
          asdos,
        };
      })
      .sort((a, b) => a.pertemuanKe - b.pertemuanKe);

    const riwayat = [...riwayatMap.values()]
      .map((group) => ({
        ...group,
        members: sortPengajar([...group.members.values()]),
      }))
      .sort((a, b) => {
        const da = a.tanggal ?? "";
        const db = b.tanggal ?? "";
        return db.localeCompare(da) || (b.pertemuanKe ?? 0) - (a.pertemuanKe ?? 0);
      });

    return {
      courseId,
      kode: courseKode,
      nama: courseNama,
      pertemuan,
      riwayat,
    };
  }

  /**
   * Cadangan validasi: Admin System boleh mengoreksi status dan menandai
   * validasi KM/kaprodi ketika pengguna berwenang tidak sempat melakukannya.
   * Setiap perubahan menyimpan alasan dan jejak audit.
   */
  async adminAdjustSession(
    body: {
      sesiId?: string;
      tanggal?: string;
      pertemuanKe?: number | null;
      reason?: string;
      records?: { id: string; status: string }[];
      validateKm?: boolean;
      validateKaprodi?: boolean;
    },
    actor: { sub: string; role?: string },
  ) {
    if (!["ADMIN_SYSTEM", "LEADER"].includes(actor.role ?? "")) {
      throw new ForbiddenException("Hanya admin sistem yang dapat mengoreksi absensi secara cadangan");
    }
    if (!body?.sesiId) throw new BadRequestException("Sesi absensi tidak valid");
    if (!body?.tanggal) throw new BadRequestException("Tanggal absensi wajib diisi");
    const day = startOfJakartaDay(body.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const reason = body.reason?.trim();
    if (!reason) throw new BadRequestException("Alasan koreksi wajib diisi");

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: body.sesiId },
      select: { id: true, deletedAt: true },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi absensi tidak ditemukan");

    const pertemuanKe = body.pertemuanKe ?? null;
    const rows = await this.prisma.attendance.findMany({
      where: { sesiId: body.sesiId, tanggal: day, pertemuanKe, deletedAt: null },
    });
    if (rows.length === 0) throw new NotFoundException("Catatan absensi tidak ditemukan");

    const allowedIds = new Set(rows.map((r) => r.id));
    const statusById = new Map<string, string>();
    for (const record of body.records ?? []) {
      if (!record?.id || !allowedIds.has(record.id)) {
        throw new BadRequestException("Catatan absensi tidak sesuai dengan sesi ini");
      }
      if (!ATTENDANCE_STATUSES.includes(record.status as TeamStatus)) {
        throw new BadRequestException("Status absensi tidak valid");
      }
      statusById.set(record.id, record.status);
    }

    const statusOf = (row: (typeof rows)[number]) =>
      statusById.get(row.id) ?? row.status;
    const hadirRows = rows.filter((row) => statusOf(row) === "HADIR");

    const needsKm = body.validateKaprodi === true;
    const kmAvailable = hadirRows.every((row) => !!row.validatedAt) || body.validateKm === true;
    if (needsKm && hadirRows.length === 0) {
      throw new BadRequestException("Tidak ada pengajar hadir yang dapat divalidasi kaprodi");
    }
    if (needsKm && !kmAvailable) {
      throw new BadRequestException("Validasi KM harus dilakukan sebelum validasi kaprodi");
    }

    const now = new Date();
    let changed = 0;

    for (const row of rows) {
      const status = statusOf(row);
      const data: any = {};
      if (status !== row.status) {
        data.status = status;
        data.correctedBy = actor.sub;
        data.correctionReason = reason;
        data.oldValue = row.status;
      }

      if (body.validateKm !== undefined) {
        if (body.validateKm && status === "HADIR") {
          if (!row.validatedAt) {
            data.validatedBy = actor.sub;
            data.validatedAt = now;
            data.validationSource = "ADMIN_BACKUP";
          }
        }
        if (!body.validateKm) {
          data.validatedBy = null;
          data.validatedAt = null;
          data.validationSource = null;
          data.kaprodiValidatedBy = null;
          data.kaprodiValidatedAt = null;
        }
      }

      if (body.validateKaprodi !== undefined) {
        if (body.validateKaprodi && status === "HADIR") {
          data.kaprodiValidatedBy = actor.sub;
          data.kaprodiValidatedAt = now;
        }
        if (!body.validateKaprodi) {
          data.kaprodiValidatedBy = null;
          data.kaprodiValidatedAt = null;
        }
      }

      if (Object.keys(data).length === 0) continue;
      changed += 1;
      await this.prisma.attendance.update({ where: { id: row.id }, data });
      await this.audit.log({
        actorId: actor.sub,
        action: "ADMIN_ATTENDANCE_ADJUST",
        objectType: "Attendance",
        objectId: row.id,
        oldValue: {
          status: row.status,
          validatedAt: row.validatedAt,
          kaprodiValidatedAt: row.kaprodiValidatedAt,
        },
        newValue: {
          ...data,
          reason,
          sesiId: body.sesiId,
          tanggal: day,
          pertemuanKe,
        },
      });
    }

    return {
      ok: true,
      sesiId: body.sesiId,
      tanggal: day.toISOString().slice(0, 10),
      pertemuanKe,
      updated: changed,
    };
  }

  /**
   * Kaprodi menyetujui satu baris detail pertemuan untuk dihitung sebagai
   * insentif. Validasi KM tetap menjadi prasyarat dan kaprodi dapat membatalkan
   * persetujuan yang sudah diberikan.
   */
  async kaprodiValidate(
    attendanceId: string,
    validated: boolean,
    actor: { sub: string; role?: string; prodiId?: string | null },
  ) {
    if (!attendanceId || !attendanceId.trim()) throw new BadRequestException("Catatan absensi tidak valid");
    if (actor?.role !== "KAPRODI") throw new ForbiddenException("Hanya kaprodi yang dapat memvalidasi rekap");
    if (!actor.prodiId) throw new ForbiddenException("Akun kaprodi belum terhubung dengan prodi");

    const attendance = await this.prisma.attendance.findUnique({
      where: { id: attendanceId },
      select: {
        id: true,
        deletedAt: true,
        status: true,
        qrTokenScanned: true,
        validatedAt: true,
        prodiId: true,
        kaprodiValidatedBy: true,
        kaprodiValidatedAt: true,
        sesi: { select: { course: { select: { prodiId: true } } } },
      },
    });
    if (!attendance || attendance.deletedAt) throw new NotFoundException("Catatan absensi tidak ditemukan");

    // Tolak data prodi lain tanpa membocorkan keberadaannya.
    const prodiId = attendance.prodiId || attendance.sesi.course?.prodiId || null;
    if (prodiId !== actor.prodiId) throw new NotFoundException("Catatan absensi tidak ditemukan");
    if (attendance.qrTokenScanned !== "INSTRUKTUR_SESSION") {
      throw new BadRequestException("Hanya catatan sesi instruktur yang dapat divalidasi kaprodi");
    }
    if (validated) {
      if (attendance.status !== "HADIR") {
        throw new BadRequestException("Hanya pertemuan dengan status hadir yang dapat divalidasi");
      }
      if (!attendance.validatedAt) {
        throw new BadRequestException("Pertemuan belum divalidasi KM");
      }
    }

    const now = new Date();
    const oldValue = {
      kaprodiValidatedBy: attendance.kaprodiValidatedBy,
      kaprodiValidatedAt: attendance.kaprodiValidatedAt,
    };
    const newValue = {
      kaprodiValidatedBy: validated ? actor.sub : null,
      kaprodiValidatedAt: validated ? now : null,
    };
    await this.prisma.attendance.update({ where: { id: attendanceId }, data: newValue });
    await this.audit.log({
      actorId: actor.sub,
      action: validated ? "KAPRODI_VALIDATE" : "KAPRODI_UNVALIDATE",
      objectType: "Attendance",
      objectId: attendanceId,
      oldValue,
      newValue,
    });
    return { ok: true, attendanceId, kaprodiValidated: validated, kaprodiValidatedAt: newValue.kaprodiValidatedAt };
  }

  /**
   * Kaprodi menyetujui atau membatalkan satu pertemuan utuh. Satu pertemuan
   * berisi beberapa baris (instruktur + asisten) sehingga satu aksi harus
   * mencakup semua pengajar yang hadir dan sudah divalidasi KM.
   */
  async kaprodiValidateSession(
    body: { sesiId?: string; tanggal?: string; pertemuanKe?: number | null; validated?: boolean },
    actor: { sub: string; role?: string; prodiId?: string | null },
  ) {
    if (!body?.sesiId || !body.sesiId.trim()) throw new BadRequestException("Sesi pertemuan tidak valid");
    if (!body?.tanggal) throw new BadRequestException("Tanggal pertemuan wajib diisi");
    const day = startOfJakartaDay(body.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal pertemuan tidak valid");
    if (actor?.role !== "KAPRODI") throw new ForbiddenException("Hanya kaprodi yang dapat memvalidasi rekap");
    if (!actor.prodiId) throw new ForbiddenException("Akun kaprodi belum terhubung dengan prodi");

    const sesi = await this.prisma.schedule.findUnique({
      where: { id: body.sesiId },
      select: { id: true, deletedAt: true, course: { select: { prodiId: true } } },
    });
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Pertemuan tidak ditemukan");

    // Tolak data prodi lain tanpa membocorkan keberadaannya.
    const prodiId = sesi.course?.prodiId ?? null;
    if (prodiId !== actor.prodiId) throw new NotFoundException("Pertemuan tidak ditemukan");

    const pertemuanKe = body.pertemuanKe ?? null;
    const rows = await this.prisma.attendance.findMany({
      where: {
        sesiId: body.sesiId,
        tanggal: day,
        pertemuanKe,
        deletedAt: null,
        qrTokenScanned: "INSTRUKTUR_SESSION",
      },
      select: { id: true, status: true, validatedAt: true, kaprodiValidatedAt: true },
    });
    if (rows.length === 0) throw new NotFoundException("Catatan pertemuan tidak ditemukan");

    const validated = body.validated !== false;
    const eligible = rows.filter((r) => r.status === "HADIR" && !!r.validatedAt);
    if (validated && eligible.length === 0) {
      throw new BadRequestException("Belum ada pengajar hadir yang divalidasi KM pada pertemuan ini");
    }

    const target = validated
      ? eligible.filter((r) => !r.kaprodiValidatedAt)
      : rows.filter((r) => !!r.kaprodiValidatedAt);

    if (target.length > 0) {
      const now = new Date();
      await this.prisma.$transaction(
        target.map((r) =>
          this.prisma.attendance.update({
            where: { id: r.id },
            data: {
              kaprodiValidatedBy: validated ? actor.sub : null,
              kaprodiValidatedAt: validated ? now : null,
            },
          }),
        ),
      );
      for (const row of target) {
        await this.audit.log({
          actorId: actor.sub,
          action: validated ? "KAPRODI_VALIDATE" : "KAPRODI_UNVALIDATE",
          objectType: "Attendance",
          objectId: row.id,
          oldValue: {
            kaprodiValidatedAt: row.kaprodiValidatedAt,
          },
          newValue: {
            sesiId: body.sesiId,
            tanggal: day.toISOString().slice(0, 10),
            pertemuanKe,
            kaprodiValidatedAt: validated ? now : null,
          },
        });
      }
    }

    return {
      ok: true,
      sesiId: body.sesiId,
      date: day.toISOString().slice(0, 10),
      pertemuanKe,
      validated,
      updated: target.length,
      eligible: eligible.length,
    };
  }

  /**
   * Kaprodi: rekap kehadiran tim pengajar yang dicatat instruktur, dikelompokkan
   * per mata kuliah milik prodi. Hanya catatan sesi instruktur yang dihitung.
   */
  async kaprodiRecap(
    q: { periodeId?: string; prodiId?: string },
    actor: { sub: string; role?: string; prodiId?: string | null },
  ) {
    // Kaprodi selalu terikat prodi dari JWT.
    const prodiId = actor?.prodiId;
    if (!prodiId) {
      throw new ForbiddenException("Akun kaprodi belum terhubung dengan prodi");
    }
    const prodi = await this.prisma.prodi.findUnique({
      where: { id: prodiId },
      select: { id: true, nama: true },
    });
    if (!prodi) throw new NotFoundException("Prodi tidak ditemukan");

    const courseWhere: any = { deletedAt: null, prodiId };
    if (q?.periodeId) courseWhere.periodeId = q.periodeId;
    const courses = await this.prisma.mataKuliah.findMany({
      where: courseWhere,
      select: {
        id: true,
        kode: true,
        nama: true,
        instrukturId: true,
        asistenIds: true,
        schedules: {
          where: {
            deletedAt: null,
            status: "AKTIF",
            ...(q?.periodeId ? { periodeId: q.periodeId } : {}),
          },
          select: { kelas: true },
          orderBy: { kelas: "asc" },
        },
      },
      orderBy: { kode: "asc" },
    });

    const where: any = {
      deletedAt: null,
      qrTokenScanned: "INSTRUKTUR_SESSION",
      sesi: { mataKuliahId: { in: courses.map((c) => c.id) } },
    };
    if (q?.periodeId) where.periodeId = q.periodeId;
    const rows = await this.prisma.attendance.findMany({
      where,
      include: {
        sesi: {
          select: {
            id: true,
            mataKuliahId: true,
            kelas: true,
            jamMulai: true,
            jamSelesai: true,
            lab: { select: { kode: true } },
          },
        },
        user: { select: { id: true, nama: true, email: true, role: true, subRoles: true } },
      },
      orderBy: [{ tanggal: "desc" }, { pertemuanKe: "desc" }, { scannedAt: "desc" }],
    });

    const userIds = new Set<string>();
    for (const c of courses) {
      if (c.instrukturId) userIds.add(c.instrukturId);
      c.asistenIds.forEach((id) => userIds.add(id));
    }
    rows.forEach((a) => { if (a.correctedBy) userIds.add(a.correctedBy); });
    const users = userIds.size
      ? await this.prisma.user.findMany({
          where: { id: { in: [...userIds] } },
          select: { id: true, nama: true, email: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));
    const namaOf = (id?: string | null) => (id ? userById.get(id)?.nama || "—" : "—");

    type RecapSession = {
      key: string;
      sesiId: string;
      tanggal: string | null;
      pertemuanKe: number | null;
      kelas: string;
      labKode: string | null;
      jamMulai: string;
      jamSelesai: string;
      materi: string | null;
      dicatatOleh: string;
      total: number;
      hadir: number;
      tidakHadir: number;
      validated: number;
      kaprodiValidated: number;
      siapInsentif: number;
      members: Array<{
        id: string;
        attendanceId: string;
        nama: string;
        peran: string;
        status: string;
        validated: boolean;
        kaprodiValidated: boolean;
      }>;
    };
    type RecapClass = {
      key: string;
      kelas: string;
      total: number;
      hadir: number;
      tidakHadir: number;
      validated: number;
      kaprodiValidated: number;
      siapInsentif: number;
      lastTanggal: string | null;
      sessions: Map<string, RecapSession>;
    };
    type RecapCourse = {
      id: string;
      kode: string;
      nama: string;
      instruktur: { id: string; nama: string } | null;
      asisten: Array<{ id: string; nama: string }>;
      total: number;
      hadir: number;
      tidakHadir: number;
      validated: number;
      kaprodiValidated: number;
      siapInsentif: number;
      lastTanggal: string | null;
      classes: Map<string, RecapClass>;
    };

    const emptyClass = (courseId: string, kelas: string): RecapClass => ({
      key: `${courseId}|${kelas}`,
      kelas,
      total: 0,
      hadir: 0,
      tidakHadir: 0,
      validated: 0,
      kaprodiValidated: 0,
      siapInsentif: 0,
      lastTanggal: null,
      sessions: new Map(),
    });

    const byCourse = new Map<string, RecapCourse>();
    for (const c of courses) {
      const classes = new Map<string, RecapClass>();
      for (const s of c.schedules) {
        const kelas = s.kelas || "—";
        classes.set(`${c.id}|${kelas}`, emptyClass(c.id, kelas));
      }
      // Mata kuliah tanpa jadwal tetap tampil agar rekap prodi lengkap.
      if (classes.size === 0) classes.set(`${c.id}|—`, emptyClass(c.id, "—"));
      byCourse.set(c.id, {
        id: c.id,
        kode: c.kode,
        nama: c.nama,
        instruktur: c.instrukturId ? { id: c.instrukturId, nama: namaOf(c.instrukturId) } : null,
        asisten: c.asistenIds.map((id) => ({ id, nama: namaOf(id) })),
        total: 0,
        hadir: 0,
        tidakHadir: 0,
        validated: 0,
        kaprodiValidated: 0,
        siapInsentif: 0,
        lastTanggal: null,
        classes,
      });
    }

    for (const a of rows) {
      const courseId = a.sesi.mataKuliahId;
      const course = courseId ? byCourse.get(courseId) : undefined;
      if (!course) continue;

      const kelas = a.sesi.kelas || "—";
      const classKey = `${course.id}|${kelas}`;
      let classBucket = course.classes.get(classKey);
      if (!classBucket) {
        classBucket = emptyClass(course.id, kelas);
        course.classes.set(classKey, classBucket);
      }

      const tanggal = a.tanggal ? a.tanggal.toISOString().slice(0, 10) : null;
      const key = `${a.sesiId}|${kelas}|${tanggal ?? "-"}|${a.pertemuanKe ?? 0}`;
      let session = classBucket.sessions.get(key);
      if (!session) {
        session = {
          key,
          sesiId: a.sesiId,
          tanggal,
          pertemuanKe: a.pertemuanKe,
          kelas,
          labKode: a.sesi.lab?.kode ?? null,
          jamMulai: a.sesi.jamMulai,
          jamSelesai: a.sesi.jamSelesai,
          materi: a.materi,
          dicatatOleh: namaOf(a.correctedBy),
          total: 0,
          hadir: 0,
          tidakHadir: 0,
          validated: 0,
          kaprodiValidated: 0,
          siapInsentif: 0,
          members: [],
        };
        classBucket.sessions.set(key, session);
      }

      const peran = peranPengajar(a.user);
      const kaprodiValidated = !!a.kaprodiValidatedAt;
      const siapInsentif = a.status === "HADIR" && !!a.validatedAt && kaprodiValidated;
      session.members.push({
        id: a.userId,
        attendanceId: a.id,
        nama: a.user.nama,
        peran: peran === "INSTRUKTUR" ? "Instruktur" : "Asisten dosen",
        status: a.status,
        validated: !!a.validatedAt,
        kaprodiValidated,
      });
      for (const bucket of [course, classBucket, session]) {
        bucket.total += 1;
        if (a.status === "HADIR") bucket.hadir += 1;
        if (a.status === "TIDAK_HADIR") bucket.tidakHadir += 1;
        if (a.validatedAt) bucket.validated += 1;
        if (kaprodiValidated) bucket.kaprodiValidated += 1;
        if (siapInsentif) bucket.siapInsentif += 1;
      }
      for (const bucket of [course, classBucket]) {
        if (tanggal && (!bucket.lastTanggal || tanggal > bucket.lastTanggal)) bucket.lastTanggal = tanggal;
      }
    }

    // Instruktur selalu tampil di atas asisten di setiap detail pertemuan.
    for (const c of byCourse.values()) {
      for (const k of c.classes.values()) {
        for (const s of k.sessions.values()) {
          s.members = sortPengajar(s.members);
        }
      }
    }

    const sortSessions = (sessions: Map<string, RecapSession>) =>
      [...sessions.values()].sort((a, b) => {
        const byDate = (b.tanggal || "").localeCompare(a.tanggal || "");
        return byDate || (b.pertemuanKe ?? 0) - (a.pertemuanKe ?? 0) || a.kelas.localeCompare(b.kelas, "id");
      });

    const courseList = [...byCourse.values()].map((c) => {
      const classes = [...c.classes.values()]
        .map((k) => {
          const sessions = sortSessions(k.sessions);
          return {
            key: k.key,
            kelas: k.kelas,
            total: k.total,
            hadir: k.hadir,
            tidakHadir: k.tidakHadir,
            validated: k.validated,
            kaprodiValidated: k.kaprodiValidated,
            siapInsentif: k.siapInsentif,
            lastTanggal: k.lastTanggal,
            pertemuanCount: sessions.length,
            hadirRate: k.total ? Math.round((k.hadir / k.total) * 100) : 0,
            sessions,
          };
        })
        .sort((a, b) => a.kelas.localeCompare(b.kelas, "id", { numeric: true }));
      const pertemuanCount = classes.reduce((sum, k) => sum + k.pertemuanCount, 0);
      return {
        id: c.id,
        kode: c.kode,
        nama: c.nama,
        instruktur: c.instruktur,
        asisten: c.asisten,
        total: c.total,
        hadir: c.hadir,
        tidakHadir: c.tidakHadir,
        validated: c.validated,
        kaprodiValidated: c.kaprodiValidated,
        siapInsentif: c.siapInsentif,
        lastTanggal: c.lastTanggal,
        classes,
        kelasCount: classes.length,
        kelasTercatat: classes.filter((k) => k.pertemuanCount > 0).length,
        pertemuanCount,
        hadirRate: c.total ? Math.round((c.hadir / c.total) * 100) : 0,
        // Kompatibilitas dengan konsumen lama yang masih membaca sessions per MK.
        sessions: classes.reduce<RecapSession[]>((all, k) => all.concat(k.sessions), []),
      };
    });

    const summary = courseList.reduce(
      (acc, c) => ({
        mataKuliah: courseList.length,
        mataKuliahTercatat: acc.mataKuliahTercatat + (c.pertemuanCount ? 1 : 0),
        kelas: acc.kelas + c.classes.length,
        kelasTercatat: acc.kelasTercatat + c.classes.filter((k) => k.pertemuanCount).length,
        pertemuan: acc.pertemuan + c.pertemuanCount,
        total: acc.total + c.total,
        hadir: acc.hadir + c.hadir,
        tidakHadir: acc.tidakHadir + c.tidakHadir,
        kaprodiValidated: acc.kaprodiValidated + c.kaprodiValidated,
        siapInsentif: acc.siapInsentif + c.siapInsentif,
      }),
      {
        mataKuliah: courseList.length,
        mataKuliahTercatat: 0,
        kelas: 0,
        kelasTercatat: 0,
        pertemuan: 0,
        total: 0,
        hadir: 0,
        tidakHadir: 0,
        kaprodiValidated: 0,
        siapInsentif: 0,
      },
    );

    return {
      prodi,
      summary: { ...summary, hadirRate: summary.total ? Math.round((summary.hadir / summary.total) * 1000) / 10 : 0 },
      courses: courseList,
    };
  }

  async manual(sesiId: string, userId: string, status: string, reason: string, actorId: string, tanggal?: string) {
    if (!reason || !reason.trim()) throw new BadRequestException("Alasan wajib diisi");
    if (!ATTENDANCE_STATUSES.includes(status as TeamStatus)) throw new BadRequestException("Status absensi tidak valid");
    const sesi = await this.prisma.schedule.findUnique({ where: { id: sesiId } });
    if (!sesi) throw new NotFoundException("Sesi tidak ditemukan");
    const day = tanggal ? startOfJakartaDay(tanggal) : todayJakarta();
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal absensi tidak valid");
    const existing = await this.prisma.attendance.findFirst({
      where: { sesiId, userId, tanggal: day, pertemuanKe: null, deletedAt: null },
    });
    if (existing) {
      const updated = await this.prisma.attendance.update({
        where: { id: existing.id },
        data: { status: status as any, correctedBy: actorId, correctionReason: reason, oldValue: existing.status },
      });
      await this.audit.log({ actorId, action: "CORRECT_ATTENDANCE", objectType: "Attendance", objectId: existing.id, oldValue: { status: existing.status }, newValue: { status } });
      return updated;
    }
    const created = await this.prisma.attendance.create({
      data: { sesiId, userId, labId: sesi.labId, periodeId: sesi.periodeId ?? null, tanggal: day, scannedAt: new Date(), status: status as any, qrTokenScanned: "MANUAL", correctedBy: actorId, correctionReason: reason },
    });
    await this.audit.log({ actorId, action: "MANUAL_ATTENDANCE", objectType: "Attendance", objectId: created.id, newValue: created });
    return created;
  }

  /** Pengguna meminta koreksi absensi pada satu sesi. Alasan wajib diisi. */
  async requestCorrection(sesiId: string, reason: string) {
    const sesi = await this.prisma.schedule.findUnique({ where: { id: sesiId } });
    if (!sesi) throw new NotFoundException("Sesi tidak ditemukan");
    if (!reason || !reason.trim()) throw new BadRequestException("Alasan wajib diisi");
    const coords = await this.prisma.user.findMany({ where: { role: { in: ["COORDINATOR", "ADMIN_SYSTEM"] }, status: "ACTIVE", deletedAt: null } });
    for (const c of coords) await this.notif.create(c.id, "KOREKSI_ABSENSI", `Permintaan koreksi absensi untuk sesi ${sesi.mataKuliah} (${sesi.kelas}): ${reason}`);
    return { ok: true };
  }

  list(
    q: { sesiId?: string; userId?: string; labId?: string; from?: string; to?: string; page?: string; limit?: string; periodeId?: string },
    actor?: SessionActor,
  ) {
    const where: any = { deletedAt: null };
    if (q.periodeId) where.periodeId = q.periodeId;
    const isTeamViewer =
      actor?.role === "INSTRUKTUR" ||
      actor?.role === "ASISTEN_DOSEN" ||
      (actor?.role === "USER" && !!actor.subRoles?.includes("INSTRUKTUR"));
    if (isTeamViewer && actor?.sub) {
      where.OR = [
        { userId: actor.sub },
        { sesi: { course: { instrukturId: actor.sub } } },
        { sesi: { course: { asistenIds: { has: actor.sub } } } },
        { sesi: { asistenIds: { has: actor.sub } } },
      ];
    } else if (actor?.role === "USER" && actor.sub) {
      where.userId = actor.sub;
    } else if (q.userId) where.userId = q.userId;
    if (q.sesiId) where.sesiId = q.sesiId;
    if (q.labId) where.labId = q.labId;
    if (q.from || q.to) {
      where.tanggal = {};
      if (q.from) where.tanggal.gte = startOfJakartaDay(q.from);
      if (q.to) where.tanggal.lte = startOfJakartaDay(q.to);
    }
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number(q.limit) || 200));
    return this.prisma.attendance
      .findMany({
        where,
        include: {
          user: { select: { nama: true, email: true, role: true, subRoles: true } },
          sesi: { select: { id: true, mataKuliah: true, kelas: true, jamMulai: true, jamSelesai: true } },
          lab: { select: { kode: true } },
        },
        orderBy: { scannedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      })
      .then((rows) =>
        rows.map((row) => ({
          ...row,
          user: { ...row.user, peran: peranPengajar(row.user) },
        })),
      );
  }

  async recap(sesiId: string) {
    const sesi = await this.prisma.schedule.findUnique({ where: { id: sesiId } });
    if (!sesi) throw new NotFoundException("Sesi tidak ditemukan");
    const [atts, enrolled] = await Promise.all([
      this.prisma.attendance.findMany({ where: { sesiId }, include: { user: { select: { id: true, nama: true, email: true } } } }),
      this.prisma.classEnrollment.count({ where: { scheduleId: sesiId, deletedAt: null } }),
    ]);
    const counts: Record<string, number> = { HADIR: 0, TIDAK_HADIR: 0 };
    for (const a of atts) counts[a.status] = (counts[a.status] || 0) + 1;
    return { sesi, total: atts.length, enrolled, counts, records: atts };
  }

  async enrollments(sesiId: string) {
    const [enrolled, users] = await Promise.all([
      this.prisma.classEnrollment.findMany({
        where: { scheduleId: sesiId, deletedAt: null },
        include: { user: { select: { id: true, nama: true, email: true } } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.user.findMany({
        where: { deletedAt: null, status: "ACTIVE" },
        select: { id: true, nama: true, email: true, subRoles: true, role: true },
        orderBy: { nama: "asc" },
      }),
    ]);
    return { enrolled, users };
  }

  async addEnrollment(sesiId: string, userId: string, actorId: string) {
    if (!sesiId || !userId) throw new BadRequestException("Sesi dan pengguna wajib diisi");
    const [sesi, user] = await Promise.all([
      this.prisma.schedule.findUnique({ where: { id: sesiId } }),
      this.prisma.user.findUnique({ where: { id: userId } }),
    ]);
    if (!sesi || sesi.deletedAt) throw new NotFoundException("Sesi tidak ditemukan");
    if (!user || user.deletedAt) throw new NotFoundException("Pengguna tidak ditemukan");
    const enrollment = await this.prisma.classEnrollment.upsert({
      where: { scheduleId_userId: { scheduleId: sesiId, userId } },
      update: { deletedAt: null },
      create: { scheduleId: sesiId, userId },
    });
    await this.audit.log({ actorId, action: "ENROLL_STUDENT", objectType: "ClassEnrollment", objectId: enrollment.id, newValue: { sesiId, userId } });
    return enrollment;
  }

  async removeEnrollment(id: string, actorId: string) {
    const existing = await this.prisma.classEnrollment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Peserta tidak ditemukan");
    await this.prisma.classEnrollment.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ actorId, action: "UNENROLL_STUDENT", objectType: "ClassEnrollment", objectId: id, oldValue: existing });
    return { ok: true };
  }
}
