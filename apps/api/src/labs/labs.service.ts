import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

const MAX_FOTO_LAB = 8;

/**
 * Membersihkan daftar foto lab. Hanya URL unggahan internal atau URL http(s)
 * yang diterima agar nilai dari klien tidak masuk apa adanya ke database.
 */
function sanitizeFotoUrls(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new BadRequestException("Daftar foto lab tidak valid");
  }
  const urls = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  if (urls.length > MAX_FOTO_LAB) {
    throw new BadRequestException(`Maksimal ${MAX_FOTO_LAB} foto per lab`);
  }
  if (urls.some((url) => !url.startsWith("/uploads/") && !/^https?:\/\//i.test(url))) {
    throw new BadRequestException("URL foto lab tidak valid");
  }
  return urls;
}

@Injectable()
export class LabsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  findAll(_q?: { periodeId?: string }) {
    // Lab adalah ruang fisik yang dipakai lintas periode. `periodeId` pada lab
    // hanya menyimpan metadata historis dan tidak boleh menyembunyikan lab saat
    // pengguna berpindah periode.
    return this.prisma.lab.findMany({ where: { deletedAt: null }, orderBy: { kode: "asc" } });
  }

  findOne(id: string) { return this.prisma.lab.findUnique({ where: { id } }); }

  async create(
    data: {
      kode: string;
      nama: string;
      kapasitas: number;
      lokasi: string;
      status?: any;
      foto?: string | null;
      fotoUrls?: string[];
    },
    actorId?: string,
  ) {
    const exists = await this.prisma.lab.findUnique({ where: { kode: data.kode } });
    if (exists) throw new BadRequestException("Kode lab sudah ada");
    const fotoUrls =
      data.fotoUrls !== undefined
        ? sanitizeFotoUrls(data.fotoUrls)
        : data.foto
          ? sanitizeFotoUrls([data.foto])
          : [];
    const lab = await this.prisma.lab.create({
      data: {
        kode: data.kode,
        nama: data.nama,
        kapasitas: Number(data.kapasitas),
        lokasi: data.lokasi,
        status: data.status,
        foto: fotoUrls[0] ?? null,
        fotoUrls,
        // Lab tidak lagi terikat periode aktif; nilai eksplisit tetap diterima
        // untuk kompatibilitas data lama.
        periodeId: (data as any).periodeId ?? null,
        qrToken: `qr-${data.kode.toLowerCase()}-${Date.now()}`,
      },
    });
    if (actorId) await this.audit.log({ actorId, action: "CREATE_LAB", objectType: "Lab", objectId: lab.id, newValue: lab });
    return lab;
  }

  async update(
    id: string,
    data: {
      nama?: string;
      kapasitas?: number;
      lokasi?: string;
      status?: any;
      foto?: string | null;
      fotoUrls?: string[];
      kode?: string;
    },
    actorId?: string,
  ) {
    const before = await this.prisma.lab.findUnique({ where: { id } });
    if (!before) throw new BadRequestException("Lab tidak ditemukan");
    if (data.kode && data.kode !== before.kode) {
      const exists = await this.prisma.lab.findUnique({ where: { kode: data.kode } });
      if (exists) throw new BadRequestException("Kode lab sudah digunakan oleh lab lain");
    }

    const patch: any = {};
    if (data.kode !== undefined) patch.kode = data.kode;
    if (data.nama !== undefined) patch.nama = data.nama;
    if (data.kapasitas !== undefined) patch.kapasitas = Number(data.kapasitas);
    if (data.lokasi !== undefined) patch.lokasi = data.lokasi;
    if (data.status !== undefined) patch.status = data.status;
    if (data.fotoUrls !== undefined) {
      const fotoUrls = sanitizeFotoUrls(data.fotoUrls);
      patch.fotoUrls = fotoUrls;
      patch.foto = fotoUrls[0] ?? null;
    } else if (data.foto !== undefined) {
      // Kompatibilitas klien lama: satu foto tetap menjadi galeri satu item.
      const foto = data.foto?.trim() || null;
      patch.foto = foto;
      patch.fotoUrls = foto ? [foto] : [];
    }

    const lab = await this.prisma.lab.update({ where: { id }, data: patch });
    if (actorId) await this.audit.log({ actorId, action: "UPDATE_LAB", objectType: "Lab", objectId: id, oldValue: before, newValue: lab });
    return lab;
  }

  async regenerateQr(id: string, actorId?: string) {
    const lab = await this.prisma.lab.update({ where: { id }, data: { qrVersion: { increment: 1 }, qrToken: `qr-${id}-${Date.now()}` } });
    if (actorId) await this.audit.log({ actorId, action: "REGENERATE_QR", objectType: "Lab", objectId: id, newValue: { qrVersion: lab.qrVersion } });
    return lab;
  }

  async remove(id: string, actorId?: string) {
    const before = await this.prisma.lab.findUnique({ where: { id } });
    await this.prisma.lab.update({ where: { id }, data: { deletedAt: new Date(), status: "NONAKTIF" } });
    if (actorId) await this.audit.log({ actorId, action: "DELETE_LAB", objectType: "Lab", objectId: id, oldValue: before });
    return { ok: true };
  }
}
