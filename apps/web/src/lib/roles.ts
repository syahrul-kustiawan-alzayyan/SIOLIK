/** Label peran pengguna untuk tampilan (sidebar, profil, tabel). */
export const ROLE_LABEL: Record<string, string> = {
  ADMIN_SYSTEM: "Admin sistem",
  COORDINATOR: "Koordinator lab",
  INSTRUKTUR: "Instruktur",
  KAPRODI: "Kepala Prodi",
};

/** Label sub-peran akun (data lama; dosen & asisten kini berupa data teks). */
export const SUB_ROLE_LABEL: Record<string, string> = {};

/** Kelompok pengguna: tetap (tidak terikat periode) atau per-periode. */
export const PER_PERIODE_ROLES = ["INSTRUKTUR"];
export const PERMANENT_ROLES = ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"];

export const SCOPE_LABEL = {
  TETAP: "Pengguna tetap",
  PER_PERIODE: "Pengguna periode",
} as const;

/** Apakah peran ini terikat periode (instruktur)? */
export function isPerPeriodeRole(role?: string | null) {
  return PER_PERIODE_ROLES.includes(role || "");
}

export function roleLabel(role?: string | null) {
  if (!role) return "-";
  return ROLE_LABEL[role] || role;
}

export function subRoleLabel(sub?: string | null) {
  if (!sub) return "-";
  return SUB_ROLE_LABEL[sub] || sub;
}
