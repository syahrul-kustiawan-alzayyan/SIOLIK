import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { Type } from "class-transformer";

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

  @IsInt()
  @Min(0)
  @Max(6)
  hari: number;

  @IsString()
  @MinLength(4)
  jamMulai: string;

  @IsString()
  @MinLength(4)
  jamSelesai: string;

  @IsOptional()
  @IsDateString()
  tanggal?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pertemuanKe?: number;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  keterangan: string;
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
