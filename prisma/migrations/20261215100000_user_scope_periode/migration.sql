-- Kelompok pengguna: tetap (admin/koordinator/kaprodi/pimpinan/pengguna umum)
-- versus per-periode (instruktur & asisten dosen yang dinonaktifkan otomatis
-- saat periodenya berakhir).

-- CreateEnum
CREATE TYPE "UserScope" AS ENUM ('TETAP', 'PER_PERIODE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "scope" "UserScope" NOT NULL DEFAULT 'TETAP',
ADD COLUMN "periodeNonaktifAt" TIMESTAMP(3);

-- UpdateExisting: peran pengajar langsung sudah pasti per-periode
UPDATE "User" SET "scope" = 'PER_PERIODE' WHERE "role" IN ('INSTRUKTUR', 'ASISTEN_DOSEN');