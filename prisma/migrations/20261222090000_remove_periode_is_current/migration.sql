-- Periode berjalan ditentukan dari status dan rentang tanggal (kalender Jakarta),
-- bukan dari penanda manual isCurrent.
DROP INDEX IF EXISTS "Periode_isCurrent_idx";
ALTER TABLE "Periode" DROP COLUMN "isCurrent";
