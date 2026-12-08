import { API_BASE, ApiError, api } from "./api";

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, rows: Record<string, any>[]) {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: any) => {
    const s = v == null ? "" : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.join(",")];
  for (const r of rows) lines.push(headers.map((h) => escape(r[h])).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  saveBlob(filename, blob);
}

function filenameFromDisposition(header: string | null, fallback: string) {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* gunakan fallback */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : fallback;
}

/**
 * Mengunduh berkas biner dari API (mis. Excel) dengan cookie sesi yang sama.
 * Bila token sudah kedaluwarsa, panggil ulang `/auth/me` agar mekanisme refresh
 * pada `api()` berjalan, lalu coba sekali lagi.
 */
export async function downloadApiFile(path: string, fallbackName: string) {
  const url = `${API_BASE}${path}`;
  let res = await fetch(url, { credentials: "include" });
  if (res.status === 401) {
    await api("/auth/me");
    res = await fetch(url, { credentials: "include" });
  }
  if (!res.ok) {
    let message = "Berkas gagal diunduh.";
    try {
      const data = await res.json();
      message = data?.message || message;
    } catch {
      /* respons bukan JSON */
    }
    throw new ApiError(message, res.status);
  }
  const blob = await res.blob();
  const filename = filenameFromDisposition(res.headers.get("Content-Disposition"), fallbackName);
  saveBlob(filename, blob);
  return filename;
}
