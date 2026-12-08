-- Galeri foto lab: lebih dari satu foto per ruang, foto pertama menjadi sampul.
ALTER TABLE "Lab" ADD COLUMN "fotoUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Pindahkan foto lama ke galeri agar tidak hilang setelah rilis.
UPDATE "Lab"
SET "fotoUrls" = ARRAY["foto"]::TEXT[]
WHERE "foto" IS NOT NULL AND cardinality("fotoUrls") = 0;
