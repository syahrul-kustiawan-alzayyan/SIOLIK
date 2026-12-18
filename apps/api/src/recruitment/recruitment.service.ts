import { Injectable, BadRequestException, NotFoundException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { scopeFromRole, isPerPeriodeRole, periodeBerjalan } from "../common/user-scope";

function positionLabel(tipe: string) {
  return tipe === "INSTRUKTUR" ? "Instruktur" : "Asisten Dosen";
}

const APPLICATION_STATUSES = ["PROSES", "DITERIMA", "DITOLAK"] as const;
type AppStatusValue = (typeof APPLICATION_STATUSES)[number];
const APPLICATION_STATUS_LABEL: Record<AppStatusValue, string> = {
  PROSES: "Proses",
  DITERIMA: "Diterima",
  DITOLAK: "Ditolak",
};

@Injectable()
export class RecruitmentService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notif: NotificationsService) {}

  // Periods
  findPeriods(status?: string, periodeId?: string) {
    const where: any = {};
    if (status) where.status = status;
    if (periodeId) where.periodeId = periodeId;
    return this.prisma.recruitmentPeriod.findMany({ where, orderBy: { createdAt: "desc" }, include: { _count: { select: { applications: true } } } });
  }

  /** Periode yang masih dibuka dan belum lewat tenggat, untuk halaman informasi publik. */
  findOpenPeriods() {
    const now = new Date();
    return this.prisma.recruitmentPeriod.findMany({
      where: { status: "DIBUKA", tenggat: { gte: now } },
      orderBy: { tenggat: "asc" },
      select: {
        id: true,
        posisi: true,
        tipe: true,
        mataKuliah: true,
        kuota: true,
        persyaratan: true,
        tenggat: true,
        _count: { select: { applications: true } },
      },
    });
  }

  findPeriod(id: string) {
    return this.prisma.recruitmentPeriod.findUnique({ where: { id }, include: { applications: { include: { pelamar: { select: { nama: true, email: true } } } } } });
  }

  async createPeriod(data: any, actorId: string) {
    const tipe = data.tipe === "INSTRUKTUR" ? "INSTRUKTUR" : "ASISTEN_DOSEN";
    const periodeId = data.periodeId || (await this.currentPeriodeId());
    const period = await this.prisma.recruitmentPeriod.create({
      data: {
        posisi: positionLabel(tipe),
        tipe,
        mataKuliah: data.mataKuliah,
        kuota: Number(data.kuota),
        persyaratan: data.persyaratan,
        tenggat: new Date(data.tenggat),
        status: "DIBUKA",
        periodeId,
      },
    });
    await this.audit.log({ actorId, action: "CREATE_RECRUITMENT_PERIOD", objectType: "RecruitmentPeriod", objectId: period.id, newValue: period });
    return period;
  }

  /** ID periode akademik yang sedang aktif, dipakai sebagai default rekrutmen baru. */
  private async currentPeriodeId(): Promise<string | null> {
    const current = await this.prisma.periode.findFirst({ where: { isCurrent: true, deletedAt: null }, select: { id: true } });
    return current?.id ?? null;
  }

  async updatePeriod(id: string, data: any, actorId: string) {
    const before = await this.prisma.recruitmentPeriod.findUnique({ where: { id } });
    if (!before) throw new NotFoundException("Periode tidak ditemukan");
    const tipe = data.tipe ? (data.tipe === "INSTRUKTUR" ? "INSTRUKTUR" : "ASISTEN_DOSEN") : undefined;
    const period = await this.prisma.recruitmentPeriod.update({
      where: { id },
      data: {
        posisi: tipe ? positionLabel(tipe) : undefined,
        tipe,
        mataKuliah: data.mataKuliah,
        kuota: data.kuota ? Number(data.kuota) : undefined,
        persyaratan: data.persyaratan,
        tenggat: data.tenggat ? new Date(data.tenggat) : undefined,
        status: data.status,
        periodeId: data.periodeId === undefined ? undefined : data.periodeId,
      },
    });
    await this.audit.log({ actorId, action: "UPDATE_RECRUITMENT_PERIOD", objectType: "RecruitmentPeriod", objectId: id, oldValue: before, newValue: period });
    return period;
  }

  async closePeriod(id: string, actorId: string) {
    return this.updatePeriod(id, { status: "DITUTUP" }, actorId);
  }

  // Applications
  async apply(data: any, pelamarId: string) {
    const period = await this.prisma.recruitmentPeriod.findUnique({ where: { id: data.periodId } });
    if (!period) throw new NotFoundException("Periode tidak ditemukan");
    if (period.status !== "DIBUKA") throw new BadRequestException("Periode rekrutmen sudah ditutup");
    if (new Date() > period.tenggat) throw new BadRequestException("Tenggat lamaran sudah lewat");
    const existing = await this.prisma.application.findFirst({ where: { periodId: data.periodId, pelamarId } });
    if (existing) throw new BadRequestException("Anda sudah melamar pada periode ini");
    const app = await this.prisma.application.create({
      data: {
        periodId: data.periodId,
        pelamarId,
        mataKuliahDilamar: data.mataKuliahDilamar,
        motivasi: data.motivasi,
        nilai: data.nilai ? Number(data.nilai) : null,
        ketersediaan: data.ketersediaan,
        cvUrl: data.cvUrl,
        transkripUrl: data.transkripUrl,
        status: "PROSES",
      },
    });
    await this.audit.log({ actorId: pelamarId, action: "APPLY_RECRUITMENT", objectType: "Application", objectId: app.id, newValue: app });
    const coords = await this.prisma.user.findMany({ where: { role: { in: ["COORDINATOR", "ADMIN_SYSTEM"] }, status: "ACTIVE", deletedAt: null } });
    for (const c of coords) await this.notif.create(c.id, "LAMARAN_BARU", `Lamaran baru untuk ${period.posisi}`);
    return app;
  }

  findApplications(q: { periodId?: string; status?: string; periodeId?: string }) {
    const where: any = { deletedAt: null };
    if (q.periodId) where.periodId = q.periodId;
    if (q.status) where.status = q.status;
    if (q.periodeId) where.period = { periodeId: q.periodeId };
    return this.prisma.application.findMany({
      where,
      include: { pelamar: { select: { nama: true, email: true } }, period: { select: { posisi: true, mataKuliah: true, periodeId: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Lamaran dari halaman informasi publik (tanpa akun kampus).
   * Semua berkas wajib diunggah dan pernyataan kebenaran data wajib dicentang.
   */
  async applyPublic(data: any) {
    const period = await this.prisma.recruitmentPeriod.findUnique({ where: { id: data.periodId } });
    if (!period) throw new NotFoundException("Periode rekrutmen tidak ditemukan");
    if (period.status !== "DIBUKA") throw new BadRequestException("Periode rekrutmen sudah ditutup");
    if (new Date() > period.tenggat) throw new BadRequestException("Tenggat lamaran sudah lewat");

    const tipe = period.tipe;
    const namaLengkap = String(data.namaLengkap || "").trim();
    const email = String(data.emailKontak || "").trim().toLowerCase();
    const noWhatsapp = String(data.noWhatsapp || "").replace(/[^\d+]/g, "");
    const mataKuliahDilamar = period.mataKuliah;
    const nim = data.nim ? String(data.nim).trim() : "";
    const gelar = data.gelar ? String(data.gelar).trim() : "";

    if (!namaLengkap) throw new BadRequestException("Nama lengkap wajib diisi");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("Format email tidak valid");
    if (!/^\+?\d{9,15}$/.test(noWhatsapp)) throw new BadRequestException("Nomor WhatsApp tidak valid");
    if (!mataKuliahDilamar) throw new BadRequestException("Mata kuliah praktikum wajib diisi");
    if (tipe === "ASISTEN_DOSEN" && !nim) throw new BadRequestException("NIM wajib diisi untuk asisten dosen");
    if (tipe === "INSTRUKTUR" && !gelar) throw new BadRequestException("Gelar wajib diisi untuk instruktur");

    const suratLamaranUrl = String(data.suratLamaranUrl || "").trim();
    const cvUrl = String(data.cvUrl || "").trim();
    const transkripUrl = String(data.transkripUrl || "").trim();
    if (!suratLamaranUrl || !cvUrl || !transkripUrl) {
      throw new BadRequestException("Surat lamaran, CV, dan transkrip nilai wajib diunggah");
    }
    if (data.pernyataan !== true) {
      throw new BadRequestException("Anda harus menyetujui pernyataan kebenaran data");
    }

    const existing = await this.prisma.application.findFirst({
      where: { periodId: data.periodId, emailKontak: email, deletedAt: null },
    });
    if (existing) throw new BadRequestException("Email ini sudah melamar pada periode tersebut");

    const app = await this.prisma.application.create({
      data: {
        periodId: data.periodId,
        pelamarId: null,
        tipe,
        namaLengkap,
        emailKontak: email,
        nim: nim || null,
        gelar: gelar || null,
        noWhatsapp,
        mataKuliahDilamar,
        motivasi: data.motivasi ? String(data.motivasi) : null,
        suratLamaranUrl,
        cvUrl,
        transkripUrl,
        pernyataan: true,
        status: "PROSES",
      },
    });

    const coords = await this.prisma.user.findMany({ where: { role: { in: ["COORDINATOR", "ADMIN_SYSTEM"] }, status: "ACTIVE", deletedAt: null } });
    for (const c of coords) await this.notif.create(c.id, "LAMARAN_BARU", `Lamaran publik baru untuk ${period.posisi} — ${namaLengkap}`);
    return { id: app.id, status: app.status, message: "Lamaran berhasil dikirim" };
  }

  findMyApplications(userId: string) {
    return this.prisma.application.findMany({ where: { pelamarId: userId, deletedAt: null }, include: { period: { select: { posisi: true, mataKuliah: true, tenggat: true, status: true } } }, orderBy: { createdAt: "desc" } });
  }

  /** Cek status lamaran publik memakai email atau NIM. Mengembalikan semua lamaran yang cocok. */
  async findPublicApplicationStatus(emailOrNim: string) {
    const key = emailOrNim.trim().toLowerCase();
    if (!key) throw new BadRequestException("Email atau NIM wajib diisi.");
    const apps = await this.prisma.application.findMany({
      where: {
        deletedAt: null,
        OR: [
          { emailKontak: { contains: key, mode: "insensitive" } },
          { nim: { equals: key, mode: "insensitive" } },
        ],
      },
      include: { period: { select: { id: true, posisi: true, mataKuliah: true, tenggat: true, status: true } } },
      orderBy: { createdAt: "desc" },
    });
    return apps.map((a) => ({
      id: a.id,
      status: a.status,
      catatanPenilaian: a.catatanPenilaian,
      posisi: a.period?.posisi,
      mataKuliah: a.period?.mataKuliah,
      tenggat: a.period?.tenggat,
      periodeStatus: a.period?.status,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      namaLengkap: a.namaLengkap,
      emailKontak: a.emailKontak,
      nim: a.nim,
    }));
  }

  async updateStatus(id: string, rawStatus: string, catatan: string | undefined, actorId: string) {
    const app = await this.prisma.application.findUnique({ where: { id }, include: { period: true } });
    if (!app) throw new NotFoundException("Lamaran tidak ditemukan");
    const normalized = String(rawStatus || "").trim().toUpperCase();
    if (!(APPLICATION_STATUSES as readonly string[]).includes(normalized)) {
      throw new BadRequestException(`Status tidak valid. Gunakan: ${APPLICATION_STATUSES.join(", ")}`);
    }
    const status = normalized as AppStatusValue;
    await this.prisma.application.update({ where: { id }, data: { status, catatanPenilaian: catatan } });
    await this.audit.log({ actorId, action: "UPDATE_APPLICATION_STATUS", objectType: "Application", objectId: id, oldValue: { status: app.status }, newValue: { status } });
    if (app.pelamarId) {
      await this.notif.create(app.pelamarId, "LAMARAN_STATUS", `Lamaran Anda berstatus ${APPLICATION_STATUS_LABEL[status].toLowerCase()}`);
    }
    // Terima lamaran: instruktur menjadi akun pengguna; asisten dosen hanya
    // dicatat sebagai data teks pada mata kuliah & jadwal (bukan akun login).
    if (status === "DITERIMA") {
      const tipe = app.tipe ?? app.period.tipe;
      const courseName = app.period?.mataKuliah || app.mataKuliahDilamar;
      const course = courseName
        ? await this.prisma.mataKuliah.findFirst({ where: { nama: courseName, deletedAt: null } })
        : null;

      if (tipe === "INSTRUKTUR") {
        const role = "INSTRUKTUR";
        let userId: string | null = app.pelamarId;

        // Pelamar publik belum punya akun. Buat akun otomatis agar data yang
        // diterima langsung tersambung ke halaman instruktur dan absensi.
        if (!userId && app.emailKontak && app.namaLengkap) {
          const email = String(app.emailKontak).trim().toLowerCase();
          const nama = String(app.namaLengkap).trim();
          const existingUser = await this.prisma.user.findUnique({ where: { email } });
          if (existingUser) {
            userId = existingUser.id;
            if (existingUser.deletedAt) {
              await this.prisma.user.update({
                where: { id: existingUser.id },
                data: { deletedAt: null, status: "ACTIVE" },
              });
            }
          } else {
            const passwordHash = await bcrypt.hash("Labops123", 10);
            const periodeAwal = app.period?.periodeId
              ? await this.prisma.periode.findFirst({
                  where: { id: app.period.periodeId, deletedAt: null },
                  select: { id: true, status: true, tanggalSelesai: true },
                })
              : await this.prisma.periode.findFirst({
                  where: { status: "AKTIF", deletedAt: null },
                  orderBy: [{ isCurrent: "desc" }, { createdAt: "desc" }],
                  select: { id: true, status: true, tanggalSelesai: true },
                });
            const created = await this.prisma.user.create({
              data: {
                nama,
                email,
                passwordHash,
                role: role as any,
                subRoles: [],
                scope: scopeFromRole(role),
                periodeId:
                  isPerPeriodeRole(role) && periodeAwal && periodeBerjalan(periodeAwal)
                    ? periodeAwal.id
                    : null,
              },
            });
            userId = created.id;
            await this.notif.create(userId, "AKUN_DIBUAT", "Akun Anda dibuat otomatis dari hasil rekrutmen. Kata sandi awal: Labops123");
          }
          await this.prisma.application.update({ where: { id }, data: { pelamarId: userId } });
        }

        if (userId) {
          const user = await this.prisma.user.findUnique({ where: { id: userId } });
          if (user) {
            const periodeRekrutmen = app.period?.periodeId ?? user.periodeId ?? null;
            let periodeId: string | null = null;
            if (isPerPeriodeRole(role) && periodeRekrutmen) {
              const periode = await this.prisma.periode.findUnique({ where: { id: periodeRekrutmen } });
              if (periode && periodeBerjalan({ status: periode.status, tanggalSelesai: periode.tanggalSelesai })) {
                periodeId = periode.id;
              }
            }
            await this.prisma.user.update({
              where: { id: userId },
              data: {
                role: role as any,
                subRoles: [],
                scope: scopeFromRole(role),
                periodeId,
              },
            });

            if (course) {
              await this.prisma.mataKuliah.update({
                where: { id: course.id },
                data: { instrukturId: userId },
              });
              const schedules = await this.prisma.schedule.findMany({
                where: { mataKuliahId: course.id, deletedAt: null, status: "AKTIF" },
              });
              for (const s of schedules) {
                if (s.pengampuNama !== user.nama) {
                  await this.prisma.schedule.update({
                    where: { id: s.id },
                    data: { pengampuNama: user.nama },
                  });
                }
              }
            }
          }
        }
      } else if (course) {
        const namaAsisten = String(app.namaLengkap || "").trim();
        if (namaAsisten) {
          if (!course.asistenNama.includes(namaAsisten)) {
            await this.prisma.mataKuliah.update({
              where: { id: course.id },
              data: { asistenNama: { push: namaAsisten } },
            });
          }
          const schedules = await this.prisma.schedule.findMany({
            where: { mataKuliahId: course.id, deletedAt: null, status: "AKTIF" },
          });
          for (const s of schedules) {
            const existing = s.asistenNama || [];
            if (!existing.includes(namaAsisten)) {
              await this.prisma.schedule.update({
                where: { id: s.id },
                data: { asistenNama: { push: namaAsisten } },
              });
            }
          }
        }
      }
    }
    // Kembalikan data terbaru agar pelamarId hasil pembuatan akun ikut terlihat.
    return this.prisma.application.findUnique({ where: { id } });
  }

  async markProcess(id: string, catatan: string | undefined, actorId: string) {
    const app = await this.prisma.application.findUnique({ where: { id } });
    if (!app) throw new NotFoundException("Lamaran tidak ditemukan");
    const updated = await this.prisma.application.update({
      where: { id },
      data: { status: "PROSES", catatanPenilaian: catatan },
    });
    await this.audit.log({
      actorId,
      action: "UPDATE_APPLICATION_STATUS",
      objectType: "Application",
      objectId: id,
      oldValue: { status: app.status },
      newValue: { status: "PROSES" },
    });
    if (app.pelamarId) {
      await this.notif.create(app.pelamarId, "LAMARAN_STATUS", "Lamaran Anda berstatus proses");
    }
    return updated;
  }

  exportCsv(periodId?: string) {
    return this.findApplications(periodId ? { periodId } : {});
  }
}
