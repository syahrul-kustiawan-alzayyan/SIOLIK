-- Sistem hanya memiliki 4 peran pengguna: ADMIN_SYSTEM, COORDINATOR, KAPRODI, INSTRUKTUR.
-- Dosen dan asisten dosen bukan akun/peran pengguna (datanya berupa teks di mata kuliah & jadwal),
-- sehingga enum Role lama dan kolom subRoles yang lama dibersihkan.

-- 1. Bersihkan subRoles lama pada seluruh akun.
UPDATE "User" SET "subRoles" = ARRAY[]::"SubRole"[];

-- 2. Ganti enum Role dengan 4 peran yang berlaku.
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'INSTRUKTUR');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role");
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'INSTRUKTUR';
DROP TYPE "Role_old";

-- 3. subRoles tidak lagi memakai enum; simpan sebagai array teks (kosong).
ALTER TABLE "User" ALTER COLUMN "subRoles" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "subRoles" TYPE TEXT[] USING ("subRoles"::text[]);
ALTER TABLE "User" ALTER COLUMN "subRoles" SET DEFAULT ARRAY[]::TEXT[];
DROP TYPE "SubRole";
