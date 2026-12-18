import { Injectable, BadRequestException, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { startOfJakartaDay, todayJakarta } from "../common/time";
import { findScheduleConflict, timeToMin } from "../common/schedule-conflict";

/**
 * Jadwal sekali pakai (mis. jadwal tambahan yang disetujui) hanya berlaku pada
 * tanggal pelaksanaannya. Setelah tanggal itu lewat, jadwal tidak boleh lagi
 * tampil seolah berulang setiap minggu.
 */
function masihBerlaku(today: Date) {
  return {
    OR: [
      { jenis: "PRAKTIKUM_RUTIN" as const },
      { tanggalSelesai: { gte: today } },
    ],
  };
}

@Injectable()
export class SchedulesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  findAll(q: { labId?: string; pengampuId?: string; hari?: number; semester?: string; page?: string; limit?: string; periodeId?: string }) {
    const where: any = { deletedAt: null, status: "AKTIF" };
    if (q.labId) where.labId = q.labId;
    if (q.pengampuId) where.course = { instrukturId: q.pengampuId, deletedAt: null };
    if (q.hari !== undefined && q.hari !== null && (q.hari as any) !== "") where.hari = Number(q.hari);
    if (q.semester) where.semester = q.semester;
    if (q.periodeId) where.periodeId = q.periodeId;
    // Sembunyikan jadwal sekali pakai yang tanggalnya sudah lewat.
    where.AND = [{ ...masihBerlaku(todayJakarta()) }];
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 200));
    return this.prisma.schedule.findMany({
      where,
      include: {
        lab: { select: { kode: true, nama: true } },
        course: {
          select: {
            id: true,
            kode: true,
            nama: true,
            dosenNama: true,
            asistenNama: true,
            instruktur: { select: { id: true, nama: true, email: true, nim: true } },
          },
        },
      },
      orderBy: [{ hari: "asc" }, { jamMulai: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }).then(async (schedules) => {
      // attach asisten nama (teks, bukan User)
      return schedules.map((s) => ({ ...s, asisten: (s.asistenNama || []).map((nama) => ({ nama })) }));
    });
  }

  findOne(id: string) {
    return this.prisma.schedule.findUnique({ where: { id }, include: { lab: true, course: { include: { instruktur: { select: { id: true, nama: true } } } } } }).then(async (s) => {
      if (!s) return s;
      return { ...s, asisten: (s.asistenNama || []).map((nama) => ({ nama })) };
    });
  }

  /** Jadwal yang relevan untuk satu pengguna: sebagai pengampu, asisten, instruktur mata kuliah, atau peserta terdaftar. */
  async findMine(userId: string, periodeId?: string) {
    // Default ke periode aktif agar jadwal periode lama tidak tercampur.
    const targetPeriode = periodeId ?? (await this.currentPeriodeId());
    const schedules = await this.prisma.schedule.findMany({
      where: {
        deletedAt: null,
        status: "AKTIF",
        ...(targetPeriode ? { periodeId: targetPeriode } : {}),
        // Jadwal sekali pakai yang sudah lewat tidak ditampilkan lagi.
        AND: [masihBerlaku(todayJakarta())],
        OR: [
          { course: { instrukturId: userId, deletedAt: null } },
          { enrollments: { some: { userId, deletedAt: null } } },
        ],
      },
      include: {
        lab: { select: { kode: true, nama: true } },
        course: {
          select: {
            id: true,
            kode: true,
            nama: true,
            dosenNama: true,
            asistenNama: true,
            instruktur: { select: { id: true, nama: true, email: true, nim: true } },
          },
        },
      },
      orderBy: [{ hari: "asc" }, { jamMulai: "asc" }],
    });
    return schedules.map((s) => ({ ...s, asisten: (s.asistenNama || []).map((nama) => ({ nama })) }));
  }

  checkConflict(params: { labId: string; hari: number; jamMulai: string; jamSelesai: string; tanggalMulai: Date; tanggalSelesai: Date; excludeId?: string }) {
    return findScheduleConflict(this.prisma, params);
  }

  async create(data: any, actorId?: string) {
    const tanggalMulai = startOfJakartaDay(data.tanggalMulai);
    const tanggalSelesai = startOfJakartaDay(data.tanggalSelesai);
    if (Number.isNaN(tanggalMulai.getTime()) || Number.isNaN(tanggalSelesai.getTime())) throw new BadRequestException("Tanggal tidak valid");
    if (tanggalMulai > tanggalSelesai) throw new BadRequestException("Tanggal mulai harus sebelum tanggal selesai");
    if (timeToMin(data.jamMulai) >= timeToMin(data.jamSelesai)) throw new BadRequestException("Jam mulai harus sebelum jam selesai");
    if (Number(data.hari) < 0 || Number(data.hari) > 6) throw new BadRequestException("Hari tidak valid");
    const c = await this.checkConflict({ labId: data.labId, hari: Number(data.hari), jamMulai: data.jamMulai, jamSelesai: data.jamSelesai, tanggalMulai, tanggalSelesai });
    if (c.conflict) throw new BadRequestException(`Bentrok dengan ${c.type === "jadwal" ? "jadwal" : "peminjaman"} lain pada lab & jam yang sama`);
    const periodeId = data.periodeId || (await this.currentPeriodeId());
    const sch = await this.prisma.schedule.create({
      data: {
        labId: data.labId,
        mataKuliahId: data.mataKuliahId || null,
        mataKuliah: data.mataKuliah,
        kelas: data.kelas,
        pengampuNama: data.pengampuNama || null,
        asistenNama: (data.asistenNama || []).filter(Boolean),
        hari: Number(data.hari),
        jamMulai: data.jamMulai,
        jamSelesai: data.jamSelesai,
        tanggalMulai,
        tanggalSelesai,
        semester: data.semester,
        jenis: data.jenis || "PRAKTIKUM_RUTIN",
        status: "AKTIF",
        periodeId,
      },
    });
    if (actorId) await this.audit.log({ actorId, action: "CREATE_SCHEDULE", objectType: "Schedule", objectId: sch.id, newValue: sch });
    return sch;
  }

  /** ID periode akademik aktif, dipakai sebagai default jadwal baru. */
  private async currentPeriodeId(): Promise<string | null> {
    const current = await this.prisma.periode.findFirst({ where: { isCurrent: true, deletedAt: null }, select: { id: true } });
    return current?.id ?? null;
  }

  async update(id: string, data: any, actorId?: string) {
    const existing = await this.prisma.schedule.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException("Jadwal tidak ditemukan");
    const tanggalMulai = data.tanggalMulai ? startOfJakartaDay(data.tanggalMulai) : existing.tanggalMulai;
    const tanggalSelesai = data.tanggalSelesai ? startOfJakartaDay(data.tanggalSelesai) : existing.tanggalSelesai;
    const hari = data.hari !== undefined ? Number(data.hari) : existing.hari;
    if (hari < 0 || hari > 6) throw new BadRequestException("Hari tidak valid");
    const jamMulai = data.jamMulai || existing.jamMulai;
    const jamSelesai = data.jamSelesai || existing.jamSelesai;
    const labId = data.labId || existing.labId;
    if (timeToMin(jamMulai) >= timeToMin(jamSelesai)) throw new BadRequestException("Jam mulai harus sebelum jam selesai");
    const c = await this.checkConflict({ labId, hari, jamMulai, jamSelesai, tanggalMulai, tanggalSelesai, excludeId: id });
    if (c.conflict) throw new BadRequestException(`Bentrok dengan ${c.type === "jadwal" ? "jadwal" : "peminjaman"} lain`);
    const sch = await this.prisma.schedule.update({
      where: { id },
      data: {
        labId,
        mataKuliahId: data.mataKuliahId !== undefined ? (data.mataKuliahId || null) : existing.mataKuliahId,
        mataKuliah: data.mataKuliah ?? existing.mataKuliah,
        kelas: data.kelas ?? existing.kelas,
        pengampuNama: data.pengampuNama !== undefined ? (data.pengampuNama || null) : existing.pengampuNama,
        asistenNama: data.asistenNama !== undefined ? (data.asistenNama || []).filter(Boolean) : existing.asistenNama,
        hari,
        jamMulai,
        jamSelesai,
        tanggalMulai,
        tanggalSelesai,
        semester: data.semester ?? existing.semester,
        jenis: data.jenis ?? existing.jenis,
        status: data.status ?? existing.status,
        periodeId: data.periodeId === undefined ? existing.periodeId : data.periodeId,
      },
    });
    if (actorId) await this.audit.log({ actorId, action: "UPDATE_SCHEDULE", objectType: "Schedule", objectId: id, oldValue: existing, newValue: sch });
    return sch;
  }

  async remove(id: string, actorId?: string) {
    const existing = await this.prisma.schedule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Jadwal tidak ditemukan");
    await this.prisma.schedule.update({ where: { id }, data: { deletedAt: new Date(), status: "DIBATALKAN" } });
    if (actorId) await this.audit.log({ actorId, action: "DELETE_SCHEDULE", objectType: "Schedule", objectId: id, oldValue: existing });
    return { ok: true };
  }

  async duplicate(id: string, params: { tanggalMulai: string; tanggalSelesai: string; semester?: string }, actorId?: string) {
    const src = await this.prisma.schedule.findUnique({ where: { id } });
    if (!src) throw new NotFoundException("Jadwal tidak ditemukan");
    return this.create({
      labId: src.labId,
      mataKuliahId: src.mataKuliahId,
      mataKuliah: src.mataKuliah,
      kelas: src.kelas,
      pengampuNama: src.pengampuNama,
      hari: src.hari,
      jamMulai: src.jamMulai,
      jamSelesai: src.jamSelesai,
      tanggalMulai: params.tanggalMulai,
      tanggalSelesai: params.tanggalSelesai,
      semester: params.semester || src.semester,
      jenis: src.jenis,
    }, actorId);
  }

  async importCsv(rows: { labKode: string; mataKuliah: string; kelas: string; pengampuEmail?: string; hari: number; jamMulai: string; jamSelesai: string; tanggalMulai: string; tanggalSelesai: string; semester: string; jenis?: string }[], actorId?: string) {
    const results: { row: number; status: "ok" | "error"; message?: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const lab = await this.prisma.lab.findUnique({ where: { kode: r.labKode } });
        if (!lab) throw new BadRequestException("Lab tidak ditemukan");
        let pengampuNama: string | undefined;
        if (r.pengampuEmail) {
          const u = await this.prisma.user.findUnique({ where: { email: r.pengampuEmail } });
          if (u) pengampuNama = u.nama;
        }
        await this.create({ labId: lab.id, mataKuliah: r.mataKuliah, kelas: r.kelas, pengampuNama, hari: Number(r.hari), jamMulai: r.jamMulai, jamSelesai: r.jamSelesai, tanggalMulai: r.tanggalMulai, tanggalSelesai: r.tanggalSelesai, semester: r.semester, jenis: r.jenis }, actorId);
        results.push({ row: i + 1, status: "ok" });
      } catch (e: any) {
        results.push({ row: i + 1, status: "error", message: e?.message || "Gagal" });
      }
    }
    return results;
  }
}
