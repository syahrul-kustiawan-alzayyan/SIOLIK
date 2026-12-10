import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from "class-validator";
import { Type } from "class-transformer";

/**
 * Ajukan jadwal tambahan sekali pakai. Hari tidak dikirim dari klien karena
 * selalu diturunkan dari tanggal agar tidak bisa berbeda.
 */
export class CreateJadwalTambahanDto {
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  mataKuliah: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  kelas: string;

  @IsString()
  labId: string;

  @IsString()
  @MinLength(4)
  jamMulai: string;

  @IsString()
  @MinLength(4)
  jamSelesai: string;

  /** Tanggal pelaksanaan (wajib). Sesi bersifat sekali pakai pada tanggal ini. */
  @IsDateString()
  tanggal: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  pertemuanKe: number;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  keterangan: string;

  /** Referensi mata kuliah saat ajukan dibuat dari halaman kelas absensi. */
  @IsOptional()
  @IsString()
  mataKuliahId?: string;
}

export class SetujuiJadwalTambahanDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  catatan?: string;
}

export class TolakJadwalTambahanDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  alasan: string;
}