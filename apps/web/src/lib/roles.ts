/** Label peran pengguna untuk tampilan (sidebar, profil, tabel). */
export const ROLE_LABEL: Record<string, string> = {
  ADMIN_SYSTEM: "Admin sistem",
  COORDINATOR: "Koordinator lab",
  LEADER: "Pimpinan",
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten dosen",
  KAPRODI: "Kepala Prodi",
  USER: "Pengguna",
};

/** Label sub-peran akun (dipakai bersama peran utama). */
export const SUB_ROLE_LABEL: Record<string, string> = {
  DOSEN: "Dosen",
  MAHASISWA: "Mahasiswa",
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten dosen",
};

/** Kelompok pengguna: tetap (tidak terikat periode) atau per-periode. */
export const PER_PERIODE_ROLES = ["INSTRUKTUR", "ASISTEN_DOSEN"];
export const PERMANENT_ROLES = [
  "ADMIN_SYSTEM",
  "COORDINATOR",
  "KAPRODI",
  "LEADER",
  "USER",
];

export const SCOPE_LABEL = {
  TETAP: "Pengguna tetap",
  PER_PERIODE: "Pengguna periode",
} as const;

/** Apakah peran ini terikat periode (instruktur/asisten dosen)? */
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