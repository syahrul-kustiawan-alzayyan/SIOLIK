/** Peran pengajar efektif dari peran utama akun. Dosen/asisten bukan akun. */
export function peranPengajar(user: {
  role?: string | null;
  subRoles?: string[] | null;
}): "INSTRUKTUR" | null {
  if (user.role === "INSTRUKTUR") return "INSTRUKTUR";
  if (user.subRoles?.includes("INSTRUKTUR")) return "INSTRUKTUR";
  return null;
}
