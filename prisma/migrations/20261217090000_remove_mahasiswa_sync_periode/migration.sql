-- Menghapus peran/sub-peran mahasiswa dari sistem dan merapikan keterikatan
-- pengguna terhadap periode.

-- 1. Akun dengan sub-peran MAHASISWA dihapus beserta relasi yang bersifat
--    RESTRICT/CASCADE. Relasi opsional (peminjaman, kendala, lamaran) tetap
--    tersimpan dengan relasi pengguna menjadi NULL (perilaku FK SET NULL).
DELETE FROM "Attendance"
WHERE "userId" IN (
  SELECT "id" FROM "User" WHERE 'MAHASISWA' = ANY("subRoles"::text[])
);

DELETE FROM "AuditLog"
WHERE "actorId" IN (
  SELECT "id" FROM "User" WHERE 'MAHASISWA' = ANY("subRoles"::text[])
);

DELETE FROM "Notification"
WHERE "recipientId" IN (
  SELECT "id" FROM "User" WHERE 'MAHASISWA' = ANY("subRoles"::text[])
);

DELETE FROM "JadwalTambahan"
WHERE "instrukturId" IN (
  SELECT "id" FROM "User" WHERE 'MAHASISWA' = ANY("subRoles"::text[])
);

DELETE FROM "ClassEnrollment"
WHERE "userId" IN (
  SELECT "id" FROM "User" WHERE 'MAHASISWA' = ANY("subRoles"::text[])
);

DELETE FROM "User"
WHERE 'MAHASISWA' = ANY("subRoles"::text[]);

-- 2. Buang nilai MAHASISWA dari enum SubRole.
ALTER TYPE "SubRole" RENAME TO "SubRole_old";
CREATE TYPE "SubRole" AS ENUM ('DOSEN', 'INSTRUKTUR', 'ASISTEN_DOSEN');

ALTER TABLE "User"
  ALTER COLUMN "subRoles" TYPE "SubRole"[]
  USING (array_remove("subRoles", 'MAHASISWA'::"SubRole_old")::text[]::"SubRole"[]);

DROP TYPE "SubRole_old";

-- 3. Satukan kelompok pengguna dengan perannya.
UPDATE "User"
SET "scope" = 'PER_PERIODE'
WHERE "role" IN ('INSTRUKTUR', 'ASISTEN_DOSEN')
  AND "scope" <> 'PER_PERIODE';

-- Pengguna per-periode yang belum memiliki periode ditautkan ke periode aktif
-- yang sedang berjalan agar status aktif/nonaktifnya mengikuti periode.
UPDATE "User" u
SET "periodeId" = p."id"
FROM (
  SELECT "id"
  FROM "Periode"
  WHERE "deletedAt" IS NULL
    AND "status" = 'AKTIF'
    AND "isCurrent" = true
  ORDER BY "createdAt" DESC
  LIMIT 1
) p
WHERE u."role" IN ('INSTRUKTUR', 'ASISTEN_DOSEN')
  AND u."deletedAt" IS NULL
  AND u."periodeId" IS NULL;

-- Pengguna tetap tidak terikat periode.
UPDATE "User"
SET "scope" = 'TETAP',
    "periodeId" = NULL,
    "periodeNonaktifAt" = NULL
WHERE "role" NOT IN ('INSTRUKTUR', 'ASISTEN_DOSEN')
  AND ("scope" <> 'TETAP' OR "periodeId" IS NOT NULL OR "periodeNonaktifAt" IS NOT NULL);
