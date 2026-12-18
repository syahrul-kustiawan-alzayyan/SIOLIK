import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { CreateJadwalTambahanDto } from "./dto/jadwal-tambahan.dto";
import { findScheduleConflict } from "../common/schedule-conflict";
import { dayOfWeekJakarta, startOfJakartaDay } from "../common/time";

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

  async findAll(q: any, actor: Actor) {
    const where: any = {};
    if (actor.role !== "ADMIN_SYSTEM" && actor.role !== "COORDINATOR") {
      // Instruktur/asisten hanya melihat ajuan milik sendiri.
      where.instrukturId = actor.sub;
    }
    if (q.status) where.status = q.status;
    if (q.periodeId) {
      // Saat periode dipilih, tampilkan hanya ajuan dari periode tersebut.
      // Ajuan tanpa periode (legacy) tidak ditampilkan di tampilan periode
      // tertentu agar tidak muncul di setiap semester.
      if (actor.role === "ADMIN_SYSTEM" || actor.role === "COORDINATOR") {
        where.periodeId = q.periodeId;
      } else {
        where.periodeId = q.periodeId;
      }
    }

    return this.prisma.jadwalTambahan.findMany({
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
  }

  async create(dto: CreateJadwalTambahanDto, actor: Actor, periodeId: string | undefined) {
    if (actor?.role !== "ADMIN_SYSTEM" && actor?.role !== "INSTRUKTUR") {
      throw new ForbiddenException("Hanya instruktur yang dapat mengajukan jadwal tambahan.");
    }

    // Tanggal wajib dan tidak boleh di masa lalu.
    if (!dto.tanggal) throw new BadRequestException("Tanggal pelaksanaan wajib diisi.");
    if (dto.pertemuanKe === undefined || dto.pertemuanKe === null) {
      throw new BadRequestException("Pertemuan ke wajib diisi.");
    }
    const day = startOfJakartaDay(dto.tanggal);
    if (Number.isNaN(day.getTime())) throw new BadRequestException("Tanggal tidak valid.");
    const today = startOfJakartaDay(new Date());
    if (day.getTime() < today.getTime()) {
      throw new BadRequestException("Tanggal jadwal tidak boleh di masa lalu.");
    }

    // Hari selalu diturunkan dari tanggal agar konsisten (ajukan sekali pakai).
    const hari = dayOfWeekJakarta(day);

    // Validasi mata kuliah (bila dikirim) benar-benar diampu pengaju.
    let mataKuliahNama = dto.mataKuliah;
    if (dto.mataKuliahId) {
      const course = await this.prisma.mataKuliah.findFirst({
        where: { id: dto.mataKuliahId, deletedAt: null, status: "AKTIF" },
        select: { id: true, nama: true, instrukturId: true, asistenNama: true },
      });
      if (!course) throw new NotFoundException("Mata kuliah tidak ditemukan.");
      const milik =
        actor.role === "ADMIN_SYSTEM" ||
        course.instrukturId === actor.sub;
      if (!milik) {
        throw new ForbiddenException("Mata kuliah ini bukan milik Anda.");
      }
      // Nama resmi dari database agar konsisten dengan halaman kelas.
      mataKuliahNama = course.nama;
    }

    const conflict = await findScheduleConflict(this.prisma, {
      labId: dto.labId,
      hari,
      jamMulai: dto.jamMulai,
      jamSelesai: dto.jamSelesai,
      tanggalMulai: day,
      tanggalSelesai: day,
    });
    if (conflict.conflict) {
      const item = conflict.item as any;
      const detail =
        conflict.type === "jadwal"
          ? `bentrok dengan jadwal ${item.mataKuliah} Kelas ${item.kelas}`
          : `bentrok dengan peminjaman lab ${item.kodePengajuan ?? item.id}`;
      throw new BadRequestException(
        `Jadwal tidak tersedia: ${detail} pada ${dto.jamMulai}–${dto.jamSelesai}.`,
      );
    }

    // Default ke periode aktif bila pengaju tidak memilih periode, agar
    // data jadwal tambahan selalu tercatat periode-nya.
    let periodeAkhirId = periodeId ?? null;
    if (!periodeAkhirId) {
      const current = await this.prisma.periode.findFirst({
        where: { isCurrent: true, deletedAt: null },
        select: { id: true },
      });
      periodeAkhirId = current?.id ?? null;
    }

    const created = await this.prisma.jadwalTambahan.create({
      data: {
        instrukturId: actor.sub,
        mataKuliah: mataKuliahNama,
        mataKuliahId: dto.mataKuliahId ?? null,
        kelas: dto.kelas,
        labId: dto.labId,
        hari,
        jamMulai: dto.jamMulai,
        jamSelesai: dto.jamSelesai,
        tanggal: day,
        pertemuanKe: dto.pertemuanKe,
        keterangan: dto.keterangan,
        status: "DIAJUKAN",
        periodeId: periodeAkhirId,
      },
      include: {
        instruktur: { select: { id: true, nama: true, email: true } },
        lab: { select: { id: true, kode: true, nama: true } },
      },
    });

    // Notifikasi ke koordinator dan admin.
    const pengawas = await this.prisma.user.findMany({
      where: { role: { in: ["ADMIN_SYSTEM", "COORDINATOR"] }, deletedAt: null },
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

  /**
   * Setujui ajukan: buat jadwal praktikum sekali pakai (bukan berulang) pada
   * tanggal yang diajukan agar instruktur dapat membuat absensi di waktu
   * tersebut. Rentang tanggal sengenden dibuat sama (mulai = selesai).
   */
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
    if (!existing.tanggal) {
      throw new BadRequestException("Ajukan tanpa tanggal tidak dapat disetujui.");
    }

    const day = startOfJakartaDay(existing.tanggal);
    const hari = dayOfWeekJakarta(day);

    // Cegah bentrok ganda pada lab & jam yang sama saat jadwal dibuat.
    const conflict = await findScheduleConflict(this.prisma, {
      labId: existing.labId,
      hari,
      jamMulai: existing.jamMulai,
      jamSelesai: existing.jamSelesai,
      tanggalMulai: day,
      tanggalSelesai: day,
    });
    if (conflict.conflict) {
      throw new BadRequestException(
        "Tidak dapat menyetujui: lab sudah terpakai pada tanggal dan jam tersebut.",
      );
    }

    const periode = await this.prisma.periode.findFirst({
      where: { isCurrent: true },
      select: { id: true, nama: true },
    });

    // Ambil mata kuliah & asisten bila ajukan dibuat dari halaman kelas absensi.
    const course = existing.mataKuliahId
      ? await this.prisma.mataKuliah.findFirst({
          where: { id: existing.mataKuliahId, deletedAt: null },
          select: { id: true, asistenNama: true },
        })
      : await this.prisma.mataKuliah.findFirst({
          where: { deletedAt: null, nama: existing.mataKuliah },
          select: { id: true, asistenNama: true },
        });

    const jadwal = await this.prisma.schedule.create({
      data: {
        labId: existing.labId,
        mataKuliahId: course?.id ?? existing.mataKuliahId ?? null,
        mataKuliah: existing.mataKuliah,
        kelas: existing.kelas,
        pengampuNama: existing.instruktur?.nama ?? null,
        asistenNama: course?.asistenNama ?? [],
        hari,
        jamMulai: existing.jamMulai,
        jamSelesai: existing.jamSelesai,
        // Sekali pakai: rentang tanggal hanya satu hari.
        tanggalMulai: day,
        tanggalSelesai: day,
        semester: periode?.nama ?? "Jadwal Tambahan",
        jenis: "KEGIATAN_KHUSUS",
        status: "AKTIF",
        periodeId: periode?.id ?? null,
      },
    });

    const updated = await this.prisma.jadwalTambahan.update({
      where: { id },
      data: {
        status: "DISETUJUI",
        penginjauId: reviewerId,
        alasanKeputusan: catatan ?? null,
        // Catat periode aktif pada ajukan bila belum terisi.
        periodeId: periode?.id ?? existing.periodeId ?? null,
      },
    });

    await this.notif.create(
      existing.instrukturId,
      "JADWAL_TAMBAHAN_DISETUJUI",
      `Ajukan jadwal tambahan ${existing.mataKuliah} Kelas ${existing.kelas} telah disetujui. Jadwal sekali pakai dibuat pada tanggal yang diajukan; Anda dapat membuat absensi di waktu tersebut.`,
    );

    return { ...updated, jadwalId: jadwal.id };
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