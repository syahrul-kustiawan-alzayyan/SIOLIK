/** Label peran pengguna untuk tampilan (sidebar, profil, tabel). */
export const ROLE_LABEL: Record<string, string> = {
  ADMIN_SYSTEM: "Admin sistem",
  COORDINATOR: "Koordinator lab",
  INSTRUKTUR: "Instruktur",
  KAPRODI: "Kepala Prodi",
  DEKAN: "Dekan",
};

/** Kelompok pengguna: tetap (tidak terikat periode) atau per-periode. */
export const PER_PERIODE_ROLES = ["INSTRUKTUR"];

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
