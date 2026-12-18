/**
 * Kelompok pengguna.
 *
 * - TETAP: admin sistem, koordinator, dan kaprodi. Tidak terikat periode dan
 *   tidak pernah dinonaktifkan otomatis.
 * - PER_PERIODE: instruktur. Terikat pada satu periode; akunnya dinonaktifkan
 *   otomatis ketika periodenya berakhir.
 */

/** Peran pengguna yang terikat periode. */
export const PER_PERIODE_ROLES = ["INSTRUKTUR"] as const;

/** Peran pengguna tetap (tidak terikat periode). */
export const PERMANENT_ROLES = ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"] as const;

export type UserScopeValue = "TETAP" | "PER_PERIODE";

/** Tentukan kelompok pengguna dari peran utamanya. */
export function scopeFromRole(role?: string | null): UserScopeValue {
  return (PER_PERIODE_ROLES as readonly string[]).includes(role || "")
    ? "PER_PERIODE"
    : "TETAP";
}

export function isPerPeriodeRole(role?: string | null): boolean {
  return scopeFromRole(role) === "PER_PERIODE";
}

/** Ringkasan periode untuk ditampilkan bersama akun pengguna. */
export const PERIODE_SUMMARY = {
  select: {
    id: true,
    nama: true,
    kode: true,
    status: true,
    isCurrent: true,
    tanggalMulai: true,
    tanggalSelesai: true,
  },
} as const;

/**
 * Periode dianggap masih berjalan bila statusnya AKTIF dan tanggal
 * kalender Jakarta hari ini belum melewati tanggal selesai.
 */
export function periodeBerjalan(periode?: {
  status?: string | null;
  tanggalSelesai?: Date | string | null;
  deletedAt?: Date | string | null;
} | null): boolean {
  if (!periode) return false;
  if (periode.deletedAt) return false;
  if (periode.status !== "AKTIF") return false;
  if (!periode.tanggalSelesai) return true;
  const end = new Date(periode.tanggalSelesai);
  if (Number.isNaN(end.getTime())) return true;
  // Batas akhir dihitung sampai akhir hari kalender (zona operasional = WIB),
  // sehingga periode yang selesai hari ini masih dianggap berjalan.
  const batas = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 1),
  );
  return batas.getTime() > Date.now();
}

/**
 * Apakah akun boleh dipakai berdasarkan periodenya?
 *
 * Akun per-periode hanya boleh mengakses sistem ketika periodenya masih
 * berjalan (status AKTIF dan belum melewati tanggal selesai), sehingga
 * penonaktifan otomatis tetap berlaku meski rekonsiliasi berkala belum jalan.
 * Akun tetap selalu dianggap lolos pemeriksaan periode.
 */
export function isPeriodeAkunAktif(user: {
  role?: string | null;
  scope?: string | null;
  periode?: { status?: string | null; tanggalSelesai?: Date | string | null; deletedAt?: Date | string | null } | null;
}): boolean {
  const terikatPeriode = user.scope === "PER_PERIODE" || isPerPeriodeRole(user.role);
  if (!terikatPeriode) return true;
  return periodeBerjalan(user.periode);
}

/** Label kelompok pengguna untuk tampilan. */
export const SCOPE_LABEL: Record<UserScopeValue, string> = {
  TETAP: "Pengguna tetap",
  PER_PERIODE: "Pengguna periode",
};