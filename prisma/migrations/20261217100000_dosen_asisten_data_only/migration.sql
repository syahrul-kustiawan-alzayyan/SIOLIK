-- Mengubah dosen dan asisten di MataKuliah dari referensi User menjadi data teks (nama).
-- Sistem tidak lagi memiliki peran dosen/asisten sebagai pengguna login.
-- User yang diizinkan hanya: INSTRUKTUR, KAPRODI, COORDINATOR, ADMIN_SYSTEM.

-- 1. Hapus relasi foreign key MataKuliah.dosenId ke User (MataKuliahDosen)
ALTER TABLE "MataKuliah" DROP CONSTRAINT IF EXISTS "MataKuliah_dosenId_fkey";

-- 2. Ubah dosenId menjadi dosenNama (teks, bukan referensi User)
ALTER TABLE "MataKuliah" RENAME COLUMN "dosenId" TO "dosenNama";

-- 3. Ubah asistenIds menjadi asistenNama (array teks, bukan referensi User array)
ALTER TABLE "MataKuliah" RENAME COLUMN "asistenIds" TO "asistenNama";
