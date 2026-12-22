-- Tambahkan kolom asistenNama pada Attendance agar asisten dosen (data teks,
-- bukan akun User) dapat memiliki baris kehadiran sendiri. userId menjadi
-- nullable karena baris asisten tidak terikat pada akun pengguna.
ALTER TABLE "Attendance" ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE "Attendance" ADD COLUMN "asistenNama" TEXT;

-- Ganti indeks unik agar mencakup asistenNama (userId dan asistenNama saling
-- eksklusif: baris instruktur punya userId, baris asisten punya asistenNama).
DROP INDEX IF EXISTS "Attendance_sesiId_userId_tanggal_pertemuanKe_key";
CREATE UNIQUE INDEX "Attendance_sesiId_userId_asistenNama_tanggal_pertemuanKe_key"
  ON "Attendance"("sesiId", "userId", "asistenNama", "tanggal", "pertemuanKe");
