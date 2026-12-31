import { api, withPeriode } from "@/lib/api";

export type DekanRecapMember = {
  id: string;
  attendanceId: string;
  nama: string;
  peran: string;
  status: string;
  validated: boolean;
  kaprodiValidated: boolean;
};

export type DekanRecapSession = {
  key: string;
  sesiId?: string;
  tanggal: string | null;
  pertemuanKe: number | null;
  kelas: string;
  labKode: string | null;
  jamMulai: string;
  jamSelesai: string;
  materi: string | null;
  dicatatOleh: string;
  total: number;
  hadir: number;
  tidakHadir: number;
  validated: number;
  kaprodiValidated: number;
  siapInsentif: number;
  members: DekanRecapMember[];
};

export type DekanRecapClass = {
  key: string;
  kelas: string;
  total: number;
  hadir: number;
  tidakHadir: number;
  validated: number;
  kaprodiValidated: number;
  siapInsentif: number;
  lastTanggal: string | null;
  pertemuanCount: number;
  hadirRate: number;
  sessions: DekanRecapSession[];
};

export type DekanRecapCourse = {
  id: string;
  kode: string;
  nama: string;
  instruktur: { id: string; nama: string } | null;
  asisten: Array<{ id: string; nama: string }>;
  total: number;
  hadir: number;
  tidakHadir: number;
  validated: number;
  kaprodiValidated: number;
  siapInsentif: number;
  lastTanggal?: string | null;
  classes: DekanRecapClass[];
  kelasCount: number;
  kelasTercatat: number;
  pertemuanCount: number;
  hadirRate: number;
  sessions?: DekanRecapSession[];
  prodiId: string;
  prodiNama: string;
};

export type DekanRecapProdi = {
  id: string;
  nama: string;
  summary: {
    mataKuliah: number;
    mataKuliahTercatat: number;
    kelas: number;
    kelasTercatat: number;
    pertemuan: number;
    total: number;
    hadir: number;
    tidakHadir: number;
    hadirRate: number;
    kaprodiValidated: number;
    siapInsentif: number;
  };
  courses: DekanRecapCourse[];
};

export type DekanRecapData = {
  prodis: DekanRecapProdi[];
  summary: {
    mataKuliah: number;
    mataKuliahTercatat: number;
    kelas: number;
    kelasTercatat: number;
    pertemuan: number;
    total: number;
    hadir: number;
    tidakHadir: number;
    hadirRate: number;
    kaprodiValidated: number;
    siapInsentif: number;
  };
};

export const STATUS_LABEL: Record<string, string> = {
  HADIR: "Hadir",
  TIDAK_HADIR: "Tidak hadir",
};

export const STATUS_BADGE: Record<string, string> = {
  HADIR: "badge-success",
  TIDAK_HADIR: "badge-danger",
};

export const PERAN_LABEL: Record<string, string> = {
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten dosen",
};

/**
 * Ambil rekap kehadiran untuk Dekan: seluruh prodi, tidak terikat satu prodi.
 */
export async function loadDekanRecap(periodeId?: string): Promise<DekanRecapData> {
  const per = { ...withPeriode({}), ...(periodeId ? { periodeId } : {}) };
  const query = Object.keys(per).length ? "?" + new URLSearchParams(per as Record<string, string>).toString() : "";
  return api<DekanRecapData>(`/attendance/dekan/recap${query}`);
}

/** Tanggal lengkap Indonesia dengan nama hari, zona Jakarta. */
export function fmtTanggal(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/** Hitung rate kehadiran. */
export function hadirRate(total: number, hadir: number) {
  return total ? Math.round((hadir / total) * 100) : 0;
}
