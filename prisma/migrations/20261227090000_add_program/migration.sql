-- CreateEnum
CREATE TYPE "ProgramStatus" AS ENUM ('DIBUKA', 'DITUTUP');

-- CreateEnum
CREATE TYPE "ProgramFieldType" AS ENUM ('TEXT', 'TEXTAREA', 'NUMBER', 'EMAIL', 'DATE', 'FILE');

-- CreateTable
CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "deskripsi" TEXT,
    "kategori" TEXT,
    "penyelenggara" TEXT,
    "lokasi" TEXT,
    "foto" TEXT,
    "tanggalMulai" TIMESTAMP(3),
    "tanggalSelesai" TIMESTAMP(3),
    "tenggatPendaftaran" TIMESTAMP(3),
    "status" "ProgramStatus" NOT NULL DEFAULT 'DIBUKA',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramField" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tipe" "ProgramFieldType" NOT NULL DEFAULT 'TEXT',
    "wajib" BOOLEAN NOT NULL DEFAULT true,
    "placeholder" TEXT,
    "bantuan" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramSubmission" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgramSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramSubmissionValue" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "fieldId" TEXT,
    "label" TEXT NOT NULL,
    "tipe" "ProgramFieldType" NOT NULL,
    "nilai" TEXT NOT NULL,
    "namaBerkas" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProgramSubmissionValue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Program_status_idx" ON "Program"("status");

-- CreateIndex
CREATE INDEX "Program_createdAt_idx" ON "Program"("createdAt");

-- CreateIndex
CREATE INDEX "ProgramField_programId_urutan_idx" ON "ProgramField"("programId", "urutan");

-- CreateIndex
CREATE INDEX "ProgramSubmission_programId_createdAt_idx" ON "ProgramSubmission"("programId", "createdAt");

-- CreateIndex
CREATE INDEX "ProgramSubmissionValue_submissionId_idx" ON "ProgramSubmissionValue"("submissionId");

-- CreateIndex
CREATE INDEX "ProgramSubmissionValue_fieldId_idx" ON "ProgramSubmissionValue"("fieldId");

-- AddForeignKey
ALTER TABLE "ProgramField" ADD CONSTRAINT "ProgramField_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramSubmission" ADD CONSTRAINT "ProgramSubmission_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramSubmissionValue" ADD CONSTRAINT "ProgramSubmissionValue_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ProgramSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramSubmissionValue" ADD CONSTRAINT "ProgramSubmissionValue_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "ProgramField"("id") ON DELETE SET NULL ON UPDATE CASCADE;
