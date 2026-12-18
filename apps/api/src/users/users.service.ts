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

/** Peran utama yang dikenal sistem. */
const VALID_ROLES = ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "INSTRUKTUR"];

/** Tidak ada lagi sub-peran: dosen & asisten adalah data teks, bukan akun. */
const VALID_SUBROLES: string[] = [];

/** Sub-role akun yang boleh dibuat/dikelola koordinator. */
const PROVISIONABLE_SUBROLES: string[] = [];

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

  /** Validasi peran utama. */
  private normalizeRole(role?: any): string {
    const value = role ? String(role) : "INSTRUKTUR";
    if (!VALID_ROLES.includes(value)) {
      throw new BadRequestException(`Peran ${value} tidak dikenal`);
    }
    return value;
  }

  /** Validasi dan rapikan daftar sub-peran. */
  private normalizeSubRoles(subRoles?: any[] | null): string[] {
    if (!Array.isArray(subRoles)) return [];
    const unique = Array.from(new Set(subRoles.map((s) => String(s)).filter(Boolean)));
    const invalid = unique.filter((s) => !VALID_SUBROLES.includes(s));
    if (invalid.length > 0) {
      throw new BadRequestException(`Sub-peran tidak dikenal: ${invalid.join(", ")}`);
    }
    return unique;
  }

  /** Koordinator hanya boleh mengelola akun non-privileged. */
  private assertCoordinatorScope(actor: Actor | undefined, targetRole: string | undefined, subRoles?: string[]) {
    if (actor?.role !== "COORDINATOR") return;
    const MANAGEABLE_ROLES = ["INSTRUKTUR"];
    if (targetRole && !MANAGEABLE_ROLES.includes(targetRole)) {
      throw new ForbiddenException("Koordinator hanya dapat mengelola akun instruktur");
    }
    if (subRoles?.some((r) => !PROVISIONABLE_SUBROLES.includes(r))) {
      throw new ForbiddenException("Sub-role tersebut tidak dapat diberikan oleh koordinator");
    }
  }

  async findAll(q?: {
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
    if (q?.role) where.role = q.role;
    if (q?.status) where.status = q.status;
    if (q?.prodiId) where.prodiId = q.prodiId;
    // Kelompok pengguna: "TETAP" atau "PER_PERIODE". Tersedia juga alias
    // "kelompok" yang dipakai antarmuka admin.
    const scopeDiminta =
      q?.scope === "PER_PERIODE" || q?.scope === "TETAP"
        ? q.scope
        : (() => {
            const nilai = typeof (q as any)?.kelompok === "string" ? String((q as any).kelompok).toUpperCase() : "";
            return nilai === "PER_PERIODE" || nilai === "TETAP" ? nilai : undefined;
          })();
    if (scopeDiminta) where.scope = scopeDiminta;

    const and: any[] = [];
    if (q?.search) {
      and.push({
        OR: [
          { nama: { contains: q.search, mode: "insensitive" } },
          { email: { contains: q.search, mode: "insensitive" } },
          { nim: { contains: q.search, mode: "insensitive" } },
        ],
      });
    }
    // Filter periode hanya menyaring akun per-periode; akun tetap tidak ikut
    // tersaring agar tetap terlihat pada semua periode.
    if (q?.periodeId) {
      and.push({
        OR: [{ scope: "PER_PERIODE", periodeId: q.periodeId }, { scope: "TETAP" }],
      });
    }
    if (and.length > 0) where.AND = and;

    const rows = await this.prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return rows.map((u) => this.withPeriodeStatus(u));
  }

  /** Ringkasan status periode untuk akun per-periode yang dikirim ke klien. */
  private withPeriodeStatus<T extends { scope: string; periode?: any }>(user: T) {
    const periodeAktif =
      user.scope === "PER_PERIODE" && user.periode
        ? periodeBerjalan({
            status: user.periode.status,
            tanggalSelesai: user.periode.tanggalSelesai,
          })
        : null;
    return { ...user, periodeAktif };
  }

  /**
   * Daftar dosen pengampu yang dihimpun dari data teks `MataKuliah.dosenNama`.
   * Dosen bukan akun pengguna sehingga tidak punya email/status akun; data yang
   * dikembalikan berupa nama, prodi, mata kuliah yang diampu, dan daftar asisten.
   * Kaprodi otomatis dibatasi ke mata kuliah prodinya.
   */
  async findDosen(q: { periodeId?: string } = {}, actor?: Actor) {
    const scopeProdiId = actor?.role === "KAPRODI" ? actor.prodiId : null;
    if (actor?.role === "KAPRODI" && !scopeProdiId) {
      throw new ForbiddenException("Akun kaprodi belum terhubung dengan prodi");
    }

    const courses = await this.prisma.mataKuliah.findMany({
      where: {
        deletedAt: null,
        dosenNama: { not: null },
        ...(scopeProdiId ? { prodiId: scopeProdiId } : {}),
        ...(q.periodeId ? { periodeId: q.periodeId } : {}),
      },
      select: {
        id: true,
        kode: true,
        nama: true,
        sks: true,
        semester: true,
        status: true,
        dosenNama: true,
        asistenNama: true,
        prodiId: true,
        prodi: { select: { id: true, kode: true, nama: true } },
        periode: { select: { id: true, nama: true } },
      },
      orderBy: { kode: "asc" },
    });

    type ProdiRef = { id: string; kode: string; nama: string };
    type DosenCourse = (typeof courses)[number] & { dosenNama: string };
    type DosenAgg = {
      id: string;
      nama: string;
      prodiMap: Map<string, ProdiRef>;
      mataKuliah: DosenCourse[];
      asistenSet: Set<string>;
    };

    const grouped = new Map<string, DosenAgg>();
    for (const course of courses) {
      const nama = String(course.dosenNama || "").trim();
      if (!nama) continue;
      let row = grouped.get(nama);
      if (!row) {
        row = {
          id: nama,
          nama,
          prodiMap: new Map<string, ProdiRef>(),
          mataKuliah: [],
          asistenSet: new Set<string>(),
        };
        grouped.set(nama, row);
      }
      row.mataKuliah.push({ ...course, dosenNama: nama });
      if (course.prodi) row.prodiMap.set(course.prodi.id, course.prodi);
      for (const asisten of course.asistenNama || []) {
        const namaAsisten = String(asisten || "").trim();
        if (namaAsisten) row.asistenSet.add(namaAsisten);
      }
    }

    const items = [...grouped.values()]
      .map((row) => {
        const prodiList = [...row.prodiMap.values()].sort((a, b) => a.nama.localeCompare(b.nama));
        const asistenList = [...row.asistenSet].sort((a, b) => a.localeCompare(b));
        return {
          id: row.id,
          nama: row.nama,
          prodiList,
          mataKuliah: row.mataKuliah,
          asistenList,
          totalSks: row.mataKuliah.reduce((total, c) => total + (c.sks || 0), 0),
        };
      })
      .sort((a, b) => a.nama.localeCompare(b.nama));

    const scopeProdi = scopeProdiId
      ? await this.prisma.prodi.findUnique({
          where: { id: scopeProdiId },
          select: { id: true, kode: true, nama: true },
        })
      : null;

    return { items, scope: { prodi: scopeProdi } };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, nama: true, email: true, nim: true, role: true, subRoles: true, scope: true, status: true, periodeId: true, periodeNonaktifAt: true, periode: { select: PERIODE_SUMMARY.select } },
    });
    return user ? this.withPeriodeStatus(user) : null;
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
    const role = this.normalizeRole(data.role) as any;
    const subRoles = this.normalizeSubRoles(data.subRoles) as any;
    this.assertCoordinatorScope(actor, role, subRoles);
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
        subRoles,
        scope: scopeFromRole(role) as UserScopeValue,
        periodeId,
      },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "CREATE_USER", objectType: "User", objectId: user.id, newValue: user });
    return this.withPeriodeStatus(user);
  }

  async update(
    id: string,
    data: {
      nama?: string;
      email?: string;
      nim?: string | null;
      role?: any;
      subRoles?: any[];
      status?: any;
      periodeId?: string | null;
    },
    actor?: Actor,
  ) {
    const before = await this.prisma.user.findUnique({
      where: { id },
      include: { periode: true },
    });
    if (!before) throw new NotFoundException("Akun tidak ditemukan");

    const role = data.role !== undefined ? this.normalizeRole(data.role) : before.role;
    const subRoles = data.subRoles !== undefined ? this.normalizeSubRoles(data.subRoles) : undefined;
    this.assertCoordinatorScope(actor, before.role, subRoles);
    if (actor?.role === "COORDINATOR" && role !== before.role) {
      throw new ForbiddenException("Koordinator tidak dapat mengubah role akun");
    }

    const peranDiubah = role !== before.role;
    const periodeDiubah =
      data.periodeId !== undefined && (data.periodeId || null) !== (before.periodeId || null);

    // Periode hanya disetel bila perannya per-periode; bila peran berpindah ke
    // kelompok tetap, periode dibersihkan. Bila periode tidak berubah, tetap
    // dipertahankan agar edit data akun yang periodenya sudah berakhir tidak
    // gagal dan status otomatisnya tidak hilang.
    let periodeId: string | null = null;
    let periodeFinal: { id: string; nama: string; status: string; tanggalSelesai: Date | null } | null = null;
    if (isPerPeriodeRole(role)) {
      if (periodeDiubah || peranDiubah || !before.periodeId) {
        periodeFinal = await this.assertPeriodeUsable(
          data.periodeId !== undefined ? data.periodeId : before.periodeId,
        );
      } else {
        periodeFinal = before.periode
          ? {
              id: before.periode.id,
              nama: before.periode.nama,
              status: before.periode.status,
              tanggalSelesai: before.periode.tanggalSelesai,
            }
          : await this.prisma.periode.findUnique({ where: { id: before.periodeId } });
      }
      if (!periodeFinal) throw new NotFoundException("Periode tidak ditemukan");
      periodeId = periodeFinal.id;
    }

    const periodeFinalBerjalan = !isPerPeriodeRole(role)
      ? true
      : !!periodeFinal &&
        periodeBerjalan({
          status: periodeFinal.status,
          tanggalSelesai: periodeFinal.tanggalSelesai,
        });

    if (data.status === "ACTIVE" && isPerPeriodeRole(role) && !periodeFinalBerjalan) {
      throw new BadRequestException(
        `Periode ${periodeFinal?.nama || ""} sudah berakhir. Pilih periode yang masih berjalan.`,
      );
    }

    // Akun yang sempat nonaktif otomatis aktif kembali bila periodenya kini
    // berjalan (mis. dipindahkan ke periode lain) atau perannya menjadi tetap.
    const wasAutoInactive = before.periodeNonaktifAt !== null;
    const aktifKembaliOtomatis =
      wasAutoInactive &&
      periodeFinalBerjalan &&
      (data.status === undefined || data.status === "ACTIVE");
    const status = aktifKembaliOtomatis ? "ACTIVE" : data.status;
    const periodeNonaktifAt = aktifKembaliOtomatis
      ? null
      : data.status === "INACTIVE"
        ? null
        : undefined;

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        nama: data.nama,
        email: data.email,
        nim: data.nim,
        role: role as any,
        subRoles: subRoles as any,
        status,
        scope: scopeFromRole(role) as UserScopeValue,
        periodeId,
        ...(periodeNonaktifAt !== undefined ? { periodeNonaktifAt } : {}),
      },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "UPDATE_USER", objectType: "User", objectId: id, oldValue: { role: before.role, scope: before.scope, status: before.status, periodeId: before.periodeId }, newValue: { role: user.role, scope: user.scope, status: user.status, periodeId: user.periodeId } });
    return { ...this.withPeriodeStatus(user), peranDiubah, periodeId };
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
    if (!before) throw new NotFoundException("Akun tidak ditemukan");
    this.assertCoordinatorScope(actor, before.role);
    // Nonaktifkan manual: akun tetap tersimpan dan terlihat di daftar agar
    // dapat diaktifkan kembali. Penanda nonaktif otomatis dibersihkan supaya
    // rekonsiliasi periode tidak mengaktifkannya di luar kehendak admin.
    const user = await this.prisma.user.update({
      where: { id },
      data: { status: "INACTIVE", periodeNonaktifAt: null },
      select: USER_SELECT,
    });
    if (actor?.id) await this.audit.log({ actorId: actor.id, action: "DEACTIVATE_USER", objectType: "User", objectId: id, oldValue: { status: before.status }, newValue: { status: user.status } });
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
            role: (r.role as any) || "INSTRUKTUR",
            subRoles: [],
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
