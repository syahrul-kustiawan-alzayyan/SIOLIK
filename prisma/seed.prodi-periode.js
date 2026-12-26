const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");

const prisma = new PrismaClient();

async function main() {
  const bcrypt = require("bcrypt");

  // 1. Buat prodi
  const prodiTIF = await prisma.prodi.upsert({
    where: { kode: "TIF" },
    update: { nama: "Teknik Informatika", status: "AKTIF" },
    create: { kode: "TIF", nama: "Teknik Informatika", status: "AKTIF" },
  });

  const prodiSI = await prisma.prodi.upsert({
    where: { kode: "SIS" },
    update: { nama: "Sistem Informasi", status: "AKTIF" },
    create: { kode: "SIS", nama: "Sistem Informasi", status: "AKTIF" },
  });

  console.log("Prodi:", prodiTIF.nama, prodiSI.nama);

  // 2. Buat periode
  const periodeGanjil = await prisma.periode.upsert({
    where: { kode: "202627-GANJIL" },
    update: {
      nama: "2026/2027 Ganjil",
      tanggalMulai: new Date("2026-09-01"),
      tanggalSelesai: new Date("2027-01-31"),
      status: "AKTIF",
    },
    create: {
      nama: "2026/2027 Ganjil",
      kode: "202627-GANJIL",
      tanggalMulai: new Date("2026-09-01"),
      tanggalSelesai: new Date("2027-01-31"),
      status: "AKTIF",
    },
  });

  const periodeGenap = await prisma.periode.upsert({
    where: { kode: "202627-GENAP" },
    update: {
      nama: "2026/2027 Genap",
      tanggalMulai: new Date("2027-02-01"),
      tanggalSelesai: new Date("2027-07-31"),
      status: "AKTIF",
    },
    create: {
      nama: "2026/2027 Genap",
      kode: "202627-GENAP",
      tanggalMulai: new Date("2027-02-01"),
      tanggalSelesai: new Date("2027-07-31"),
      status: "AKTIF",
    },
  });

  console.log("Periode:", periodeGanjil.nama, periodeGenap.nama);

  // 3. Buat akun kaprodi untuk setiap prodi
  const hashTIF = await bcrypt.hash("kaprodi123", 10);
  const kaprodiTIF = await prisma.user.upsert({
    where: { email: "kaprodi-tif@labops.local" },
    update: { nama: "Kaprodi Teknik Informatika", role: "KAPRODI", prodiId: prodiTIF.id, status: "ACTIVE", deletedAt: null },
    create: { nama: "Kaprodi Teknik Informatika", email: "kaprodi-tif@labops.local", passwordHash: hashTIF, role: "KAPRODI", prodiId: prodiTIF.id, status: "ACTIVE" },
  });

  const hashSI = await bcrypt.hash("kaprodi123", 10);
  const kaprodiSI = await prisma.user.upsert({
    where: { email: "kaprodi-sis@labops.local" },
    update: { nama: "Kaprodi Sistem Informasi", role: "KAPRODI", prodiId: prodiSI.id, status: "ACTIVE", deletedAt: null },
    create: { nama: "Kaprodi Sistem Informasi", email: "kaprodi-sis@labops.local", passwordHash: hashSI, role: "KAPRODI", prodiId: prodiSI.id, status: "ACTIVE" },
  });

  console.log("Kaprodi TIF:", kaprodiTIF.nama, kaprodiTIF.prodiId);
  console.log("Kaprodi SIS:", kaprodiSI.nama, kaprodiSI.prodiId);

  // 5. Hubungkan data yang ter-scope periode ke periode aktif.
  //    seed_full.js membuat jadwal, mata kuliah, lab, inventaris, dan pengguna
  //    sebelum periode akademik ada, sehingga periodeId-nya kosong dan data
  //    tidak muncul saat halaman difilter per periode.
  const periodScoped = [
    ["recruitmentPeriod", "lowongan rekrutmen"],
    ["issue", "kendala"],
    ["schedule", "jadwal"],
    ["mataKuliah", "mata kuliah"],
    ["lab", "lab"],
    ["inventoryItem", "inventaris"],
    ["booking", "peminjaman"],
    ["attendance", "absensi"],
  ];
  for (const [model, label] of periodScoped) {
    const res = await prisma[model].updateMany({
      where: { periodeId: null },
      data: { periodeId: periodeGanjil.id },
    });
    if (res.count > 0) {
      console.log(`Backfill periode ${label}: ${res.count} -> ${periodeGanjil.nama}`);
    }
  }
  // Pengguna hanya yang terikat periode (instruktur & asisten dosen).
  // Pengguna tetap (admin, koordinator, kaprodi, pimpinan, dosen) memang
  // tidak terikat periode sehingga periodenya memang kosong.
  const resUsers = await prisma.user.updateMany({
    where: { scope: "PER_PERIODE", periodeId: null },
    data: { periodeId: periodeGanjil.id },
  });
  if (resUsers.count > 0) {
    console.log(`Backfill periode pengguna per-periode: ${resUsers.count} -> ${periodeGanjil.nama}`);
  }

  // 4. Petakan prodi tiap jadwal dari seed_data.json.
  //    Data jadwal memakai kode prodi lama (INF/SIS), sedangkan tabel Prodi
  //    memakai kode TIF/SIS.
  const prodiByKode = {
    INF: prodiTIF,
    TIF: prodiTIF,
    SIS: prodiSI,
    SI: prodiSI,
  };
  const seedPath = path.join(__dirname, "seed_data.json");
  if (fs.existsSync(seedPath)) {
    const seed = JSON.parse(fs.readFileSync(seedPath, "utf-8"));
    let scheduleUpdated = 0;
    for (const s of seed.schedules || []) {
      const prodi = prodiByKode[String(s.prodi || "").trim().toUpperCase()];
      if (!prodi) continue;
      const schedules = await prisma.schedule.findMany({
        where: { mataKuliah: s.mataKuliah, kelas: s.kelas, deletedAt: null },
        select: { id: true },
      });
      if (schedules.length === 0) continue;
      const res = await prisma.schedule.updateMany({
        where: { id: { in: schedules.map((r) => r.id) } },
        data: { prodiId: prodi.id, periodeId: periodeGanjil.id },
      });
      scheduleUpdated += res.count;
    }
    console.log(`Prodi jadwal dipetakan: ${scheduleUpdated}`);

    // Mata kuliah mengikuti prodi jadwal-jadwalnya.
    const courses = await prisma.mataKuliah.findMany({ where: { deletedAt: null }, select: { id: true } });
    let courseUpdated = 0;
    for (const course of courses) {
      const first = await prisma.schedule.findFirst({
        where: { mataKuliahId: course.id, prodiId: { not: null }, deletedAt: null },
        select: { prodiId: true },
      });
      if (!first) continue;
      await prisma.mataKuliah.update({ where: { id: course.id }, data: { prodiId: first.prodiId } });
      courseUpdated += 1;
    }
    console.log(`Prodi mata kuliah dipetakan: ${courseUpdated}`);
  }

  // 5. Set kaprodi di prodi
  await prisma.prodi.update({
    where: { id: prodiTIF.id },
    data: { kaprodiId: kaprodiTIF.id },
  });
  await prisma.prodi.update({
    where: { id: prodiSI.id },
    data: { kaprodiId: kaprodiSI.id },
  });

  console.log("Seed selesai.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
