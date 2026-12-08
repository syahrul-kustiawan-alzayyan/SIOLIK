import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import {
  buildInsentifWorkbook,
  insentifFilename,
  type InsentifRateRow,
  type InsentifWorkbookOptions,
} from "./insentif-workbook";

type Actor = { sub?: string; role?: string; prodiId?: string | null };
type Peran = "INSTRUKTUR" | "ASISTEN_DOSEN";

const PERAN: Peran[] = ["INSTRUKTUR", "ASISTEN_DOSEN"];
const PERAN_LABEL: Record<Peran, string> = {
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten Dosen",
};
const TEAM_MARK = "INSTRUKTUR_SESSION";
const BULAN_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Instruktur/asdos lebih baru memakai `role` langsung; akun lama menyimpan
 * penandanya di `subRoles`. Sama seperti aturan pada modul absensi.
 */
function peranPengajar(user: { role?: string | null; subRoles?: string[] | null }): Peran | null {
  if (user.role === "INSTRUKTUR") return "INSTRUKTUR";
  if (user.role === "ASISTEN_DOSEN") return "ASISTEN_DOSEN";
  if (user.subRoles?.includes("INSTRUKTUR")) return "INSTRUKTUR";
  if (user.subRoles?.includes("ASISTEN_DOSEN")) return "ASISTEN_DOSEN";
  return null;
}

function scopeKey(prodiId: string, mataKuliahId: string | null | undefined, periodeId: string, peran: Peran) {
  return [prodiId, mataKuliahId || "*", periodeId, peran].join("|");
}

function tanggalIso(value: Date) {
  return value.toISOString().slice(0, 10);
}

@Injectable()
export class InsentifService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private async resolveScope(actor: Actor, q: any) {
    const role = actor?.role;

    if (role === "KAPRODI") {
      if (!actor.prodiId) {
        throw new ForbiddenException("Akun belum terhubung dengan program studi");
      }
      const prodi = await this.prisma.prodi.findFirst({
        where: { id: actor.prodiId, deletedAt: null },
        select: { id: true, kode: true, nama: true },
      });
      if (!prodi) throw new ForbiddenException("Program studi akun tidak ditemukan");
      return { prodiIds: [prodi.id], prodis: [prodi], selfId: null };
    }

    if (role === "INSTRUKTUR" || role === "ASISTEN_DOSEN") {
      // Pengajar hanya melihat barisnya sendiri. Akun lama belum selalu memiliki
      // prodiId, sehingga cakupan prodi diambil dari seluruh prodi bila kosong.
      const prodis = actor.prodiId
        ? await this.prisma.prodi.findMany({
            where: { id: actor.prodiId, deletedAt: null },
            select: { id: true, kode: true, nama: true },
          })
        : await this.prisma.prodi.findMany({
            where: { deletedAt: null },
            select: { id: true, kode: true, nama: true },
            orderBy: { nama: "asc" },
          });
      return { prodiIds: prodis.map((p) => p.id), prodis, selfId: actor.sub || null };
    }

    if (role === "DEKAN" || role === "ADMIN_SYSTEM" || role === "LEADER") {
      const prodis = await this.prisma.prodi.findMany({
        where: { deletedAt: null },
        select: { id: true, kode: true, nama: true },
        orderBy: { nama: "asc" },
      });
      if (q?.prodiId) {
        const selected = prodis.filter((p) => p.id === q.prodiId);
        if (!selected.length) throw new NotFoundException("Prodi tidak ditemukan");
        return { prodiIds: [selected[0].id], prodis: selected, selfId: null };
      }
      return { prodiIds: prodis.map((p) => p.id), prodis, selfId: null };
    }

    throw new ForbiddenException("Anda tidak memiliki akses ke insentif");
  }

  private async resolvePeriode(q: any) {
    if (q?.periodeId) {
      const found = await this.prisma.periode.findFirst({
        where: { id: q.periodeId, deletedAt: null },
        select: { id: true, kode: true, nama: true, isCurrent: true },
      });
      if (!found) throw new NotFoundException("Periode tidak ditemukan");
      return found;
    }
    const current = await this.prisma.periode.findFirst({
      where: { isCurrent: true, deletedAt: null },
      select: { id: true, kode: true, nama: true, isCurrent: true },
    });
    if (current) return current;
    const latest = await this.prisma.periode.findFirst({
      where: { deletedAt: null },
      orderBy: { tanggalMulai: "desc" },
      select: { id: true, kode: true, nama: true, isCurrent: true },
    });
    if (!latest) throw new NotFoundException("Periode belum tersedia");
    return latest;
  }

  private async meta(actor: Actor, q: any) {
    const scope = await this.resolveScope(actor, q);
    const periode = await this.resolvePeriode(q);
    const [periodes, mataKuliah] = await Promise.all([
      this.prisma.periode.findMany({
        where: { deletedAt: null },
        select: { id: true, kode: true, nama: true, isCurrent: true },
        orderBy: { tanggalMulai: "desc" },
      }),
      this.prisma.mataKuliah.findMany({
        where: { deletedAt: null, prodiId: { in: scope.prodiIds } },
        select: { id: true, kode: true, nama: true, prodiId: true },
        orderBy: { kode: "asc" },
      }),
    ]);
    return {
      scope,
      periode,
      common: {
        prodis: scope.prodis,
        prodiId: scope.prodis.length === 1 ? scope.prodis[0].id : null,
        periodes,
        periodeId: periode.id,
        periode,
        mataKuliah,
        canWrite: actor?.role === "KAPRODI",
        peranLabel: PERAN_LABEL,
      },
    };
  }

  private serializeRate(rate: any) {
    return {
      id: rate.id,
      prodiId: rate.prodiId,
      prodi: rate.prodi ? { id: rate.prodi.id, kode: rate.prodi.kode, nama: rate.prodi.nama } : null,
      mataKuliahId: rate.mataKuliahId,
      mataKuliah: rate.mataKuliah
        ? { id: rate.mataKuliah.id, kode: rate.mataKuliah.kode, nama: rate.mataKuliah.nama }
        : null,
      periodeId: rate.periodeId,
      periode: rate.periode
        ? { id: rate.periode.id, kode: rate.periode.kode, nama: rate.periode.nama }
        : null,
      peran: rate.peran,
      peranLabel: PERAN_LABEL[rate.peran as Peran] || rate.peran,
      nominalPerPertemuan: rate.nominalPerPertemuan,
      nominalTransportasi: rate.nominalTransportasi ?? 0,
      scopeKey: rate.scopeKey,
      scope: rate.mataKuliahId ? "Mata kuliah" : "Default prodi",
      createdBy: rate.createdBy,
      updatedBy: rate.updatedBy,
      updatedAt: rate.updatedAt,
    };
  }

  async rates(actor: Actor, q: any) {
    const { scope, common } = await this.meta(actor, q);
    const rates = await this.prisma.incentiveRate.findMany({
      where: { deletedAt: null, prodiId: { in: scope.prodiIds }, periodeId: common.periodeId },
      include: {
        prodi: { select: { id: true, kode: true, nama: true } },
        mataKuliah: { select: { id: true, kode: true, nama: true } },
        periode: { select: { id: true, kode: true, nama: true } },
      },
      orderBy: [{ prodi: { nama: "asc" } }, { peran: "asc" }, { mataKuliahId: "asc" }],
    });
    return { ...common, rates: rates.map((r) => this.serializeRate(r)) };
  }

  async upsertRate(actor: Actor, body: any) {
    if (actor?.role !== "KAPRODI") {
      throw new ForbiddenException("Hanya kepala prodi yang dapat mengatur tarif insentif");
    }
    const scope = await this.resolveScope(actor, {});
    const periodeId = body?.periodeId;
    if (typeof periodeId !== "string" || !periodeId) {
      throw new BadRequestException("Periode wajib dipilih");
    }
    await this.resolvePeriode({ periodeId });

    const peran = body?.peran as Peran;
    if (!PERAN.includes(peran)) {
      throw new BadRequestException("Peran harus INSTRUKTUR atau ASISTEN_DOSEN");
    }

    const hasNominal = body?.nominalPerPertemuan !== undefined && body?.nominalPerPertemuan !== null;
    const hasTransportasi =
      body?.nominalTransportasi !== undefined && body?.nominalTransportasi !== null;

    let nominal: number | undefined;
    if (hasNominal) {
      nominal = Number(body.nominalPerPertemuan);
      if (!Number.isFinite(nominal) || !Number.isInteger(nominal) || nominal < 0) {
        throw new BadRequestException("Nominal harus bilangan bulat tidak negatif");
      }
    } else if (!hasTransportasi) {
      throw new BadRequestException("Nominal wajib diisi");
    }

    let mataKuliahId: string | null = null;
    if (body?.mataKuliahId) {
      if (typeof body.mataKuliahId !== "string") {
        throw new BadRequestException("Mata kuliah tidak valid");
      }
      const course = await this.prisma.mataKuliah.findFirst({
        where: { id: body.mataKuliahId, deletedAt: null, prodiId: scope.prodiIds[0] },
        select: { id: true },
      });
      if (!course) throw new NotFoundException("Mata kuliah tidak ditemukan");
      mataKuliahId = course.id;
    }

    let nominalTransportasi: number | undefined;
    if (hasTransportasi) {
      nominalTransportasi = Number(body.nominalTransportasi);
      if (
        !Number.isFinite(nominalTransportasi) ||
        !Number.isInteger(nominalTransportasi) ||
        nominalTransportasi < 0
      ) {
        throw new BadRequestException("Nominal transportasi harus bilangan bulat tidak negatif");
      }
      if (peran !== "INSTRUKTUR" || mataKuliahId) {
        throw new BadRequestException(
          "Transportasi hanya berlaku untuk tarif default prodi peran instruktur",
        );
      }
    }

    const key = scopeKey(scope.prodiIds[0], mataKuliahId, periodeId, peran);
    const existing = await this.prisma.incentiveRate.findUnique({ where: { scopeKey: key } });
    const data: {
      nominalPerPertemuan?: number;
      nominalTransportasi?: number;
      updatedBy: string | null;
      updatedAt: Date;
    } = {
      updatedBy: actor.sub || null,
      updatedAt: new Date(),
    };
    if (hasNominal) data.nominalPerPertemuan = nominal;
    if (hasTransportasi) data.nominalTransportasi = nominalTransportasi;

    const saved = existing
      ? await this.prisma.incentiveRate.update({
          where: { id: existing.id },
          data,
          include: {
            prodi: { select: { id: true, kode: true, nama: true } },
            mataKuliah: { select: { id: true, kode: true, nama: true } },
            periode: { select: { id: true, kode: true, nama: true } },
          },
        })
      : await this.prisma.incentiveRate.create({
          data: {
            prodiId: scope.prodiIds[0],
            mataKuliahId,
            periodeId,
            peran,
            nominalPerPertemuan: nominal ?? 0,
            nominalTransportasi: nominalTransportasi ?? 0,
            scopeKey: key,
            createdBy: actor.sub || null,
            updatedBy: actor.sub || null,
          },
          include: {
            prodi: { select: { id: true, kode: true, nama: true } },
            mataKuliah: { select: { id: true, kode: true, nama: true } },
            periode: { select: { id: true, kode: true, nama: true } },
          },
        });

    await this.audit.log({
      actorId: actor.sub || "",
      action: existing ? "UPDATE_INCENTIVE_RATE" : "CREATE_INCENTIVE_RATE",
      objectType: "IncentiveRate",
      objectId: saved.id,
      oldValue: existing ? this.serializeRate(existing) : undefined,
      newValue: this.serializeRate(saved),
    });

    return this.serializeRate(saved);
  }

  async removeRate(actor: Actor, id: string) {
    if (actor?.role !== "KAPRODI") {
      throw new ForbiddenException("Hanya kepala prodi yang dapat mengatur tarif insentif");
    }
    const rate = await this.prisma.incentiveRate.findFirst({ where: { id, deletedAt: null } });
    if (!rate) throw new NotFoundException("Tarif insentif tidak ditemukan");
    if (!actor.prodiId || rate.prodiId !== actor.prodiId) {
      throw new ForbiddenException("Tarif insentif di luar program studi Anda");
    }
    await this.prisma.incentiveRate.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.sub || "",
      action: "DELETE_INCENTIVE_RATE",
      objectType: "IncentiveRate",
      objectId: id,
      oldValue: this.serializeRate(rate),
    });
    return { ok: true };
  }

  async rekap(actor: Actor, q: any) {
    const { scope, common } = await this.meta(actor, q);

    const where: any = {
      deletedAt: null,
      qrTokenScanned: TEAM_MARK,
      status: "HADIR",
      validatedBy: { not: null },
      kaprodiValidatedAt: { not: null },
      prodiId: { in: scope.prodiIds },
      periodeId: common.periodeId,
    };

    if (q?.mataKuliahId) {
      const course = await this.prisma.mataKuliah.findFirst({
        where: { id: q.mataKuliahId, deletedAt: null, prodiId: { in: scope.prodiIds } },
        select: { id: true },
      });
      if (!course) throw new NotFoundException("Mata kuliah tidak ditemukan");
      where.sesi = { mataKuliahId: course.id };
    }
    if (scope.selfId) where.userId = scope.selfId;

    if (q?.bulan) {
      if (!BULAN_REGEX.test(q.bulan)) {
        throw new BadRequestException("Bulan harus berformat YYYY-MM");
      }
      const [year, month] = q.bulan.split("-").map(Number);
      where.tanggal = {
        gte: new Date(Date.UTC(year, month - 1, 1)),
        lt: new Date(Date.UTC(year, month, 1)),
      };
    }

    if (q?.pertemuanDari != null || q?.pertemuanSampai != null) {
      const dari = q?.pertemuanDari != null ? Number(q.pertemuanDari) : undefined;
      const sampai = q?.pertemuanSampai != null ? Number(q.pertemuanSampai) : undefined;
      if (dari != null && (!Number.isInteger(dari) || dari < 1)) {
        throw new BadRequestException("Pertemuan dari harus bilangan bulat positif");
      }
      if (sampai != null && (!Number.isInteger(sampai) || sampai < 1)) {
        throw new BadRequestException("Pertemuan sampai harus bilangan bulat positif");
      }
      if (dari != null && sampai != null && dari > sampai) {
        throw new BadRequestException("Pertemuan dari tidak boleh lebih besar dari pertemuan sampai");
      }
      where.pertemuanKe = {};
      if (dari != null) where.pertemuanKe.gte = dari;
      if (sampai != null) where.pertemuanKe.lte = sampai;
    }

    const attendances = await this.prisma.attendance.findMany({
      where,
      include: {
        user: { select: { id: true, nama: true, email: true, role: true, subRoles: true } },
        sesi: {
          select: {
            id: true,
            kelas: true,
            jamMulai: true,
            jamSelesai: true,
            mataKuliahId: true,
            lab: { select: { kode: true } },
            course: { select: { id: true, kode: true, nama: true, prodiId: true } },
          },
        },
      },
      orderBy: [{ tanggal: "desc" }, { pertemuanKe: "desc" }, { scannedAt: "desc" }],
    });

    const rates = await this.prisma.incentiveRate.findMany({
      where: { deletedAt: null, prodiId: { in: scope.prodiIds }, periodeId: common.periodeId },
      select: {
        prodiId: true,
        mataKuliahId: true,
        peran: true,
        nominalPerPertemuan: true,
        nominalTransportasi: true,
      },
    });
    const rateMap = new Map(
      rates.map((r) => [scopeKey(r.prodiId, r.mataKuliahId, common.periodeId, r.peran as Peran), r.nominalPerPertemuan]),
    );
    // Transportasi hanya memakai tarif default prodi untuk instruktur, bukan override MK.
    const transportMap = new Map(
      rates
        .filter(
          (r) =>
            r.peran === "INSTRUKTUR" && !r.mataKuliahId && (r.nominalTransportasi ?? 0) > 0,
        )
        .map((r) => [r.prodiId, r.nominalTransportasi] as const),
    );

    type Row = {
      key: string;
      prodiId: string;
      user: { id: string; nama: string; email: string };
      peran: Peran;
      mataKuliah: { id: string; kode: string; nama: string };
      pertemuan: any[];
    };
    const buckets = new Map<string, Row>();
    const seenMeeting = new Set<string>();

    for (const a of attendances) {
      const peran = peranPengajar(a.user);
      const course = a.sesi?.course;
      if (!peran || !course) continue;

      const meetingKey = [a.userId, a.sesiId, tanggalIso(a.tanggal), a.pertemuanKe ?? "*"].join("|");
      if (seenMeeting.has(meetingKey)) continue;
      seenMeeting.add(meetingKey);

      const bucketKey = [a.userId, course.id, peran].join("|");
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          key: bucketKey,
          prodiId: a.prodiId || course.prodiId || "",
          user: { id: a.user.id, nama: a.user.nama, email: a.user.email },
          peran,
          mataKuliah: { id: course.id, kode: course.kode, nama: course.nama },
          pertemuan: [],
        };
        buckets.set(bucketKey, bucket);
      }
      bucket.pertemuan.push({
        id: a.id,
        tanggal: tanggalIso(a.tanggal),
        pertemuanKe: a.pertemuanKe,
        kelas: a.sesi.kelas,
        labKode: a.sesi.lab?.kode || "",
        jamMulai: a.sesi.jamMulai,
        jamSelesai: a.sesi.jamSelesai,
        materi: a.materi,
        validatedAt: a.validatedAt,
        kaprodiValidatedAt: a.kaprodiValidatedAt,
      });
    }

    const prodiMap = new Map(scope.prodis.map((p) => [p.id, p]));
    const search = typeof q?.search === "string" ? q.search.trim().toLowerCase() : "";
    const rows = Array.from(buckets.values())
      .map((bucket) => {
        const overrideKey = scopeKey(bucket.prodiId, bucket.mataKuliah.id, common.periodeId, bucket.peran);
        const defaultKey = scopeKey(bucket.prodiId, null, common.periodeId, bucket.peran);
        const override = rateMap.has(overrideKey) ? rateMap.get(overrideKey)! : null;
        const fallback = rateMap.has(defaultKey) ? rateMap.get(defaultKey)! : null;
        const tarif = override ?? fallback;
        const pertemuanCount = bucket.pertemuan.length;
        return {
          key: bucket.key,
          prodiId: bucket.prodiId,
          prodi: prodiMap.get(bucket.prodiId) || null,
          user: bucket.user,
          peran: bucket.peran,
          peranLabel: PERAN_LABEL[bucket.peran],
          mataKuliah: bucket.mataKuliah,
          pertemuanCount,
          tarif,
          tarifSumber: override !== null ? "override" : fallback !== null ? "default" : null,
          belumDiatur: tarif === null,
          tarifTransportasi:
            bucket.peran === "INSTRUKTUR" ? (transportMap.get(bucket.prodiId) ?? 0) : 0,
          total: (tarif ?? 0) * pertemuanCount,
          pertemuan: bucket.pertemuan,
        };
      })
      .filter((row) => {
        if (!search) return true;
        return [row.user.nama, row.user.email, row.mataKuliah.kode, row.mataKuliah.nama, row.peranLabel]
          .join(" ")
          .toLowerCase()
          .includes(search);
      })
      .sort((a, b) => {
        const prodiA = a.prodi?.nama || "";
        const prodiB = b.prodi?.nama || "";
        if (prodiA !== prodiB) return prodiA.localeCompare(prodiB);
        if (a.mataKuliah.kode !== b.mataKuliah.kode) return a.mataKuliah.kode.localeCompare(b.mataKuliah.kode);
        if (a.user.nama !== b.user.nama) return a.user.nama.localeCompare(b.user.nama);
        return a.peran.localeCompare(b.peran);
      });

    // Transport dihitung sekali per pengajar per hari, bukan per sesi/kelas.
    // Bila pengajar mencakup beberapa prodi, pakai tarif transport tertinggi
    // agar satu hari tetap satu kali bayar dan hasilnya deterministik.
    const hariTransportasi = new Map<string, { tarif: number; tanggal: Set<string> }>();
    for (const row of rows) {
      if (row.peran !== "INSTRUKTUR" || row.tarifTransportasi <= 0) continue;
      let entry = hariTransportasi.get(row.user.id);
      if (!entry) {
        entry = { tarif: row.tarifTransportasi, tanggal: new Set<string>() };
        hariTransportasi.set(row.user.id, entry);
      } else if (row.tarifTransportasi > entry.tarif) {
        entry.tarif = row.tarifTransportasi;
      }
      for (const pertemuan of row.pertemuan) entry.tanggal.add(pertemuan.tanggal);
    }
    const totalTransportasi = Array.from(hariTransportasi.values()).reduce(
      (sum, entry) => sum + entry.tarif * entry.tanggal.size,
      0,
    );

    const summary = {
      totalPertemuan: rows.reduce((sum, r) => sum + r.pertemuanCount, 0),
      totalNominal: rows.reduce((sum, r) => sum + r.total, 0) + totalTransportasi,
      totalTransportasi,
      pengajarCount: rows.length,
      mataKuliahCount: new Set(rows.map((r) => r.mataKuliah.id)).size,
      belumDiaturCount: rows.filter((r) => r.belumDiatur).length,
    };

    return { ...common, canWrite: actor?.role === "KAPRODI", summary, rows };
  }

  /**
   * Berkas Excel memakai data rekap yang sama dengan layar, sehingga filter
   * prodi, mata kuliah, bulan, dan pencarian selalu identik dengan tampilan.
   */
  async exportXlsx(actor: Actor, q: any) {
    const data = await this.rekap(actor, q);

    // Tarif hanya boleh dibaca kaprodi/dekan; pengajar tetap mendapat rekap
    // pribadinya tanpa lembar tarif.
    const canReadRates = actor?.role === "KAPRODI" || actor?.role === "DEKAN";
    const rates: InsentifRateRow[] = canReadRates
      ? (await this.rates(actor, q)).rates
      : [];

    const prodiIds = data.prodis.map((prodi: { id: string }) => prodi.id);
    const kaprodiRows = prodiIds.length
      ? await this.prisma.prodi.findMany({
          where: { id: { in: prodiIds } },
          select: { id: true, kaproci: { select: { nama: true } } },
        })
      : [];
    const kaprodiByProdi = new Map<string, string | null>(
      kaprodiRows.map((prodi) => [prodi.id, prodi.kaproci?.nama || null]),
    );

    const options: InsentifWorkbookOptions = {
      rates,
      filters: {
        prodiId: typeof q?.prodiId === "string" ? q.prodiId : undefined,
        mataKuliahId: typeof q?.mataKuliahId === "string" ? q.mataKuliahId : undefined,
        bulan: typeof q?.bulan === "string" ? q.bulan : undefined,
        pertemuanDari: typeof q?.pertemuanDari === "string" ? Number(q.pertemuanDari) : undefined,
        pertemuanSampai: typeof q?.pertemuanSampai === "string" ? Number(q.pertemuanSampai) : undefined,
        search: typeof q?.search === "string" ? q.search.trim() : undefined,
      },
      kaprodiByProdi,
      printedAt: new Date(),
    };

    const buffer = await buildInsentifWorkbook(data, options);
    return { buffer, filename: insentifFilename(data, options) };
  }
}
