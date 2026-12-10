import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CreateJadwalTambahanDto,
} from "./dto/jadwal-tambahan.dto";
import { findScheduleConflict } from "../common/schedule-conflict";
import { startOfJakartaDay } from "../common/time";

type Actor = {
  sub: string;
  role: string;
  nama?: string;
};

@Injectable()
export class JadwalTambahanService {
  constructor(
    private prisma: PrismaService,
    private notif: NotificationsService,
  ) {}

  async findAll(
    q: any,
    actor: Actor,
  ) {
    const where: any = {};
    if (actor.role !== "ADMIN_SYSTEM" && actor.role !== "COORDINATOR") {
      // Instruktur/asisten hanya melihat ajuan milik sendiri.
      where.instrukturId = actor.sub;
    }
    if (q.status) where.status = q.status;

    const items = await this.prisma.jadwalTambahan.findMany({
      where,
      include: {
        instruktur: { select: { id: true, nama: true, email: true, role: true } },
        lab: { select: { id: true, kode: true, nama: true } },
        penginjau: { select: { id: true, nama: true } },
      },
      orderBy: { createdAt: "desc" },
      take: Number(q.limit ?? 50),
      skip: Number(q.offset ?? 0),
    });

    return items;
  }

  async create(dto: CreateJadwalTambahanDto, actor: Actor) {
    if (
      actor.role !== "ADMIN_SYSTEM" &&
      actor.role !== "INSTRUKTUR" &&
      actor.role !== "ASISTEN_DOSEN"
    ) {
      throw new ForbiddenException("Hanya instruktur atau asisten dosen yang dapat mengajukan jadwal tambahan.");
    }

    // Validasi tidak boleh di masa lalu untuk tanggal kalender.
    const today = startOfJakartaDay(new Date());
    if (dto.tanggal) {
      const day = startOfJakartaDay(new Date(dto.tanggal));
      if (Number.isNaN(day.getTime())) {
        throw new BadRequestException("Tanggal tidak valid.");
      }
      if (day.getTime() < today.getTime()) {
        throw new BadRequestException("Tanggal jadwal tidak boleh di masa lalu.");
      }
    }

    // Cek bentrok dengan jadwal praktikum dan peminjaman yang disetujui.
    const tanggalMulai = dto.tanggal ? new Date(dto.tanggal) : today;
    const tanggalSelesai = dto.tanggal ? new Date(dto.tanggal) : today;

    const conflict = await findScheduleConflict(this.prisma, {
      labId: dto.labId,
      hari: dto.hari,
      jamMulai: dto.jamMulai,
      jamSelesai: dto.jamSelesai,
      tanggalMulai,
      tanggalSelesai,
    });
    if (conflict.conflict) {
      const item = conflict.item as any;
      let detail = "";
      if (conflict.type === "jadwal") {
        detail = `bentrok dengan jadwal ${item.mataKuliah} Kelas ${item.kelas}`;
      } else {
        detail = `bentrok dengan peminjaman lab ${item.kodePengajuan ?? item.id}`;
      }
      throw new BadRequestException(
        `Jadwal tidak tersedia: ${detail} pada hari ${dto.hari} ${dto.jamMulai}–${dto.jamSelesai}.`,
      );
    }

    const created = await this.prisma.jadwalTambahan.create({
      data: {
        instrukturId: actor.sub,
        mataKuliah: dto.mataKuliah,
        kelas: dto.kelas,
        labId: dto.labId,
        hari: dto.hari,
        jamMulai: dto.jamMulai,
        jamSelesai: dto.jamSelesai,
        tanggal: dto.tanggal ? new Date(dto.tanggal) : null,
        pertemuanKe: dto.pertemuanKe ?? null,
        keterangan: dto.keterangan,
        status: "DIAJUKAN",
      },
      include: {
        instruktur: { select: { id: true, nama: true, email: true } },
        lab: { select: { id: true, kode: true, nama: true } },
      },
    });

    // Notifikasi ke koordinator dan admin.
    const pengawas = await this.prisma.user.findMany({
      where: {
        role: { in: ["ADMIN_SYSTEM", "COORDINATOR"] },
        deletedAt: null,
      },
      select: { id: true, nama: true },
    });
    for (const p of pengawas) {
      await this.notif.create(
        p.id,
        "JADWAL_TAMBAHAN_DIAJUKAN",
        `Ajukan jadwal tambahan ${created.mataKuliah} Kelas ${created.kelas} oleh ${created.instruktur.nama}.`,
      );
    }

    return created;
  }

  async setujui(id: string, catatan: string | undefined, reviewerId: string) {
    const existing = await this.prisma.jadwalTambahan.findUnique({
      where: { id },
      include: {
        instruktur: { select: { id: true, nama: true, email: true } },
        lab: { select: { id: true, kode: true, nama: true } },
      },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException("Ajukan jadwal tambahan tidak ditemukan.");
    }
    if (existing.status !== "DIAJUKAN") {
      throw new BadRequestException("Ajukan sudah diproses sebelumnya.");
    }

    const updated = await this.prisma.jadwalTambahan.update({
      where: { id },
      data: {
        status: "DISETUJUI",
        penginjauId: reviewerId,
        alasanKeputusan: catatan ?? null,
      },
    });

    await this.notif.create(
      existing.instrukturId,
      "JADWAL_TAMBAHAN_DISETUJUI",
      `Ajukan jadwal tambahan ${existing.mataKuliah} Kelas ${existing.kelas} telah disetujui koordinator.`,
    );

    return updated;
  }

  async tolak(id: string, alasan: string, reviewerId: string) {
    const existing = await this.prisma.jadwalTambahan.findUnique({
      where: { id },
      include: {
        instruktur: { select: { id: true, nama: true, email: true } },
        lab: { select: { id: true, kode: true, nama: true } },
      },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException("Ajukan jadwal tambahan tidak ditemukan.");
    }
    if (existing.status !== "DIAJUKAN") {
      throw new BadRequestException("Ajukan sudah diproses sebelumnya.");
    }

    const updated = await this.prisma.jadwalTambahan.update({
      where: { id },
      data: {
        status: "DITOLAK",
        penginjauId: reviewerId,
        alasanKeputusan: alasan,
      },
    });

    await this.notif.create(
      existing.instrukturId,
      "JADWAL_TAMBAHAN_DITOLAK",
      `Ajukan jadwal tambahan ${existing.mataKuliah} Kelas ${existing.kelas} ditolak koordinator: ${alasan}`,
    );

    return updated;
  }
}
