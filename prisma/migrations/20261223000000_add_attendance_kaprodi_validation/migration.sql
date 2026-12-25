-- Kolom persetujuan kaprodi pada Attendance dipakai oleh rekap insentif dan
-- sebelumnya belum tercatat di riwayat migrasi. USER_ID dibuat nullable oleh
-- migrasi asistenNama, jadi FK mengikuti Prisma: ON DELETE SET NULL.

ALTER TABLE "Attendance" ADD COLUMN "kaprodiValidatedBy" TEXT;
ALTER TABLE "Attendance" ADD COLUMN "kaprodiValidatedAt" TIMESTAMP(3);

CREATE INDEX "Attendance_kaprodiValidatedAt_idx" ON "Attendance"("kaprodiValidatedAt");

ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_userId_fkey";
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
