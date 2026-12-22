/**
 * Seed data demo kehadiran tim pengajar (instruktur + asisten dosen).
 *
 * Membuat absensi pertemuan 1 sampai 11 untuk setiap jadwal praktikum aktif,
 * lengkap dengan validasi KM dan persetujuan kaprodi agar langsung masuk
 * rekap insentif. Data ditandai "[DEMO-SIOLIK]" sehingga aman dijalankan
 * berulang: data demo lama dihapus lebih dulu, data lain tidak disentuh.
 *
 * Jalankan: node prisma/seed_demo_attendance.js
 */
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const MARKER = "[DEMO-SIOLIK]";
const MEETING_COUNT = 11;
const DAY = 24 * 60 * 60 * 1000;

/**
 * Akun KM kelas. Pada data demo dipakai akun koordinator lab; bila tidak
 * ditemukan, pakai admin/kaprodi.
 */
async function cariValidator() {
  const koordinator = await prisma.user.findFirst({
    where: { email: "koordinator@labops.local", deletedAt: null },
    select: { id: true },
  });
  if (koordinator) return koordinator.id;
  const fallback = await prisma.user.findFirst({
    where: { deletedAt: null, role: { in: ["ADMIN_SYSTEM", "KAPRODI"] } },
    select: { id: true },
  });
  if (!fallback) throw new Error("Tidak ada akun yang dapat dipakai sebagai validator KM");
  return fallback.id;
}

/** JS: Minggu = 0, sedangkan data jadwal: Senin = 1 ... Minggu = 7. */
function hariKe(date) {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

/** Kemunculan pertama hari tertentu pada/atau setelah tanggal acuan. */
function kemunculanPertama(mulai, hari) {
  const selisih = (hari - hariKe(mulai) + 7) % 7;
  return new Date(mulai.getTime() + selisih * DAY);
}

function tambahHari(date, jumlah) {
  return new Date(date.getTime() + jumlah * DAY);
}

async function main() {
  const validatorId = await cariValidator();
  const kaprodiList = await prisma.user.findMany({
    where: { role: "KAPRODI", deletedAt: null, prodiId: { not: null } },
    select: { id: true, prodiId: true },
  });
  const kaprodiByProdi = new Map(kaprodiList.map((u) => [u.prodiId, u.id]));

  const schedules = await prisma.schedule.findMany({
    where: {
      deletedAt: null,
      status: "AKTIF",
      mataKuliahId: { not: null },
      periodeId: { not: null },
      prodiId: { not: null },
    },
    select: {
      id: true,
      labId: true,
      mataKuliah: true,
      kelas: true,
      hari: true,
      tanggalMulai: true,
      tanggalSelesai: true,
      periodeId: true,
      prodiId: true,
      course: { select: { kode: true, instrukturId: true, asistenNama: true } },
    },
    orderBy: [{ prodiId: "asc" }, { mataKuliah: "asc" }, { kelas: "asc" }],
  });

  const dihapus = await prisma.attendance.deleteMany({
    where: { materi: { contains: MARKER } },
  });

  const data = [];
  let jadwalTerpakai = 0;
  const perProdi = new Map();

  for (const sesi of schedules) {
    const kode = sesi.course?.kode || sesi.mataKuliah;
    // Tim pengajar: instruktur (akun pengguna, userId) + asisten dosen
    // (nama teks di asistenNama, dicatat sebagai baris asistenNama).
    const tim = [];
    if (sesi.course?.instrukturId) tim.push({ key: 'u:' + sesi.course.instrukturId, userId: sesi.course.instrukturId });
    for (const nama of sesi.course?.asistenNama ?? []) {
      tim.push({ key: 'a:' + nama, asistenNama: nama });
    }
    for (const nama of sesi.asistenNama ?? []) {
      tim.push({ key: 'a:' + nama, asistenNama: nama });
    }
    // Deduplicate by key (instruktur by userId, asisten by nama).
    const seen = new Set();
    const uniqueTim = [];
    for (const t of tim) {
      if (seen.has(t.key)) continue;
      seen.add(t.key);
      uniqueTim.push(t);
    }
    if (uniqueTim.length === 0) continue;

    const pertama = kemunculanPertama(sesi.tanggalMulai, sesi.hari);
    const kaprodiId = kaprodiByProdi.get(sesi.prodiId) || validatorId;
    let dibuat = 0;

    for (let pertemuan = 1; pertemuan <= MEETING_COUNT; pertemuan += 1) {
      const tanggal = tambahHari(pertama, (pertemuan - 1) * 7);
      if (tanggal > sesi.tanggalSelesai) break;
      const divalidasiPada = tambahHari(tanggal, 1);
      const disetujuiPada = tambahHari(tanggal, 2);

      for (const t of uniqueTim) {
        const row = {
          sesiId: sesi.id,
          labId: sesi.labId,
          prodiId: sesi.prodiId,
          periodeId: sesi.periodeId,
          tanggal,
          scannedAt: tanggal,
          pertemuanKe: pertemuan,
          materi: `${MARKER} Materi pertemuan ${pertemuan} — ${kode}`,
          status: "HADIR",
          qrTokenScanned: "INSTRUKTUR_SESSION",
          validatedBy: validatorId,
          validatedAt: divalidasiPada,
          kaprodiValidatedBy: kaprodiId,
          kaprodiValidatedAt: disetujuiPada,
          correctionReason: "Data demo SIOLIK",
        };
        if (t.userId) row.userId = t.userId;
        if (t.asistenNama) row.asistenNama = t.asistenNama;
        data.push(row);
        dibuat += 1;
      }
    }

    if (dibuat > 0) {
      jadwalTerpakai += 1;
      perProdi.set(sesi.prodiId, (perProdi.get(sesi.prodiId) || 0) + dibuat);
    }
  }

  let tersimpan = 0;
  const UKURAN_BATCH = 500;
  for (let i = 0; i < data.length; i += UKURAN_BATCH) {
    const hasil = await prisma.attendance.createMany({
      data: data.slice(i, i + UKURAN_BATCH),
      skipDuplicates: true,
    });
    tersimpan += hasil.count;
  }

  console.log(`Data demo lama dihapus: ${dihapus.count}`);
  console.log(`Jadwal terisi: ${jadwalTerpakai} dari ${schedules.length}`);
  for (const [prodiId, jumlah] of perProdi) {
    const prodi = await prisma.prodi.findUnique({ where: { id: prodiId }, select: { kode: true } });
    console.log(`  ${prodi?.kode || prodiId}: ${jumlah} baris`);
  }
  console.log(`Absensi demo dibuat: ${tersimpan} baris (hingga ${MEETING_COUNT} pertemuan per jadwal)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
