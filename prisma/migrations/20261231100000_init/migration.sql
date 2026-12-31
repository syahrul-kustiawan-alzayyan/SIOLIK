-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `username` VARCHAR(191) NULL,
    `nim` VARCHAR(191) NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `role` ENUM('ADMIN_SYSTEM', 'COORDINATOR', 'KAPRODI', 'INSTRUKTUR') NOT NULL DEFAULT 'INSTRUKTUR',
    `subRoles` JSON NOT NULL DEFAULT ('[]'),
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `scope` ENUM('TETAP', 'PER_PERIODE') NOT NULL DEFAULT 'TETAP',
    `periodeNonaktifAt` DATETIME(3) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `prodiId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    UNIQUE INDEX `User_username_key`(`username`),
    UNIQUE INDEX `User_nim_key`(`nim`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Prodi` (
    `id` VARCHAR(191) NOT NULL,
    `kode` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `status` ENUM('AKTIF', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `kaprodiId` VARCHAR(191) NULL,

    UNIQUE INDEX `Prodi_kode_key`(`kode`),
    UNIQUE INDEX `Prodi_kaprodiId_key`(`kaprodiId`),
    INDEX `Prodi_kode_idx`(`kode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Periode` (
    `id` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `kode` VARCHAR(191) NOT NULL,
    `tanggalMulai` DATETIME(3) NOT NULL,
    `tanggalSelesai` DATETIME(3) NOT NULL,
    `status` ENUM('AKTIF', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Periode_kode_key`(`kode`),
    INDEX `Periode_kode_idx`(`kode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Lab` (
    `id` VARCHAR(191) NOT NULL,
    `kode` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `kapasitas` INTEGER NOT NULL,
    `lokasi` VARCHAR(191) NOT NULL,
    `status` ENUM('AKTIF', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `foto` VARCHAR(191) NULL,
    `fotoUrls` JSON NOT NULL DEFAULT ('[]'),
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `Lab_kode_key`(`kode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Schedule` (
    `id` VARCHAR(191) NOT NULL,
    `labId` VARCHAR(191) NOT NULL,
    `mataKuliahId` VARCHAR(191) NULL,
    `mataKuliah` VARCHAR(191) NOT NULL,
    `kelas` VARCHAR(191) NOT NULL,
    `pengampuNama` VARCHAR(191) NULL,
    `asistenNama` JSON NOT NULL DEFAULT ('[]'),
    `hari` INTEGER NOT NULL,
    `jamMulai` VARCHAR(191) NOT NULL,
    `jamSelesai` VARCHAR(191) NOT NULL,
    `tanggalMulai` DATETIME(3) NOT NULL,
    `tanggalSelesai` DATETIME(3) NOT NULL,
    `semester` VARCHAR(191) NOT NULL,
    `jenis` ENUM('PRAKTIKUM_RUTIN', 'KEGIATAN_KHUSUS') NOT NULL DEFAULT 'PRAKTIKUM_RUTIN',
    `status` ENUM('AKTIF', 'DIBATALKAN') NOT NULL DEFAULT 'AKTIF',
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `prodiId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,

    INDEX `Schedule_labId_hari_jamMulai_idx`(`labId`, `hari`, `jamMulai`),
    INDEX `Schedule_mataKuliahId_idx`(`mataKuliahId`),
    INDEX `Schedule_prodiId_idx`(`prodiId`),
    INDEX `Schedule_periodeId_idx`(`periodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `JadwalTambahan` (
    `id` VARCHAR(191) NOT NULL,
    `instrukturId` VARCHAR(191) NOT NULL,
    `mataKuliah` VARCHAR(191) NOT NULL,
    `mataKuliahId` VARCHAR(191) NULL,
    `kelas` VARCHAR(191) NOT NULL,
    `labId` VARCHAR(191) NOT NULL,
    `hari` INTEGER NOT NULL,
    `jamMulai` VARCHAR(191) NOT NULL,
    `jamSelesai` VARCHAR(191) NOT NULL,
    `tanggal` DATETIME(3) NULL,
    `pertemuanKe` INTEGER NULL,
    `keterangan` VARCHAR(191) NOT NULL,
    `status` ENUM('DIAJUKAN', 'DISETUJUI', 'DITOLAK') NOT NULL DEFAULT 'DIAJUKAN',
    `penginjauId` VARCHAR(191) NULL,
    `alasanKeputusan` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `JadwalTambahan_instrukturId_status_idx`(`instrukturId`, `status`),
    INDEX `JadwalTambahan_status_idx`(`status`),
    INDEX `JadwalTambahan_periodeId_idx`(`periodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dosen` (
    `id` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `jenis` VARCHAR(191) NOT NULL DEFAULT 'PENGAMPU',
    `kode` VARCHAR(191) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `dosen_kode_key`(`kode`),
    INDEX `dosen_jenis_idx`(`jenis`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MataKuliah` (
    `id` VARCHAR(191) NOT NULL,
    `kode` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `sks` INTEGER NOT NULL DEFAULT 3,
    `semester` INTEGER NOT NULL DEFAULT 1,
    `dosenNama` VARCHAR(191) NULL,
    `instrukturId` VARCHAR(191) NULL,
    `asistenNama` JSON NOT NULL DEFAULT ('[]'),
    `deskripsi` VARCHAR(191) NULL,
    `status` ENUM('AKTIF', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `prodiId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `MataKuliah_kode_key`(`kode`),
    INDEX `MataKuliah_status_idx`(`status`),
    INDEX `MataKuliah_nama_idx`(`nama`),
    INDEX `MataKuliah_prodiId_idx`(`prodiId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Booking` (
    `id` VARCHAR(191) NOT NULL,
    `peminjamId` VARCHAR(191) NULL,
    `kodePengajuan` VARCHAR(191) NULL,
    `namaPeminjam` VARCHAR(191) NULL,
    `emailPeminjam` VARCHAR(191) NULL,
    `noWhatsapp` VARCHAR(191) NULL,
    `nim` VARCHAR(191) NULL,
    `labId` VARCHAR(191) NOT NULL,
    `scheduleId` VARCHAR(191) NULL,
    `tanggal` DATETIME(3) NOT NULL,
    `jamMulai` VARCHAR(191) NOT NULL,
    `jamSelesai` VARCHAR(191) NOT NULL,
    `keperluan` VARCHAR(191) NOT NULL,
    `jumlahPeserta` INTEGER NULL,
    `kebutuhanKhusus` VARCHAR(191) NULL,
    `lampiranUrl` VARCHAR(191) NULL,
    `status` ENUM('DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DIBATALKAN', 'SELESAI') NOT NULL DEFAULT 'DIAJUKAN',
    `pemrosesId` VARCHAR(191) NULL,
    `alasanKeputusan` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `Booking_kodePengajuan_key`(`kodePengajuan`),
    INDEX `Booking_labId_tanggal_jamMulai_idx`(`labId`, `tanggal`, `jamMulai`),
    INDEX `Booking_periodeId_idx`(`periodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Issue` (
    `id` VARCHAR(191) NOT NULL,
    `nomorTiket` VARCHAR(191) NOT NULL,
    `pelaporId` VARCHAR(191) NULL,
    `namaPelapor` VARCHAR(191) NULL,
    `emailPelapor` VARCHAR(191) NULL,
    `noWhatsapp` VARCHAR(191) NULL,
    `nim` VARCHAR(191) NULL,
    `labId` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(191) NULL,
    `kategori` ENUM('PERANGKAT', 'JARINGAN', 'LISTRIK', 'PERANGKAT_LUNAK', 'FASILITAS', 'LAINNYA') NOT NULL,
    `urgensi` ENUM('RENDAH', 'SEDANG', 'TINGGI') NOT NULL DEFAULT 'SEDANG',
    `deskripsi` VARCHAR(191) NOT NULL,
    `fotoUrls` JSON NOT NULL DEFAULT ('[]'),
    `status` ENUM('BARU', 'DIVERIFIKASI', 'DALAM_PENANGANAN', 'SELESAI', 'DITOLAK') NOT NULL DEFAULT 'BARU',
    `dueAt` DATETIME(3) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `penanggungJawabId` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `Issue_nomorTiket_key`(`nomorTiket`),
    INDEX `Issue_periodeId_idx`(`periodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IssueHistory` (
    `id` VARCHAR(191) NOT NULL,
    `issueId` VARCHAR(191) NOT NULL,
    `status` ENUM('BARU', 'DIVERIFIKASI', 'DALAM_PENANGANAN', 'SELESAI', 'DITOLAK') NOT NULL,
    `catatan` VARCHAR(191) NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Attendance` (
    `id` VARCHAR(191) NOT NULL,
    `sesiId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `asistenNama` VARCHAR(191) NULL,
    `labId` VARCHAR(191) NOT NULL,
    `tanggal` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `scannedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `validatedBy` VARCHAR(191) NULL,
    `validatedAt` DATETIME(3) NULL,
    `validationSource` VARCHAR(191) NULL,
    `kaprodiValidatedBy` VARCHAR(191) NULL,
    `kaprodiValidatedAt` DATETIME(3) NULL,
    `pertemuanKe` INTEGER NULL,
    `materi` VARCHAR(191) NULL,
    `status` ENUM('HADIR', 'TIDAK_HADIR') NOT NULL,
    `qrTokenScanned` VARCHAR(191) NOT NULL,
    `correctedBy` VARCHAR(191) NULL,
    `correctionReason` VARCHAR(191) NULL,
    `oldValue` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `prodiId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,

    INDEX `Attendance_prodiId_idx`(`prodiId`),
    INDEX `Attendance_periodeId_idx`(`periodeId`),
    INDEX `Attendance_kaprodiValidatedAt_idx`(`kaprodiValidatedAt`),
    UNIQUE INDEX `Attendance_sesiId_userId_asistenNama_tanggal_pertemuanKe_key`(`sesiId`, `userId`, `asistenNama`, `tanggal`, `pertemuanKe`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IncentiveRate` (
    `id` VARCHAR(191) NOT NULL,
    `prodiId` VARCHAR(191) NOT NULL,
    `mataKuliahId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NOT NULL,
    `peran` ENUM('INSTRUKTUR', 'ASISTEN_DOSEN') NOT NULL,
    `nominalPerPertemuan` INTEGER NOT NULL,
    `nominalTransportasi` INTEGER NOT NULL DEFAULT 0,
    `scopeKey` VARCHAR(191) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `IncentiveRate_scopeKey_key`(`scopeKey`),
    INDEX `IncentiveRate_prodiId_periodeId_idx`(`prodiId`, `periodeId`),
    INDEX `IncentiveRate_mataKuliahId_idx`(`mataKuliahId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClassEnrollment` (
    `id` VARCHAR(191) NOT NULL,
    `scheduleId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ClassEnrollment_userId_idx`(`userId`),
    UNIQUE INDEX `ClassEnrollment_scheduleId_userId_key`(`scheduleId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SessionQrToken` (
    `id` VARCHAR(191) NOT NULL,
    `scheduleId` VARCHAR(191) NOT NULL,
    `token` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `tanggal` DATETIME(3) NULL,
    `pertemuanKe` INTEGER NULL,

    UNIQUE INDEX `SessionQrToken_token_key`(`token`),
    INDEX `SessionQrToken_scheduleId_expiresAt_idx`(`scheduleId`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InventoryItem` (
    `id` VARCHAR(191) NOT NULL,
    `kodeAset` VARCHAR(191) NOT NULL,
    `nama` VARCHAR(191) NOT NULL,
    `kategori` ENUM('PC', 'JARINGAN', 'PERIFERAL', 'PERANGKAT_PENDUKUNG') NOT NULL,
    `labId` VARCHAR(191) NOT NULL,
    `kondisi` ENUM('BAIK', 'PERLU_PERAWATAN', 'RUSAK', 'DIHAPUSKAN') NOT NULL DEFAULT 'BAIK',
    `tanggalPerolehan` DATETIME(3) NULL,
    `catatan` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `periodeId` VARCHAR(191) NULL,

    UNIQUE INDEX `InventoryItem_kodeAset_key`(`kodeAset`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InventoryMutation` (
    `id` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(191) NOT NULL,
    `labAsalId` VARCHAR(191) NOT NULL,
    `labTujuanId` VARCHAR(191) NOT NULL,
    `tanggal` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actorId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RecruitmentPeriod` (
    `id` VARCHAR(191) NOT NULL,
    `posisi` VARCHAR(191) NOT NULL,
    `tipe` ENUM('INSTRUKTUR', 'ASISTEN_DOSEN') NOT NULL DEFAULT 'ASISTEN_DOSEN',
    `mataKuliah` VARCHAR(191) NOT NULL,
    `kuota` INTEGER NOT NULL,
    `persyaratan` VARCHAR(191) NULL,
    `tenggat` DATETIME(3) NOT NULL,
    `status` ENUM('DIBUKA', 'DITUTUP') NOT NULL DEFAULT 'DIBUKA',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `prodiId` VARCHAR(191) NULL,
    `periodeId` VARCHAR(191) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Application` (
    `id` VARCHAR(191) NOT NULL,
    `periodId` VARCHAR(191) NOT NULL,
    `pelamarId` VARCHAR(191) NULL,
    `tipe` ENUM('INSTRUKTUR', 'ASISTEN_DOSEN') NULL,
    `namaLengkap` VARCHAR(191) NULL,
    `emailKontak` VARCHAR(191) NULL,
    `nim` VARCHAR(191) NULL,
    `gelar` VARCHAR(191) NULL,
    `noWhatsapp` VARCHAR(191) NULL,
    `mataKuliahDilamar` VARCHAR(191) NOT NULL,
    `motivasi` VARCHAR(191) NULL,
    `nilai` DOUBLE NULL,
    `ketersediaan` VARCHAR(191) NULL,
    `suratLamaranUrl` VARCHAR(191) NULL,
    `cvUrl` VARCHAR(191) NULL,
    `transkripUrl` VARCHAR(191) NULL,
    `pernyataan` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('PROSES', 'DITERIMA', 'DITOLAK') NOT NULL DEFAULT 'PROSES',
    `catatanPenilaian` VARCHAR(191) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `recipientId` VARCHAR(191) NOT NULL,
    `jenis` VARCHAR(191) NOT NULL,
    `isi` VARCHAR(191) NOT NULL,
    `isRead` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `objectType` VARCHAR(191) NOT NULL,
    `objectId` VARCHAR(191) NOT NULL,
    `oldValue` JSON NULL,
    `newValue` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SystemBug` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` VARCHAR(191) NOT NULL,
    `severity` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    `status` ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `page` VARCHAR(191) NULL,
    `errorMessage` VARCHAR(191) NULL,
    `stackTrace` VARCHAR(191) NULL,
    `reportedBy` VARCHAR(191) NULL,
    `reportedByName` VARCHAR(191) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `resolvedBy` VARCHAR(191) NULL,
    `resolutionNote` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SystemBug_status_idx`(`status`),
    INDEX `SystemBug_severity_idx`(`severity`),
    INDEX `SystemBug_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SiteContent` (
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Program` (
    `id` VARCHAR(191) NOT NULL,
    `judul` VARCHAR(191) NOT NULL,
    `deskripsi` VARCHAR(191) NULL,
    `kategori` VARCHAR(191) NULL,
    `penyelenggara` VARCHAR(191) NULL,
    `lokasi` VARCHAR(191) NULL,
    `foto` VARCHAR(191) NULL,
    `tanggalMulai` DATETIME(3) NULL,
    `tanggalSelesai` DATETIME(3) NULL,
    `tenggatPendaftaran` DATETIME(3) NULL,
    `status` ENUM('DIBUKA', 'DITUTUP') NOT NULL DEFAULT 'DIBUKA',
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Program_status_idx`(`status`),
    INDEX `Program_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProgramField` (
    `id` VARCHAR(191) NOT NULL,
    `programId` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `tipe` ENUM('TEXT', 'TEXTAREA', 'NUMBER', 'EMAIL', 'DATE', 'FILE') NOT NULL DEFAULT 'TEXT',
    `wajib` BOOLEAN NOT NULL DEFAULT true,
    `placeholder` VARCHAR(191) NULL,
    `bantuan` VARCHAR(191) NULL,
    `urutan` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProgramField_programId_urutan_idx`(`programId`, `urutan`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProgramSubmission` (
    `id` VARCHAR(191) NOT NULL,
    `programId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProgramSubmission_programId_createdAt_idx`(`programId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProgramSubmissionValue` (
    `id` VARCHAR(191) NOT NULL,
    `submissionId` VARCHAR(191) NOT NULL,
    `fieldId` VARCHAR(191) NULL,
    `label` VARCHAR(191) NOT NULL,
    `tipe` ENUM('TEXT', 'TEXTAREA', 'NUMBER', 'EMAIL', 'DATE', 'FILE') NOT NULL,
    `nilai` VARCHAR(191) NOT NULL,
    `namaBerkas` VARCHAR(191) NULL,
    `urutan` INTEGER NOT NULL DEFAULT 0,

    INDEX `ProgramSubmissionValue_submissionId_idx`(`submissionId`),
    INDEX `ProgramSubmissionValue_fieldId_idx`(`fieldId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prodi` ADD CONSTRAINT `Prodi_kaprodiId_fkey` FOREIGN KEY (`kaprodiId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Lab` ADD CONSTRAINT `Lab_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Schedule` ADD CONSTRAINT `Schedule_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Schedule` ADD CONSTRAINT `Schedule_mataKuliahId_fkey` FOREIGN KEY (`mataKuliahId`) REFERENCES `MataKuliah`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Schedule` ADD CONSTRAINT `Schedule_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Schedule` ADD CONSTRAINT `Schedule_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `JadwalTambahan` ADD CONSTRAINT `JadwalTambahan_instrukturId_fkey` FOREIGN KEY (`instrukturId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `JadwalTambahan` ADD CONSTRAINT `JadwalTambahan_mataKuliahId_fkey` FOREIGN KEY (`mataKuliahId`) REFERENCES `MataKuliah`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `JadwalTambahan` ADD CONSTRAINT `JadwalTambahan_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `JadwalTambahan` ADD CONSTRAINT `JadwalTambahan_penginjauId_fkey` FOREIGN KEY (`penginjauId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `JadwalTambahan` ADD CONSTRAINT `JadwalTambahan_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MataKuliah` ADD CONSTRAINT `MataKuliah_instrukturId_fkey` FOREIGN KEY (`instrukturId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MataKuliah` ADD CONSTRAINT `MataKuliah_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MataKuliah` ADD CONSTRAINT `MataKuliah_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_peminjamId_fkey` FOREIGN KEY (`peminjamId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `Schedule`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_pemrosesId_fkey` FOREIGN KEY (`pemrosesId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Issue` ADD CONSTRAINT `Issue_pelaporId_fkey` FOREIGN KEY (`pelaporId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Issue` ADD CONSTRAINT `Issue_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Issue` ADD CONSTRAINT `Issue_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `InventoryItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Issue` ADD CONSTRAINT `Issue_penanggungJawabId_fkey` FOREIGN KEY (`penanggungJawabId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Issue` ADD CONSTRAINT `Issue_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IssueHistory` ADD CONSTRAINT `IssueHistory_issueId_fkey` FOREIGN KEY (`issueId`) REFERENCES `Issue`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_sesiId_fkey` FOREIGN KEY (`sesiId`) REFERENCES `Schedule`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncentiveRate` ADD CONSTRAINT `IncentiveRate_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncentiveRate` ADD CONSTRAINT `IncentiveRate_mataKuliahId_fkey` FOREIGN KEY (`mataKuliahId`) REFERENCES `MataKuliah`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncentiveRate` ADD CONSTRAINT `IncentiveRate_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClassEnrollment` ADD CONSTRAINT `ClassEnrollment_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `Schedule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClassEnrollment` ADD CONSTRAINT `ClassEnrollment_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SessionQrToken` ADD CONSTRAINT `SessionQrToken_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `Schedule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryItem` ADD CONSTRAINT `InventoryItem_labId_fkey` FOREIGN KEY (`labId`) REFERENCES `Lab`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryItem` ADD CONSTRAINT `InventoryItem_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryMutation` ADD CONSTRAINT `InventoryMutation_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `InventoryItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecruitmentPeriod` ADD CONSTRAINT `RecruitmentPeriod_prodiId_fkey` FOREIGN KEY (`prodiId`) REFERENCES `Prodi`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecruitmentPeriod` ADD CONSTRAINT `RecruitmentPeriod_periodeId_fkey` FOREIGN KEY (`periodeId`) REFERENCES `Periode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Application` ADD CONSTRAINT `Application_periodId_fkey` FOREIGN KEY (`periodId`) REFERENCES `RecruitmentPeriod`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Application` ADD CONSTRAINT `Application_pelamarId_fkey` FOREIGN KEY (`pelamarId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_recipientId_fkey` FOREIGN KEY (`recipientId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SystemBug` ADD CONSTRAINT `SystemBug_reportedBy_fkey` FOREIGN KEY (`reportedBy`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SystemBug` ADD CONSTRAINT `SystemBug_resolvedBy_fkey` FOREIGN KEY (`resolvedBy`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProgramField` ADD CONSTRAINT `ProgramField_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `Program`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProgramSubmission` ADD CONSTRAINT `ProgramSubmission_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `Program`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProgramSubmissionValue` ADD CONSTRAINT `ProgramSubmissionValue_submissionId_fkey` FOREIGN KEY (`submissionId`) REFERENCES `ProgramSubmission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProgramSubmissionValue` ADD CONSTRAINT `ProgramSubmissionValue_fieldId_fkey` FOREIGN KEY (`fieldId`) REFERENCES `ProgramField`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
