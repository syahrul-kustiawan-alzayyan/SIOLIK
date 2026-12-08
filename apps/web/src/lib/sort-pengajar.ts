/**
 * Urutan tampil pengajar pada daftar gabungan: instruktur selalu di atas
 * asisten dosen. Nama diurutkan alfabetis di dalam peran yang sama agar
 * daftar tetap stabil dari satu render ke render berikutnya.
 */
const PERAN_ORDER: Record<string, number> = {
  INSTRUKTUR: 0,
  ASISTEN_DOSEN: 1,
};

type Pengajar = {
  peran?: string | null;
  nama?: string | null;
};

export function urutanPeran(peran?: string | null) {
  const key = (peran || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (key === "ASISTEN" || key === "ASDOS") return PERAN_ORDER.ASISTEN_DOSEN;
  return PERAN_ORDER[key] ?? 2;
}

export function sortPengajar<T extends Pengajar>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) =>
      urutanPeran(a.peran) - urutanPeran(b.peran) ||
      String(a.nama || "").localeCompare(String(b.nama || ""), "id"),
  );
}
