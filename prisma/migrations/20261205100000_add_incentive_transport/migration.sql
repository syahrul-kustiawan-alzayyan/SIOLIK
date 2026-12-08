-- Insentif transportasi instruktur: dihitung sekali per hari dan tidak untuk asisten dosen.
ALTER TABLE "IncentiveRate" ADD COLUMN "nominalTransportasi" INTEGER NOT NULL DEFAULT 0;
