-- Tabel master dosen pengampu & asisten dosen (data teks, bukan akun pengguna).
CREATE TABLE "dosen" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL DEFAULT 'PENGAMPU',
    "kode" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "dosen_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dosen_jenis_check" CHECK ("jenis" IN ('PENGAMPU', 'ASISTEN'))
);

CREATE UNIQUE INDEX "dosen_kode_key" ON "dosen"("kode");
CREATE INDEX "dosen_jenis_idx" ON "dosen"("jenis");

-- Isi data awal dari nama dosen & asisten yang sudah tersimpan pada mata kuliah
-- agar data lama langsung terdeteksi pada form edit.
INSERT INTO "dosen" ("id", "nama", "jenis", "created_at", "updated_at")
SELECT
    'c' || substr(md5('pengampu|' || t.nama), 1, 24),
    t.nama,
    'PENGAMPU',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT trim("dosenNama") AS nama
    FROM "MataKuliah"
    WHERE "dosenNama" IS NOT NULL AND trim("dosenNama") <> ''
) AS t
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "dosen" ("id", "nama", "jenis", "created_at", "updated_at")
SELECT
    'c' || substr(md5('asisten|' || a.nama), 1, 24),
    a.nama,
    'ASISTEN',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT trim(x.nama) AS nama
    FROM "MataKuliah" AS mk
    CROSS JOIN LATERAL unnest(mk."asistenNama") AS x(nama)
    WHERE trim(x.nama) <> ''
) AS a
ON CONFLICT ("id") DO NOTHING;
