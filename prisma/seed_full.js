const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const fs = require("fs");
const prisma = new PrismaClient();

const DAY_NAMES = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];

function slug(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function main() {
  // admin + koordinator (existing)
  const admins = [
    { nama: "Admin Sistem", email: "admin@labops.local", password: "admin123", role: "ADMIN_SYSTEM" },
    { nama: "Koordinator Lab", email: "koordinator@labops.local", password: "koord123", role: "COORDINATOR" },
    { nama: "Dekan", email: "dekan@labops.local", password: "dekan123", role: "DEKAN" },
  ];
  for (const a of admins) {
    const exists = await prisma.user.findUnique({ where: { email: a.email } });
    if (!exists) {
      const passwordHash = await bcrypt.hash(a.password, 10);
      await prisma.user.create({ data: { nama: a.nama, email: a.email, passwordHash, role: a.role, status: "ACTIVE" } });
      console.log("Seeded", a.email);
    }
  }

  const data = JSON.parse(fs.readFileSync("prisma/seed_data.json", "utf-8"));

  // labs
  const labMap = {};
  for (const l of data.labs) {
    const lab = await prisma.lab.upsert({
      where: { kode: l.kode },
      update: { nama: l.nama, lokasi: l.lokasi },
      create: { kode: l.kode, nama: l.nama, kapasitas: l.kapasitas, lokasi: l.lokasi, status: "AKTIF" },
    });
    labMap[l.kode] = lab.id;
    console.log("Lab:", l.kode);
  }

  // Dosen dan asisten dosen bukan akun pengguna: nama dosen disimpan sebagai
  // teks pada Schedule.pengampuNama lalu disalin ke MataKuliah.dosenNama.

  // ---------------------------------------------------------------- cleanup jadwal lama
  // Hapus jadwal dan mata kuliah lama agar data tidak tumpang tindih saat re-seed.
  await prisma.schedule.updateMany({
    where: { deletedAt: null },
    data: { status: "DIBATALKAN", deletedAt: new Date() },
  });
  await prisma.mataKuliah.deleteMany({});
  console.log("Jadwal lama di-soft-delete dan mata kuliah lama dihapus (siap re-seed).");

  // schedules
  let created = 0, skipped = 0;
  for (const s of data.schedules) {
    const labId = labMap[s.labKode];
    if (!labId) { skipped++; continue; }
    const pengampuNama = s.dosen || null;
    // check duplicate: satu mata kuliah hanya boleh punya satu kelas dengan nama sama
    const dup = await prisma.schedule.findFirst({
      where: { mataKuliah: s.mataKuliah, kelas: s.kelas, deletedAt: null },
    });
    if (dup) { skipped++; continue; }
    await prisma.schedule.create({
      data: {
        labId,
        mataKuliah: s.mataKuliah,
        kelas: s.kelas,
        pengampuNama,
        hari: s.hari,
        jamMulai: s.jamMulai,
        jamSelesai: s.jamSelesai,
        tanggalMulai: new Date("2026-09-01"),
        tanggalSelesai: new Date("2027-01-31"),
        semester: "2026/2027 Ganjil",
        jenis: "PRAKTIKUM_RUTIN",
        status: "AKTIF",
      },
    });
    created++;
  }
  console.log("Schedules created:", created, "skipped:", skipped);

  // ---------------------------------------------------------------- inventory
  const inventorySeed = [
    { kategori: "PC", nama: "PC All-in-One", perLab: 20 },
    { kategori: "PERIFERAL", nama: "Monitor 24 inci", perLab: 2 },
    { kategori: "JARINGAN", nama: "Switch 24 Port", perLab: 1 },
    { kategori: "PERANGKAT_PENDUKUNG", nama: "Proyektor", perLab: 1 },
  ];
  let invCount = 0;
  for (const [kode, labId] of Object.entries(labMap)) {
    for (const item of inventorySeed) {
      for (let n = 1; n <= item.perLab; n++) {
        const kodeAset = `INV-${kode}-${item.kategori.slice(0, 3)}-${String(n).padStart(2, "0")}`;
        const exists = await prisma.inventoryItem.findUnique({ where: { kodeAset } });
        if (exists) continue;
        await prisma.inventoryItem.create({
          data: {
            kodeAset,
            nama: `${item.nama} ${n}`,
            kategori: item.kategori,
            labId,
            kondisi: n === item.perLab && item.kategori === "PC" ? "PERLU_PERAWATAN" : "BAIK",
            tanggalPerolehan: new Date("2025-08-15"),
          },
        });
        invCount++;
      }
    }
  }
  console.log("Inventory items:", invCount);

  // ---------------------------------------------------------------- demo bookings
  const today = new Date();
  const dayBase = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const demoBookings = [
    { offset: 2, jamMulai: "13:00", jamSelesai: "15:00", keperluan: "Workshop pemrograman kompetitif", status: "DIAJUKAN" },
    { offset: 3, jamMulai: "09:00", jamSelesai: "11:00", keperluan: "Rapat asisten dosen", status: "DIAJUKAN" },
    { offset: 1, jamMulai: "16:00", jamSelesai: "17:30", keperluan: "Ujian susulan praktikum", status: "DISETUJUI" },
    { offset: -3, jamMulai: "10:00", jamSelesai: "12:00", keperluan: "Pelatihan robotika", status: "SELESAI" },
  ];
  const labIds = Object.values(labMap);
  const adminUser = await prisma.user.findUnique({ where: { email: "admin@labops.local" } });
  for (let i = 0; i < demoBookings.length; i++) {
    const b = demoBookings[i];
    const tanggal = new Date(dayBase);
    tanggal.setUTCDate(tanggal.getUTCDate() + b.offset);
    const exists = await prisma.booking.findFirst({ where: { tanggal, keperluan: b.keperluan } });
    if (exists) continue;
    await prisma.booking.create({
      data: {
        peminjamId: adminUser.id,
        labId: labIds[i % labIds.length],
        tanggal,
        jamMulai: b.jamMulai,
        jamSelesai: b.jamSelesai,
        keperluan: b.keperluan,
        jumlahPeserta: 20,
        status: b.status,
        pemrosesId: b.status === "DIAJUKAN" ? null : adminUser.id,
      },
    });
  }

  // ---------------------------------------------------------------- demo issues
  const demoIssues = [
    { kategori: "PERANGKAT", urgensi: "TINGGI", deskripsi: "PC nomor 12 tidak menyala setelah listrik padam.", status: "BARU" },
    { kategori: "JARINGAN", urgensi: "SEDANG", deskripsi: "Koneksi internet di lab 2 terputus sejak pagi.", status: "DALAM_PENANGANAN" },
    { kategori: "FASILITAS", urgensi: "RENDAH", deskripsi: "AC ruang lab 3 kurang dingin.", status: "SELESAI" },
  ];
  const coordinatorUser = await prisma.user.findUnique({ where: { email: "koordinator@labops.local" } });
  for (let i = 0; i < demoIssues.length; i++) {
    const it = demoIssues[i];
    const nomorTiket = `KDL-DEMO-${String(i + 1).padStart(2, "0")}`;
    const exists = await prisma.issue.findUnique({ where: { nomorTiket } });
    if (exists) continue;
    const due = new Date(dayBase);
    due.setUTCDate(due.getUTCDate() + (it.urgensi === "TINGGI" ? 1 : it.urgensi === "SEDANG" ? 3 : 7));
    const issue = await prisma.issue.create({
      data: {
        nomorTiket,
        // Sistem tidak lagi punya peran mahasiswa: data demo memakai pelapor publik.
        pelaporId: null,
        namaPelapor: "Laporan demo",
        emailPelapor: "demo@labops.local",
        labId: labIds[i % labIds.length],
        kategori: it.kategori,
        urgensi: it.urgensi,
        deskripsi: it.deskripsi,
        status: it.status,
        dueAt: due,
        resolvedAt: it.status === "SELESAI" ? new Date() : null,
      },
    });
    await prisma.issueHistory.create({ data: { issueId: issue.id, status: "BARU", catatan: "Tiket dibuat (data demo)", actorId: coordinatorUser?.id ?? adminUser.id } });
  }

  // ---------------------------------------------------------------- recruitment
  let period = await prisma.recruitmentPeriod.findFirst({ where: { posisi: "Asisten Dosen" } });
  if (!period) {
    const tenggat = new Date(dayBase);
    tenggat.setUTCDate(tenggat.getUTCDate() + 30);
    period = await prisma.recruitmentPeriod.create({
      data: {
        posisi: "Asisten Dosen",
        tipe: "ASISTEN_DOSEN",
        mataKuliah: "Praktikum Basis Data",
        kuota: 6,
        persyaratan: "Percalonan asisten dosen mengikuti ketentuan rekrutmen program studi.",
        tenggat,
        status: "DIBUKA",
      },
    });
  }
  const publicApplicantNames = [
    { nama: "Pelamar Asisten A", email: "pelamar.asisten.a@labops.local" },
    { nama: "Pelamar Asisten B", email: "pelamar.asisten.b@labops.local" },
    { nama: "Pelamar Asisten C", email: "pelamar.asisten.c@labops.local" },
    { nama: "Pelamar Asisten D", email: "pelamar.asisten.d@labops.local" },
  ];
  for (let i = 0; i < publicApplicantNames.length; i++) {
    const applicant = publicApplicantNames[i];
    const exists = await prisma.application.findFirst({ where: { periodId: period.id, emailKontak: applicant.email } });
    if (exists) continue;
    await prisma.application.create({
      data: {
        periodId: period.id,
        pelamarId: null,
        namaLengkap: applicant.nama,
        emailKontak: applicant.email,
        tipe: "ASISTEN_DOSEN",
        mataKuliahDilamar: period.mataKuliah,
        motivasi: "Ingin membantu jalannya praktikum dan memperdalam materi.",
        nilai: 3.2 + i * 0.1,
        status: "PROSES",
      },
    });
  }

  const instrukturPeriod = await prisma.recruitmentPeriod.findFirst({ where: { tipe: "INSTRUKTUR" } });
  if (!instrukturPeriod) {
    const tenggat = new Date(dayBase);
    tenggat.setUTCDate(tenggat.getUTCDate() + 21);
    await prisma.recruitmentPeriod.create({
      data: {
        posisi: "Instruktur",
        tipe: "INSTRUKTUR",
        mataKuliah: "Praktikum Pemrograman Web",
        kuota: 2,
        persyaratan: "Lulusan S1 Ilmu Komputer/Informatika, menguasai pengembangan web.",
        tenggat,
        status: "DIBUKA",
      },
    });
  }

  console.log("Demo data: inventaris, peminjaman, kendala, rekrutmen");
  console.log("Done. Admin: admin123 | Koord: koord123 | Instruktur: instruktur123 | Kaprodi: kaprodi123");
}

main().then(() => prisma.$disconnect()).catch((e) => { console.error(e); prisma.$disconnect(); process.exit(1); });
