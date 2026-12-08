import { api, fileUrl } from "./api";

export type SiteContentData = {
  hero: Record<string, any>;
  about: Record<string, any>;
  facilities: Record<string, any>;
  gallery: { title: string; note: string; credit: string; items: any[] };
  menu: { title: string; note: string; items: any[] };
  pages: Record<string, { eyebrow: string; title: string; note: string }>;
};

export type SiteSettingsData = {
  institusi: string;
  prodi: string;
  pengelola: string;
  lokasi: string;
  alamat: string;
  email: string;
  telepon: string;
  jamLayanan: string;
  mapsUrl: string;
  catatan: string;
};

/** Konten publik tanpa garda: aman dipanggil dari halaman informasi. */
export async function getSiteContent(): Promise<SiteContentData | null> {
  try {
    return await api<SiteContentData>("/public/content", {}, false);
  } catch {
    return null;
  }
}

export async function getSiteSettings(): Promise<SiteSettingsData | null> {
  try {
    return await api<SiteSettingsData>("/public/settings", {}, false);
  } catch {
    return null;
  }
}

/**
 * Foto publik dapat berasal dari folder statis Next (`/images`) atau unggahan
 * API (`/uploads`). Hanya unggahan yang perlu dipetakan ke alamat API.
 */
export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("http") || path.startsWith("/images/")) return path;
  return fileUrl(path);
}
