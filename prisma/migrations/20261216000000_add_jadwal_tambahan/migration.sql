-- Tabel JadwalTambahan sebelumnya dibuat di luar riwayat migrasi Prisma;
-- migrasi ini menambahkannya agar database baru dapat dibangun dari nol.

-- CreateEnum
CREATE TYPE "JadwalTambahanStatus" AS ENUM ('DIAJUKAN', 'DISETUJUI', 'DITOLAK');

-- CreateTable
CREATE TABLE "JadwalTambahan" (
    "id" TEXT NOT NULL,
    "instrukturId" TEXT NOT NULL,
    "mataKuliah" TEXT NOT NULL,
    "mataKuliahId" TEXT,
    "kelas" TEXT NOT NULL,
    "labId" TEXT NOT NULL,
    "hari" INTEGER NOT NULL,
    "jamMulai" TEXT NOT NULL,
    "jamSelesai" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3),
    "pertemuanKe" INTEGER,
    "keterangan" TEXT NOT NULL,
    "status" "JadwalTambahanStatus" NOT NULL DEFAULT 'DIAJUKAN',
    "penginjauId" TEXT,
    "alasanKeputusan" TEXT,
    "periodeId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JadwalTambahan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JadwalTambahan_instrukturId_status_idx" ON "JadwalTambahan"("instrukturId", "status");

-- CreateIndex
CREATE INDEX "JadwalTambahan_status_idx" ON "JadwalTambahan"("status");

-- CreateIndex
CREATE INDEX "JadwalTambahan_periodeId_idx" ON "JadwalTambahan"("periodeId");

-- AddForeignKey
ALTER TABLE "JadwalTambahan" ADD CONSTRAINT "JadwalTambahan_instrukturId_fkey" FOREIGN KEY ("instrukturId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JadwalTambahan" ADD CONSTRAINT "JadwalTambahan_mataKuliahId_fkey" FOREIGN KEY ("mataKuliahId") REFERENCES "MataKuliah"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JadwalTambahan" ADD CONSTRAINT "JadwalTambahan_labId_fkey" FOREIGN KEY ("labId") REFERENCES "Lab"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JadwalTambahan" ADD CONSTRAINT "JadwalTambahan_penginjauId_fkey" FOREIGN KEY ("penginjauId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JadwalTambahan" ADD CONSTRAINT "JadwalTambahan_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
