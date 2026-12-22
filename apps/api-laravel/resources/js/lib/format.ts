/** Dua huruf awal nama untuk avatar. Aman untuk nama null/undefined. */
export function initials(name?: string | null) {
  if (!name) return "";
  return name
    .replace(/[^\p{L}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** Tanggal pendek Indonesia, mis. "09 Des 2026". */
export function fmtDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Tanggal sesi (YYYY-MM-DD) tanpa pergeseran zona waktu. */
export function formatTanggal(dateStr: string | null) {
  if (!dateStr) return "-";
  return new Date(`${dateStr.slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Kelas badge warna berdasarkan persentase kehadiran. */
export function attendanceBadge(total: number, pct: number) {
  if (!total) return "badge-muted";
  if (pct >= 80) return "badge-success";
  if (pct >= 50) return "badge-warning";
  return "badge-danger";
}

/** Ganti em dash dari data lama agar tampilan konsisten memakai tanda hubung. */
export function cleanText(value: string | null | undefined) {
  return (value ?? "").replace(/\u2014/g, "-");
}
