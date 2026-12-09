import { api, withPeriode } from "@/lib/api";

export type RecapMember = {
  id: string;
  /** ID baris absensi, dipakai untuk menyetujui satu detail pertemuan. */
  attendanceId: string;
  nama: string;
  peran: string;
  status: string;
  validated: boolean;
  kaprodiValidated: boolean;
};

export type RecapSession = {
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
  members: RecapMember[];
};

export type RecapClass = {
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
  sessions: RecapSession[];
};

export type RecapCourse = {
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
  classes: RecapClass[];
  kelasCount: number;
  kelasTercatat: number;
  pertemuanCount: number;
  hadirRate: number;
  /** Kompatibilitas dengan konsumen lama. */
  sessions?: RecapSession[];
};

export type RecapData = {
  prodi: { id: string; nama: string } | null;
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
  courses: RecapCourse[];
};

export const STATUS_LABEL: Record<string, string> = {
  HADIR: "Hadir",
  TIDAK_HADIR: "Tidak hadir",
};

export const STATUS_BADGE: Record<string, string> = {
  HADIR: "badge-success",
  TIDAK_HADIR: "badge-danger",
};

/**
 * Ambil rekap dengan periode yang sedang dipilih di sidebar.
 * `prodiId` hanya dipakai untuk filtering lintas prodi; kaprodi selalu terikat prodi dari JWT.
 */
export async function loadKaprodiRecap(prodiId?: string): Promise<RecapData> {
  const per = { ...withPeriode({}), ...(prodiId ? { prodiId } : {}) };
  const query = Object.keys(per).length
    ? "?" + new URLSearchParams(per as Record<string, string>).toString()
    : "";
  return api<RecapData>(`/attendance/kaprodi/recap${query}`);
}

/** Kaprodi menyetujui atau membatalkan satu baris detail pertemuan. */
export async function setKaprodiValidation(attendanceId: string, validated: boolean) {
  return api<{ ok: boolean; attendanceId: string; kaprodiValidated: boolean }>("/attendance/kaprodi/validate", {
    method: "POST",
    body: { attendanceId, validated },
  });
}

/** Kaprodi menyetujui atau membatalkan seluruh pengajar eligible pada satu pertemuan. */
export async function setKaprodiSessionValidation(args: {
  sesiId: string;
  tanggal: string;
  pertemuanKe: number | null;
  validated: boolean;
}) {
  return api<{ ok: boolean; sesiId: string; updated: number; eligible: number }>(
    "/attendance/kaprodi/validate-session",
    {
      method: "POST",
      body: args,
    },
  );
}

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

export function initials(name: string) {
  return name
    .replace(/[^\p{L}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function prodiLabel(nama?: string) {
  return nama ? ` prodi ${nama}` : "";
}

export function lastPertemuan(kelas: RecapClass) {
  return (kelas.sessions || []).reduce((max, s) => Math.max(max, s.pertemuanKe ?? 0), 0);
}

export function validasiBadge(total: number, validated: number) {
  if (!total) return { label: "Belum ada catatan", className: "badge-muted" };
  if (validated === total) return { label: "Tervalidasi KM", className: "badge-success" };
  return { label: "Menunggu KM", className: "badge-warning" };
}

export function insentifBadge(total: number, siapInsentif: number) {
  if (!total) return { label: "Belum ada catatan", className: "badge-muted" };
  if (siapInsentif === total) return { label: "Disetujui kaprodi", className: "badge-success" };
  return { label: "Belum disetujui kaprodi", className: "badge-warning" };
}
