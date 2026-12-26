-- QR statis lab lama sudah tidak dipakai (absensi memakai token sesi 15 menit).
-- Hapus token & versi QR statis dari tabel Lab.
DROP INDEX "Lab_qrToken_key";

ALTER TABLE "Lab" DROP COLUMN "qrToken",
DROP COLUMN "qrVersion";
