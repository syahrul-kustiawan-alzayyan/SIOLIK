/**
 * Seed data instruktur & asisten dosen per mata kuliah (dari file Excel "Data Instruktur dan Asisten.xlsx").
 *
 * Data diperbarui dari:
 *   Sheet "Daftar Instruktur & Asisten" – dosen pengampu, instruktur, dan asisten per praktikum
 *   Sheet "Data Asisten" – NIM dan no HP asisten
 *
 * Setiap mata kuliah mendapat instruktur (akun) dan asisten (data teks) sesuai data Excel.
 * Schedule milik mata kuliah ikut disinkronkan asistenNama-nya.
 *
 * Hanya instruktur yang merupakan akun pengguna (peran per-periode); asisten dosen
 * disimpan sebagai nama teks pada mata kuliah dan jadwal.
 *
 * Jalankan: node prisma/seed_personel.js
 * (Harus dijalankan setelah seed_full.js + backfill_mata_kuliah.js)
 */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");

process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgresql://labops:labops@localhost:5433/labops?schema=public";

const prisma = new PrismaClient();

function slug(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Normalisasi nama mata kuliah dari jadwal (mis. "Praktikum Sistem Multimedia")
// menjadi kunci yang cocok dengan data personel (mis. "Praktikum Sistem Multimedia - INF")
function normalizeMK(name) {
  return String(name || "")
    .replace(/\s*-\s*(INF|SISFO|TI|SI)\s*$/i, "")
    .replace(/[&]/g, "dan")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// ==================== INSTRUKTUR (dari Excel) ====================
const INSTRUKTUR = [
  { nama: "Gilang Ramadhan, S.Kom", email: "gilang.ramadhan@labops.local", password: "instruktur123" },
  { nama: "Muhamad Rizki, S.Kom", email: "muhamad.rizki@labops.local", password: "instruktur123" },
  { nama: "Syahrul Kustiawan, S.Kom", email: "syahrul.kustiawan@labops.local", password: "instruktur123" },
  { nama: "Ica Asri Lestari, S.Kom.", email: "ica.asri@labops.local", password: "instruktur123" },
  { nama: "Siti Saadah Rahmawati, S.Kom", email: "siti.saadah@labops.local", password: "instruktur123" },
  { nama: "Gelar Panca Ginanjar, S.Kom", email: "gelar.panca@labops.local", password: "instruktur123" },
  { nama: "Romi Yusnandar", email: "romi.yusnandar@labops.local", password: "instruktur123" },
  { nama: "Susan Melinda, S.Kom", email: "susan.melinda@labops.local", password: "instruktur123" },
  { nama: "Shifa Nur'aeni, S.Kom", email: "shifa.nuraeni@labops.local", password: "instruktur123" },
  { nama: "Muhammad Daffa Aldyananta, S.Kom", email: "daffa.aldyananta@labops.local", password: "instruktur123" },
];

// ==================== ASISTEN (dari Excel) ====================
const ASISTEN = [
  { nama: "Tabina Athifa Rahmaniya", nim: "2306110", email: "tabina.athifa@labops.local", hp: "085322478061" },
  { nama: "Aghniya Afiatul Jannah", nim: "2306035", email: "aghniya.afiatul@labops.local", hp: "0895701284177" },
  { nama: "Nenden Nurdianti", nim: "2406113", email: "nenden.nurdianti@labops.local", hp: "082164512962" },
  { nama: "Kailla Salsabila", nim: "2306064", email: "kailla.salsabila@labops.local", hp: "087871761739" },
  { nama: "Faujan Alamsyah", nim: null, email: "faujan.alamsyah@labops.local", hp: null },
  { nama: "Mochamad Vicryandre Nurdin", nim: "2406084", email: "vicryandre.nurdin@labops.local", hp: "62895620019593" },
  { nama: "Muhamad Ar Rasyid Rizki Oktavian", nim: "2306045", email: "ar.rasyid@labops.local", hp: "085724270179" },
  { nama: "Zaki Muhamad", nim: "2306094", email: "zaki.muhamad@labops.local", hp: "083863662373" },
  { nama: "Gea Natasya", nim: "2306154", email: "gea.natasya@labops.local", hp: "085703255760" },
  { nama: "Raina Abdina", nim: "2306112", email: "raina.abdina@labops.local", hp: "082118542313" },
  { nama: "Muhammad Daffa Adzdzikra Daniswara", nim: "2306082", email: "daffa.adzdzikra@labops.local", hp: "0895359723846" },
  { nama: "Karina Hoirun Nisa", nim: "2306114", email: "karina.hoirun@labops.local", hp: "085703190780" },
  { nama: "Muhammad Faiz Alfarizi", nim: "2306041", email: "faiz.alfarizi@labops.local", hp: "088809007295" },
  { nama: "Alamahul Bayan", nim: "2306163", email: "alamahul.bayan@labops.local", hp: "081284183061" },
  { nama: "Riyandi Muhamad Rizki", nim: "2307006", email: "riyandi.rizki@labops.local", hp: "+628888429887" },
  { nama: "Hisyam Eka Pramudita", nim: "2307016", email: "hisyam.pramudita@labops.local", hp: "081217979505" },
  { nama: "Euis Novianti", nim: "2307021", email: "euis.novianti@labops.local", hp: "089662280616" },
  { nama: "M Nurhuda Awarul Rizal", nim: "2407043", email: "nurhuda.arizal@labops.local", hp: "081993330385" },
  { nama: "Shabila Adelaila", nim: "2407015", email: "shabila.adelaila@labops.local", hp: "083851006836" },
  { nama: "Haris Setiawan", nim: "2407024", email: "haris.setiawan@labops.local", hp: "083837397451" },
];

// ==================== MAPPING MATA KULIAH → PERSONEL ====================
// Kunci: nama mata kuliah (normalisasi, tanpa -INF/-SISFO)
// Sumber: Sheet "Daftar Instruktur & Asisten"
const MK_PERSONEL = {
  "praktikum dasar pemrograman": {
    instruktur: "Gilang Ramadhan, S.Kom",
    asisten: ["Tabina Athifa Rahmaniya", "Aghniya Afiatul Jannah"],
  },
  "praktikum sistem dan teknologi informasi": {
    instruktur: "Muhamad Rizki, S.Kom",
    asisten: ["Nenden Nurdianti", "Tabina Athifa Rahmaniya"],
  },
  "praktikum sistem & teknologi informasi": {
    instruktur: "Muhamad Rizki, S.Kom",
    asisten: ["Nenden Nurdianti", "Tabina Athifa Rahmaniya"],
  },
  "praktikum jaringan komputer": {
    instruktur: "Syahrul Kustiawan, S.Kom",
    asisten: ["Kailla Salsabila", "Faujan Alamsyah", "Mochamad Vicryandre Nurdin", "Aghniya Afiatul Jannah"],
  },
  "praktikum grafik komputer": {
    instruktur: "Ica Asri Lestari, S.Kom.",
    asisten: ["Nenden Nurdianti", "Muhamad Ar Rasyid Rizki Oktavian", "Zaki Muhamad", "Mochamad Vicryandre Nurdin"],
  },
  "praktikum sistem multimedia": {
    instruktur: "Siti Saadah Rahmawati, S.Kom",
    asisten: ["Gea Natasya", "Zaki Muhamad", "Raina Abdina"],
  },
  "praktikum analisis dan desain berorientasi objek": {
    instruktur: "Gelar Panca Ginanjar, S.Kom",
    asisten: ["Kailla Salsabila", "Muhammad Daffa Adzdzikra Daniswara", "Aghniya Afiatul Jannah"],
  },
  "prak. analisis dan desain berorientasi objek": {
    instruktur: "Gelar Panca Ginanjar, S.Kom",
    asisten: ["Kailla Salsabila", "Muhammad Daffa Adzdzikra Daniswara", "Aghniya Afiatul Jannah"],
  },
  "praktikum pemrograman web": {
    instruktur: "Romi Yusnandar",
    asisten: ["Karina Hoirun Nisa", "Muhammad Faiz Alfarizi", "Alamahul Bayan"],
  },
  "praktikum algoritma dan pemrograman": {
    instruktur: "Susan Melinda, S.Kom",
    asisten: ["Riyandi Muhamad Rizki", "Hisyam Eka Pramudita"],
  },
  "prak. teknologi dan lingkungan kerja digital": {
    instruktur: "Gelar Panca Ginanjar, S.Kom",
    asisten: ["Euis Novianti", "M Nurhuda Awarul Rizal"],
  },
  "prak. rekayasa dan arsitektur basis data": {
    instruktur: "Shifa Nur'aeni, S.Kom",
    asisten: ["Shabila Adelaila", "Haris Setiawan"],
  },
  "prak. analisis dan perancangan sistem informasi": {
    instruktur: null,
    asisten: ["Hisyam Eka Pramudita"],
  },
  "prak. konfigurasi dan implementasi sistem enterprise": {
    instruktur: null,
    asisten: [],
  },
  "praktikum manajemen proyek si": {
    instruktur: "Muhammad Daffa Aldyananta, S.Kom",
    asisten: [],
  },
};

async function upsertPerson(list, role, defaultPassword) {
  // Instruktur & asisten dosen terikat periode: gunakan periode yang sedang
  // berjalan (status AKTIF dan tanggal hari ini di dalam rentangnya).
  const now = new Date();
  const current = await prisma.periode.findFirst({
    where: {
      status: "AKTIF",
      deletedAt: null,
      tanggalMulai: { lte: now },
      tanggalSelesai: { gte: now },
    },
    orderBy: { tanggalMulai: "desc" },
    select: { id: true },
  });
  const scope = "PER_PERIODE";
  for (const p of list) {
    const email = p.email || `${slug(p.nama)}@labops.local`;
    const passwordHash = await bcrypt.hash(p.password || defaultPassword, 10);
    await prisma.user.upsert({
      where: { email },
      update: {
        nama: p.nama,
        passwordHash,
        role,
        status: "ACTIVE",
        deletedAt: null,
        scope,
        periodeId: current?.id ?? null,
        // Bersihkan penanda nonaktif otomatis agar akun seed tetap aktif
        // selama periodenya berjalan.
        periodeNonaktifAt: null,
      },
      create: {
        nama: p.nama,
        email,
        passwordHash,
        role,
        scope,
        periodeId: current?.id ?? null,
        status: "ACTIVE",
      },
    });
  }
}

// Build lookup: nama lowercased → user {id, nama, email}
async function buildUserLookup(list, role) {
  const emails = list.map((p) => p.email || `${slug(p.nama)}@labops.local`);
  const users = await prisma.user.findMany({
    where: { email: { in: emails }, role, deletedAt: null },
    select: { id: true, nama: true, email: true },
  });
  const map = {};
  for (const u of users) {
    map[String(u.nama || "").trim().toLowerCase()] = u;
  }
  return map;
}

function findUser(map, nama) {
  return map[String(nama || "").trim().toLowerCase()] || null;
}

(async () => {
  await upsertPerson(INSTRUKTUR, "INSTRUKTUR", "instruktur123");

  const instrukturMap = await buildUserLookup(INSTRUKTUR, "INSTRUKTUR");

  const courses = await prisma.mataKuliah.findMany({
    where: { deletedAt: null },
    select: { id: true, kode: true, nama: true },
    orderBy: { kode: "asc" },
  });

  const hasil = [];
  let assigned = 0, unassigned = 0;

  for (const course of courses) {
    const key = normalizeMK(course.nama);
    const personel = MK_PERSONEL[key];

    if (!personel) {
      unassigned++;
      console.log(`  ⚠️  Tidak ada personel untuk: ${course.nama}`);
      continue;
    }

    const instUser = personel.instruktur ? findUser(instrukturMap, personel.instruktur) : null;
    if (personel.instruktur && !instUser) {
      console.log(`  ⚠️  Instruktur tidak ditemukan: "${personel.instruktur}" untuk ${course.nama}`);
    }

    // Asisten dosen adalah data teks (bukan akun pengguna).
    const asistenNama = personel.asisten || [];

    await prisma.mataKuliah.update({
      where: { id: course.id },
      data: {
        instrukturId: instUser ? instUser.id : null,
        asistenNama,
      },
    });
    await prisma.schedule.updateMany({
      where: { mataKuliahId: course.id, deletedAt: null },
      data: {
        asistenNama,
        ...(instUser ? { pengampuNama: instUser.nama } : {}),
      },
    });

    assigned++;
    hasil.push({
      kode: course.kode,
      mataKuliah: course.nama,
      instruktur: instUser ? instUser.nama : "—",
      asisten: asistenNama,
    });
  }

  console.log(
    JSON.stringify(
      {
        instrukturDibuat: INSTRUKTUR.length,
        mataKuliahDiproses: courses.length,
        personelDitetapkan: assigned,
        tanpaPersonel: unassigned,
        login: {
          instruktur: INSTRUKTUR.map((i) => `${i.email} / ${i.password}`).join(", "),
        },
        daftar: hasil,
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
})().catch((err) => {
  console.error(err);
  prisma.$disconnect();
  process.exitCode = 1;
});
