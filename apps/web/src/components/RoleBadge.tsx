import { Icon, type IconName } from "@/components/Icon";

type PeranMeta = {
  label: string;
  tone: string;
  icon: IconName;
};

const PERAN_META: Record<string, PeranMeta> = {
  INSTRUKTUR: { label: "Instruktur", tone: "instruktur", icon: "book" },
  ASISTEN_DOSEN: { label: "Asisten dosen", tone: "asisten", icon: "users" },
};

/**
 * Data peran datang dalam beberapa bentuk: enum `ASISTEN_DOSEN`, label
 * "Asisten dosen", atau "asisten dosen" dari rekap kaprodi. Semuanya
 * dinormalkan agar memakai badge yang sama.
 */
function normalizePeran(peran?: string | null) {
  const key = (peran || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (key === "ASISTEN" || key === "ASDOS") return "ASISTEN_DOSEN";
  return key;
}

/**
 * Badge peran pengajar dengan bentuk pil yang sama: instruktur biru dan asisten
 * dosen oranye. Perbedaan warna membuat peran langsung terbaca, sementara
 * bentuk yang seragam menjaga tampilan daftar tim tetap konsisten.
 */
export function RoleBadge({
  peran,
  className,
}: {
  peran?: string | null;
  className?: string;
}) {
  const key = normalizePeran(peran);
  const meta = PERAN_META[key];
  const tone = meta?.tone ?? "lainnya";
  const label = meta?.label ?? (peran ? peran.replace(/_/g, " ") : "Lainnya");

  return (
    <span className={`role-badge role-badge-${tone}${className ? ` ${className}` : ""}`}>
      <Icon name={meta?.icon ?? "info"} size={11} strokeWidth={2} />
      {label}
    </span>
  );
}
