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

export function roleLabel(role?: string | null) {
  if (!role) return "-";
  return ROLE_LABEL[role] || role;
}

export function subRoleLabel(sub?: string | null) {
  if (!sub) return "-";
  return SUB_ROLE_LABEL[sub] || sub;
}

/** Gabungan label peran utama + sub-peran, mis. "Pengguna (Mahasiswa)". */
export function roleWithSubLabel(role?: string | null, subRoles?: string[] | null) {
  const base = roleLabel(role);
  const subs = (subRoles || []).map(subRoleLabel).filter((s) => s !== "-");
  return subs.length ? `${base} (${subs.join(", ")})` : base;
}