import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import { isPeriodeAkunAktif } from "../common/user-scope";

export interface SessionUser {
  id: string;
  nama: string;
  email: string;
  role: string;
  subRoles: string[];
  scope?: "TETAP" | "PER_PERIODE";
  periode?: {
    id: string;
    nama: string;
    kode: string;
    status: string;
    isCurrent: boolean;
    tanggalSelesai: Date | null;
  } | null;
  prodiId?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  private toSessionUser(user: {
    id: string;
    nama: string;
    email: string;
    role: string;
    subRoles: string[];
    prodiId?: string | null;
    scope?: string | null;
    periode?: any;
  }): SessionUser {
    return {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      subRoles: user.subRoles,
      scope: (user.scope as "TETAP" | "PER_PERIODE") || "TETAP",
      periode: user.periode
        ? {
            id: user.periode.id,
            nama: user.periode.nama,
            kode: user.periode.kode,
            status: user.periode.status,
            isCurrent: user.periode.isCurrent,
            tanggalSelesai: user.periode.tanggalSelesai,
          }
        : null,
      prodiId: user.prodiId ?? undefined,
    };
  }

  /**
   * Normalisasi identifier masuk: username pendek (mis. "gilang.ramadhan")
   * diterima tanpa domain, domain labops.local ditambahkan otomatis.
   */
  private normalizeIdentifier(identifier: string) {
    const value = (identifier || "").trim().toLowerCase();
    if (!value) throw new BadRequestException("Username atau email wajib diisi");
    const email = value.includes("@") ? value : `${value}@labops.local`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("Format username atau email tidak valid");
    return email;
  }

  async validateUser(email: string, password: string) {
    const emailAddress = this.normalizeIdentifier(email);
    const user = await this.prisma.user.findUnique({ where: { email: emailAddress }, select: { id: true, nama: true, email: true, passwordHash: true, role: true, subRoles: true, prodiId: true, scope: true, periode: { select: { id: true, nama: true, kode: true, status: true, isCurrent: true, tanggalSelesai: true, deletedAt: true } }, status: true, deletedAt: true } });
    if (!user || user.deletedAt || user.status !== "ACTIVE") throw new UnauthorizedException("Email atau kata sandi salah");
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException("Email atau kata sandi salah");
    // Akun per-periode (instruktur/asisten dosen) otomatis tidak dapat masuk
    // begitu periodenya berakhir, tanpa menunggu sinkronisasi berikutnya.
    if (!isPeriodeAkunAktif(user)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { status: "INACTIVE", periodeNonaktifAt: new Date() },
      });
      throw new UnauthorizedException("Periode akun Anda telah berakhir. Hubungi admin sistem.");
    }
    return user;
  }

  async login(email: string, password: string) {
    const user = await this.validateUser(email, password);
    const payload = { sub: user.id, email: user.email, role: user.role, subRoles: user.subRoles, nama: user.nama, prodiId: user.prodiId };
    const accessToken = this.jwt.sign(payload, { expiresIn: "15m" });
    const refreshToken = this.jwt.sign(payload, {
      secret: this.config.get<string>("JWT_REFRESH_SECRET") || process.env.JWT_REFRESH_SECRET,
      expiresIn: "7d",
    });
    return { accessToken, refreshToken, user: this.toSessionUser(user) };
  }

  /** Data pengguna selalu diambil dari database, bukan dari klaim token. */
  async me(userId: string): Promise<SessionUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        nama: true,
        email: true,
        role: true,
        subRoles: true,
        prodiId: true,
        scope: true,
        periode: { select: { id: true, nama: true, kode: true, status: true, isCurrent: true, tanggalSelesai: true, deletedAt: true } },
        status: true,
        deletedAt: true,
      },
    });
    if (!user || user.deletedAt || user.status !== "ACTIVE") throw new UnauthorizedException("Akun tidak aktif");
    if (!isPeriodeAkunAktif(user)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { status: "INACTIVE", periodeNonaktifAt: new Date() },
      });
      throw new UnauthorizedException("Periode akun Anda telah berakhir. Hubungi admin sistem.");
    }
    return this.toSessionUser(user);
  }

  async refreshUser(userId: string) {
    const user = await this.me(userId);
    return this.jwt.sign(
      { sub: user.id, email: user.email, role: user.role, subRoles: user.subRoles, nama: user.nama, prodiId: user.prodiId },
      { expiresIn: "15m" },
    );
  }

  /** Data lengkap untuk halaman profil pengguna yang sedang masuk. */
  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        nama: true,
        email: true,
        nim: true,
        role: true,
        subRoles: true,
        status: true,
        createdAt: true,
        prodi: { select: { id: true, nama: true } },
      },
    });
    if (!user) throw new UnauthorizedException("Akun tidak ditemukan");
    return user;
  }

  /** Ubah nama tampilan dan username/email akun sendiri. */
  async updateProfile(userId: string, data: { nama?: string; email?: string }) {
    const before = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { nama: true, email: true },
    });
    if (!before) throw new UnauthorizedException("Akun tidak ditemukan");

    const patch: { nama?: string; email?: string } = {};
    if (typeof data?.nama === "string") {
      const nama = data.nama.trim();
      if (nama.length < 2) throw new BadRequestException("Nama minimal 2 karakter");
      if (nama !== before.nama) patch.nama = nama;
    }
    if (typeof data?.email === "string") {
      const email = this.normalizeIdentifier(data.email);
      if (email !== before.email) {
        const exists = await this.prisma.user.findUnique({ where: { email } });
        if (exists) throw new BadRequestException("Username atau email sudah dipakai akun lain");
        patch.email = email;
      }
    }
    if (Object.keys(patch).length === 0) throw new BadRequestException("Tidak ada perubahan yang disimpan");

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: patch,
      select: { id: true, nama: true, email: true, role: true, subRoles: true, prodiId: true },
    });
    return this.toSessionUser(user);
  }

  /** Ubah kata sandi akun sendiri; sandi lama harus dikonfirmasi. */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) throw new UnauthorizedException("Akun tidak ditemukan");
    const ok = await bcrypt.compare(currentPassword || "", user.passwordHash);
    if (!ok) throw new BadRequestException("Kata sandi saat ini salah");
    if (!newPassword || newPassword.length < 6) throw new BadRequestException("Kata sandi baru minimal 6 karakter");
    if (newPassword === currentPassword) throw new BadRequestException("Kata sandi baru harus berbeda dari kata sandi lama");
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, 10) },
    });
    return { ok: true };
  }
}
