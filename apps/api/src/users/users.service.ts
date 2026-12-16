import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import {
  isPerPeriodeRole,
  scopeFromRole,
  periodeBerjalan,
  PERIODE_SUMMARY,
  type UserScopeValue,
} from "../common/user-scope";

type Actor = { id: string; role: string; prodiId?: string | null };

/** Sub-role akun yang boleh dibuat/dikelola koordinator. */
const PROVISIONABLE_SUBROLES = ["MAHASISWA", "INSTRUKTUR", "ASISTEN_DOSEN"];

/** Kolom pengguna yang dikembalikan ke klien (beserta ringkasan periode). */
const USER_SELECT = {
  id: true,
  nama: true,
  email: true,
  nim: true,
  role: true,
  subRoles: true,
  scope: true,
  status: true,
  periodeId: true,
  periodeNonaktifAt: true,
  prodiId: true,
  createdAt: true,
  periode: { select: PERIODE_SUMMARY.select },
} as const;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** Pastikan periode untuk akun per-periode ada dan masih berjalan. */
  private async assertPeriodeUsable(periodeId?: string | null) {
    if (!periodeId) {
      throw new BadRequestException(
        "Pengguna periode (instruktur/asisten dosen) wajib memilih periode",
      );
    }
    const periode = await this.prisma.periode.findUnique({ where: { id: periodeId } });
    if (!periode || periode.deletedAt) throw new NotFoundException("Periode tidak ditemukan");
    if (!periodeBerjalan({ status: periode.status, tanggalSelesai: periode.tanggalSelesai })) {
      throw new BadRequestException(
        `Periode ${periode.nama} sudah berakhir. Pilih periode yang masih berjalan.`,
      );
    }
    return periode;
  }

  /**
   * Tentukan periodeId final untuk sebuah peran: wajib untuk peran
   * per-periode, dan selalu dikosongkan untuk peran tetap.
   */
  private async resolvePeriodeId(role: string, periodeId?: string | null) {
    if (isPerPeriodeRole(role)) {
      const periode = await this.assertPeriodeUsable(periodeId);
      return periode.id;
    }
    return null;
  }

  /** Koordinator hanya boleh mengelola akun non-privileged. */
  private assertCoordinatorScope(actor: Actor | undefined, targetRole: string | undefined, subRoles?: string[]) {
    if (actor?.role !== "COORDINATOR") return;
    const MANAGEABLE_ROLES = ["USER", "INSTRUKTUR", "ASISTEN_DOSEN"];
    if (targetRole && !MANAGEABLE_ROLES.includes(targetRole)) {
      throw new ForbiddenException("Koordinator hanya dapat mengelola akun mahasiswa, instruktur, atau asisten dosen");
    }
    if (subRoles?.some((r) => !PROVISIONABLE_SUBROLES.includes(r))) {
      throw new ForbiddenException("Sub-role tersebut tidak dapat diberikan oleh koordinator");
    }
  }

  findAll(q?: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
    prodiId?: string;
    periodeId?: string;
    scope?: string;
  }) {
    const page = q?.page || 1;
    const pageSize = Math.min(q?.pageSize || 20, 100);
    const where: any = { deletedAt: null };
    if (q?.search) where.OR = [{ nama: { contains: q.search, mode: "insensitive" } }, { email: { contains: q.search, mode: "insensitive" } }];
    if (q?.role) where.role = q.role;
    if (q?.status) where.status = q.status;
    if (q?.prodiId) where.prodiId = q.prodiId;
    // Kelompok pengguna: "TETAP" atau "PER_PERIODE". Tersedia juga alias
    // "kelompok" yang dipakai antarmuka admin.
    if (q?.scope === "PER_PERIODE" || q?.scope === "TETAP") where.scope = q.scope;
    else if (typeof (q as any)?.kelompok === "string") {
      const nilai = String((q as any).kelompok).toUpperCase();
      if (nilai === "PER_PERIODE" || nilai === "TETAP") where.scope = nilai;
    }
    // Filter periode hanya berlaku untuk akun per-periode; akun tetap tidak
    // ikut tersaring agar tetap terlihat pada semua periode.
    if (q?.periodeId) {
      where.OR = [
        { scope: "PER_PERIODE", periodeId: q.periodeId },
        { scope: "TETAP" },
      ];
    }
    return this.prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
  }

  /**
   * Daftar dosen beserta prodi dan mata kuliah yang diampu.
   *
   * Akun berperan KAPRODI tidak dimasukkan meskipun memiliki sub-peran DOSEN,
   * karena peran utamanya adalah pimpinan program studi. Kaprodi yang membuka
   * halaman ini hanya menerima dosen yang terhubung ke prodinya. Relasi prodi
   * diambil dari dua sumber karena akun dosen lama belum tentu memiliki
   * `prodiId`: prodi akun itu sendiri dan prodi mata kuliah yang diampu.
   */
  async findDosen(actor?: Actor) {
    const scopeProdiId = actor?.role === "KAPRODI" ? actor.prodiId : null;
    if (actor?.role === "KAPRODI" && !scopeProdiId) {
      throw new ForbiddenException("Akun kaprodi belum terhubung dengan prodi");
    }

    const dosen = await this.prisma.user.findMany({
      where: { deletedAt: null, subRoles: { has: "DOSEN" }, role: { not: "KAPRODI" } },
      select: {
        id: true,
        nama: true,
        email: true,
        nim: true,
        role: true,
        subRoles: true,
        status: true,
        prodiId: true,
        createdAt: true,
        prodi: { select: { id: true, kode: true, nama: true } },
        mataKuliahDosen: {
          where: { deletedAt: null },
          select: {
            id: true,
            kode: true,
            nama: true,
            sks: true,
            semester: true,
            status: true,
            prodiId: true,
            prodi: { select: { id: true, kode: true, nama: true } },
            periode: { select: { id: true, nama: true } },
          },
          orderBy: [{ kode: "asc" }],
        },
      },
      orderBy: { nama: "asc" },
    });

    const scoped = scopeProdiId
      ? dosen.filter(
          (d) =>
            d.prodiId === scopeProdiId ||
            d.mataKuliahDosen.some((course) => course.prodiId === scopeProdiId),
        )
      : dosen;

    const items = scoped.map((d) => {
      const prodiMap = new Map<string, { id: string; kode: string; nama: string }>();
      if (d.prodi) prodiMap.set(d.prodi.id, d.prodi);
      for (const course of d.mataKuliahDosen) {
        if (course.prodi) prodiMap.set(course.prodi.id, course.prodi);
      }
      return { ...d, prodiList: [...prodiMap.values()] };
    });

    const scopeProdi = scopeProdiId
      ? await this.prisma.prodi.findUnique({
          where: { id: scopeProdiId },
          select: { id: true, kode: true, nama: true },
        })
      : null;

    return { items, scope: { prodi: scopeProdi } };
  }

  findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, nama: true, email: true, nim: true, role: true, subRoles: true, scope: true, status: true, periodeId: true, periodeNonaktifAt: true, periode: { select: PERIODE_SUMMARY.select } },
    });
  }

  async create(
    data: {
      nama: string;
      email: string;
      nim?: string;
      password: string;
      role?: any;
      subRoles?: any[];
      periodeId?: string | null;
    },
    actor?: Actor,
  ) {
    this.assertCoordinatorScope(actor, data.role, data.subRoles);
    const role = data.role || "USER";
    const periodeId = await this.resolvePeriodeId(role, data.periodeId);
    const exists = await this.prisma.user.findUnique({ where: { email: data.email } });
    if (exists) throw new BadRequestException("Email sudah terdaftar");
    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await this.prisma.user.create({
      data: {
        nama: data.nama,
        email: data.email,
        nim: data.nim || null,
        passwordHash,
        role,
        subRoles: data.subRoles || [],
        scope: scopeFromRole(role) as UserScopeValue,
        periodeId,
      },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "CREATE_USER", objectType: "User", objectId: user.id, newValue: user });
    return user;
  }

  async update(
    id: string,
    data: {
      nama?: string;
      email?: string;
      nim?: string;
      role?: any;
      subRoles?: any[];
      status?: any;
      periodeId?: string | null;
    },
    actor?: Actor,
  ) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException("Akun tidak ditemukan");
    this.assertCoordinatorScope(actor, before.role, data.subRoles);
    if (actor?.role === "COORDINATOR" && data.role && data.role !== before.role) {
      throw new ForbiddenException("Koordinator tidak dapat mengubah role akun");
    }

    const role = (data.role ?? before.role) as string;
    const peranDiubah = data.role !== undefined && data.role !== before.role;
    // Periode hanya disetel bila perannya per-periode; bila peran berpindah ke
    // kelompok tetap, periode dibersihkan.
    const periodeId = isPerPeriodeRole(role)
      ? await this.resolvePeriodeId(role, data.periodeId ?? before.periodeId)
      : null;
    // Mengaktifkan kembali akun yang sempat nonaktif otomatis: penanda dibersihkan.
    const aktifKembali = data.status === "ACTIVE" && before.periodeNonaktifAt !== null;

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        nama: data.nama,
        email: data.email,
        nim: data.nim,
        role: data.role,
        subRoles: data.subRoles,
        status: data.status,
        scope: scopeFromRole(role) as UserScopeValue,
        periodeId,
        ...(aktifKembali ? { periodeNonaktifAt: null } : {}),
      },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "UPDATE_USER", objectType: "User", objectId: id, oldValue: { role: before.role, scope: before.scope, status: before.status, periodeId: before.periodeId }, newValue: { role: user.role, scope: user.scope, status: user.status, periodeId: user.periodeId } });
    return { ...user, peranDiubah, periodeId };
  }

  /**
   * Aktifkan kembali akun nonaktif (dinonaktifkan manual maupun otomatis
   * karena periode berakhir). Untuk akun per-periode, periode harus masih
   * berjalan supaya akun tidak langsung dinonaktifkan lagi oleh rekonsiliasi.
   */
  async activate(id: string, data: { periodeId?: string | null } = {}, actor?: Actor) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException("Akun tidak ditemukan");
    this.assertCoordinatorScope(actor, before.role);
    if (before.deletedAt) {
      throw new BadRequestException("Akun sudah dihapus permanen dan tidak dapat diaktifkan kembali");
    }

    const periodeId = isPerPeriodeRole(before.role)
      ? (await this.resolvePeriodeId(before.role, data.periodeId || before.periodeId))
      : null;

    const user = await this.prisma.user.update({
      where: { id },
      data: { status: "ACTIVE", periodeNonaktifAt: null, periodeId },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "ACTIVATE_USER", objectType: "User", objectId: id, oldValue: { status: before.status }, newValue: { status: "ACTIVE", periodeId } });
    return user;
  }

  async deactivate(id: string, actor?: Actor) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    this.assertCoordinatorScope(actor, before?.role);
    const user = await this.prisma.user.update({ where: { id }, data: { status: "INACTIVE", deletedAt: new Date() } });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "DEACTIVATE_USER", objectType: "User", objectId: id, oldValue: before, newValue: user });
    return { ok: true };
  }

  async resetPassword(id: string, newPassword: string, actor?: Actor) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    this.assertCoordinatorScope(actor, before?.role);
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "RESET_PASSWORD", objectType: "User", objectId: id });
    return { ok: true };
  }

  async importCsv(rows: { nama: string; email: string; password?: string; role?: string; subRoles?: string; periodeId?: string }[], actorId?: string) {
    const results: { row: number; email: string; status: "ok" | "error"; message?: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        await this.create(
          {
            nama: r.nama,
            email: r.email,
            password: r.password || "ChangeMe123",
            role: (r.role as any) || "USER",
            subRoles: r.subRoles ? r.subRoles.split(";").map((s) => s.trim()).filter(Boolean) : [],
            periodeId: r.periodeId || undefined,
          },
          actorId ? { id: actorId, role: "ADMIN_SYSTEM" } : undefined,
        );
        results.push({ row: i + 1, email: r.email, status: "ok" });
      } catch (e: any) {
        results.push({ row: i + 1, email: r.email, status: "error", message: e?.message || "Gagal" });
      }
    }
    return results;
  }
}
