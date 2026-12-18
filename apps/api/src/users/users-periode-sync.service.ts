import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import * as cron from "node-cron";
import { PrismaService } from "../prisma/prisma.service";
import { periodeBerjalan, PER_PERIODE_ROLES } from "../common/user-scope";

/**
 * Menjaga agar akun berkelompok PER_PERIODE (instruktur & asisten dosen)
 * otomatis nonaktif ketika periodenya berakhir, dan aktif kembali bila
 * periode diperpanjang atau diaktifkan ulang.
 *
 * Dipicu dari tiga tempat:
 *  1. saat periode diubah status / tanggal / dihapus (periode.service.ts),
 *  2. cron harian (rekonsiliasi menyeluruh), dan
 *  3. sekali saat aplikasi start.
 *
 * Akun yang dinonaktifkan otomatis TIDAK dihapus (deletedAt tetap null)
 * supaya tetap terlihat di daftar pengguna sebagai "nonaktif - periode berakhir".
 */
@Injectable()
export class UsersPeriodeSyncService implements OnModuleInit {
  private readonly logger = new Logger(UsersPeriodeSyncService.name);
  private lastAutoSync = 0;

  constructor(
    private prisma: PrismaService,
  ) {}

  onModuleInit() {
    // Setiap hari 00.20 WIB: rekonsiliasi semua periode.
    cron.schedule(
      "20 0 * * *",
      () => {
        void this.sinkronSemuaPeriode("cron");
      },
      { timezone: "Asia/Jakarta" },
    );
    // Rekonsiliasi sekali saat start agar server yang mati saat periode
    // berganti tetap konsisten.
    void this.sinkronSemuaPeriode("startup");
  }

  /** Rekonsiliasi satu periode (dipanggil setelah periode diubah). */
  async sinkronPeriode(periodeId: string, pemicu = "perubahan-periode") {
    const periode = await this.prisma.periode.findUnique({ where: { id: periodeId } });
    if (!periode) return { nonaktif: 0, aktif: 0 };
    return this.terapkanPeriode(periode, pemicu);
  }

  /**
   * Rekonsiliasi ringan saat daftar pengguna dibuka, dibatasi sekali per
   * beberapa detik agar status akun per-periode selalu sesuai periode
   * berjalan tanpa membebani database pada setiap permintaan.
   */
  async sinkronOtomatis() {
    if (Date.now() - this.lastAutoSync < 5000) return;
    this.lastAutoSync = Date.now();
    await this.sinkronSemuaPeriode("daftar-pengguna");
  }

  /** Rekonsiliasi semua periode yang belum dihapus. */
  async sinkronSemuaPeriode(pemicu = "manual") {
    await this.reconcileScope();
    const periodes = await this.prisma.periode.findMany({ where: { deletedAt: null } });
    let nonaktif = 0;
    let aktif = 0;
    for (const periode of periodes) {
      const hasil = await this.terapkanPeriode(periode, pemicu);
      nonaktif += hasil.nonaktif;
      aktif += hasil.aktif;
    }

    // Akun per-periode yang periodenya sudah dihapus atau tidak lagi berjalan
    // juga harus nonaktif meski periodenya tidak lagi ada pada daftar di atas.
    const masihAktif = await this.prisma.user.findMany({
      where: { scope: "PER_PERIODE", status: "ACTIVE", deletedAt: null },
      select: {
        id: true,
        periodeId: true,
        periode: { select: { status: true, tanggalSelesai: true, deletedAt: true } },
      },
    });
    const yatim = masihAktif.filter(
      (u) =>
        !u.periode ||
        !periodeBerjalan({
          status: u.periode.status,
          tanggalSelesai: u.periode.tanggalSelesai,
          deletedAt: u.periode.deletedAt,
        }),
    );
    // Hindari penghitungan ganda dengan periode yang sudah diproses di atas.
    const idsSudah = new Set(periodes.map((p) => p.id));
    const perluNonaktif = yatim.filter((u) => !u.periodeId || !idsSudah.has(u.periodeId) || !u.periode);
    if (perluNonaktif.length > 0) {
      await this.prisma.user.updateMany({
        where: { id: { in: perluNonaktif.map((u) => u.id) } },
        data: { status: "INACTIVE", periodeNonaktifAt: new Date() },
      });
      nonaktif += perluNonaktif.length;
    }

    if (nonaktif > 0) {
      this.logger.log(
        `${nonaktif} akun instruktur/asisten dinonaktifkan otomatis (periode berakhir) [${pemicu}]`,
      );
    }
    if (aktif > 0) {
      this.logger.log(
        `${aktif} akun instruktur/asisten diaktifkan kembali [${pemicu}]`,
      );
    }
    return { nonaktif, aktif };
  }

  /**
   * Selaraskan kolom scope dengan peran akun. Kolom ini murni turunan dari
   * peran, tetapi akun juga dibuat dari modul lain (mata kuliah, rekrutmen),
   * sehingga perlu diperbaiki berkala agar kelompok pengguna konsisten.
   */
  private async reconcileScope() {
    const [naik, turun] = await Promise.all([
      this.prisma.user.updateMany({
        where: { role: { in: [...PER_PERIODE_ROLES] }, scope: { not: "PER_PERIODE" }, deletedAt: null },
        data: { scope: "PER_PERIODE" },
      }),
      this.prisma.user.updateMany({
        where: { role: { notIn: [...PER_PERIODE_ROLES] }, scope: { not: "TETAP" }, deletedAt: null },
        data: { scope: "TETAP" },
      }),
    ]);
    if (naik.count > 0 || turun.count > 0) {
      this.logger.log(
        `scope diselaraskan: ${naik.count} akun menjadi per-periode, ${turun.count} menjadi tetap`,
      );
    }
  }

  private async terapkanPeriode(
    periode: { id: string; nama: string; status: string; tanggalSelesai: Date | null; deletedAt?: Date | null },
    pemicu: string,
  ) {
    const berjalan = periodeBerjalan({
      status: periode.status,
      tanggalSelesai: periode.tanggalSelesai,
      deletedAt: periode.deletedAt,
    });

    if (!berjalan) {
      // Nonaktifkan akun per-periode yang masih aktif dan belum terhapus.
      const akun = await this.prisma.user.findMany({
        where: { scope: "PER_PERIODE", periodeId: periode.id, status: "ACTIVE", deletedAt: null },
        select: { id: true },
      });
      if (akun.length === 0) return { nonaktif: 0, aktif: 0 };
      await this.prisma.user.updateMany({
        where: { id: { in: akun.map((a) => a.id) } },
        data: { status: "INACTIVE", periodeNonaktifAt: new Date() },
      });
      // Jejak aksi otomatis tidak masuk audit log (butuh aktor manual);
      // buktinya adalah periodeNonaktifAt pada tiap akun.
      this.logger.warn(
        `${akun.length} akun instruktur/asisten dinonaktifkan otomatis: periode ${periode.nama} berakhir [${pemicu}]`,
      );
      return { nonaktif: akun.length, aktif: 0 };
    }

    // Periode berjalan: aktifkan kembali akun yang hanya nonaktif karena
    // periodenya sempat berakhir (penanda periodeNonaktifAt ada).
    const akun = await this.prisma.user.findMany({
      where: {
        scope: "PER_PERIODE",
        periodeId: periode.id,
        status: "INACTIVE",
        deletedAt: null,
        NOT: { periodeNonaktifAt: null },
      },
      select: { id: true },
    });
    if (akun.length === 0) return { nonaktif: 0, aktif: 0 };
    await this.prisma.user.updateMany({
      where: { id: { in: akun.map((a) => a.id) } },
      data: { status: "ACTIVE", periodeNonaktifAt: null },
    });
    this.logger.log(
      `${akun.length} akun instruktur/asisten diaktifkan kembali: periode ${periode.nama} berjalan lagi [${pemicu}]`,
    );
    return { nonaktif: 0, aktif: akun.length };
  }
}