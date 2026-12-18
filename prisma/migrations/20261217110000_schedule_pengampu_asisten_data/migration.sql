-- Mengubah Schedule pengampu dan asisten dari referensi User menjadi data teks (nama).
-- Sistem tidak lagi memiliki peran dosen/asisten sebagai pengguna login.
-- User yang diizinkan hanya: INSTRUKTUR, KAPRODI, COORDINATOR, ADMIN_SYSTEM.

-- 1. Hapus FK Schedule.pengampuId ke User
ALTER TABLE "Schedule" DROP CONSTRAINT IF EXISTS "Schedule_pengampuId_fkey";

-- 2. Rename pengampuId → pengampuNama (teks)
ALTER TABLE "Schedule" RENAME COLUMN "pengampuId" TO "pengampuNama";

-- 3. Rename asistenIds → asistenNama (array teks)
ALTER TABLE "Schedule" RENAME COLUMN "asistenIds" TO "asistenNama";
