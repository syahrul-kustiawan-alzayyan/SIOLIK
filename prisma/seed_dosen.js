/**
 * Sinkronkan data master dosen (pengampu & asisten) dari nama yang sudah
 * tersimpan pada MataKuliah. Idempoten: nama + jenis yang sudah ada tidak
 * ditambahkan ulang.
 *
 * Jalankan: node prisma/seed_dosen.js
 */
const { PrismaClient } = require("@prisma/client");

process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgresql://labops:labops@localhost:5433/labops?schema=public";

const prisma = new PrismaClient();

async function syncDosen(jenis, names) {
  let created = 0;
  for (const nama of names) {
    const existing = await prisma.dosen.findFirst({
      where: { nama, jenis, deletedAt: null },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.dosen.create({ data: { nama, jenis } });
    created += 1;
  }
  return created;
}

(async () => {
  const courses = await prisma.mataKuliah.findMany({
    where: { deletedAt: null },
    select: { dosenNama: true, asistenNama: true },
  });

  const pengampu = new Set();
  const asisten = new Set();

  for (const course of courses) {
    const namaPengampu = String(course.dosenNama || "").trim();
    if (namaPengampu) pengampu.add(namaPengampu);
    for (const raw of course.asistenNama || []) {
      const namaAsisten = String(raw || "").trim();
      if (namaAsisten) asisten.add(namaAsisten);
    }
  }

  const createdPengampu = await syncDosen("PENGAMPU", pengampu);
  const createdAsisten = await syncDosen("ASISTEN", asisten);

  console.log(
    JSON.stringify({
      pengampu: pengampu.size,
      asisten: asisten.size,
      ditambahkan: createdPengampu + createdAsisten,
    }),
  );
  await prisma.$disconnect();
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
