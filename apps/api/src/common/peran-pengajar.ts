/** Peran pengajar efektif dari peran utama atau sub-peran akun. */
export function peranPengajar(user: {
  role?: string | null;
  subRoles?: string[] | null;
}): "INSTRUKTUR" | "ASISTEN_DOSEN" | null {
  if (user.role === "INSTRUKTUR") return "INSTRUKTUR";
  if (user.role === "ASISTEN_DOSEN") return "ASISTEN_DOSEN";
  if (user.subRoles?.includes("INSTRUKTUR")) return "INSTRUKTUR";
  if (user.subRoles?.includes("ASISTEN_DOSEN")) return "ASISTEN_DOSEN";
  return null;
}
