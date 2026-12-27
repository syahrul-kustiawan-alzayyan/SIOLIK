import { api, fileUrl } from "./api";

export type PrestasiItem = {
  title: string;
  student: string;
  year: string;
  level: string;
  description: string;
  image: string;
};

export type PrestasiContent = {
  title: string;
  note: string;
  items: PrestasiItem[];
};

export type SiteContentData = {
  hero: Record<string, any>;
  about: Record<string, any>;
  facilities: Record<string, any>;
  gallery: { title: string; note: string; credit: string; items: any[] };
  prestasi: PrestasiContent;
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

let contentInFlight: { startedAt: number; promise: Promise<SiteContentData | null> } | null = null;
let settingsInFlight: { startedAt: number; promise: Promise<SiteSettingsData | null> } | null = null;

/** Cache singkat + dedupe permintaan: PublicShell, halaman, dan hook copy
 * sering meminta konten/pengaturan yang sama pada saat yang bersamaan. */
const SITE_CACHE_TTL = 10_000;

/** Konten publik tanpa garda: aman dipanggil dari halaman informasi. */
export function getSiteContent(): Promise<SiteContentData | null> {
  const now = Date.now();
  if (!contentInFlight || now - contentInFlight.startedAt > SITE_CACHE_TTL) {
    const promise = api<SiteContentData>("/public/content", {}, false).catch(() => null);
    const entry = { startedAt: now, promise };
    contentInFlight = entry;
    promise.then((value) => {
      if (!value && contentInFlight === entry) contentInFlight = null;
    });
  }
  return contentInFlight.promise;
}

export function getSiteSettings(): Promise<SiteSettingsData | null> {
  const now = Date.now();
  if (!settingsInFlight || now - settingsInFlight.startedAt > SITE_CACHE_TTL) {
    const promise = api<SiteSettingsData>("/public/settings", {}, false).catch(() => null);
    const entry = { startedAt: now, promise };
    settingsInFlight = entry;
    promise.then((value) => {
      if (!value && settingsInFlight === entry) settingsInFlight = null;
    });
  }
  return settingsInFlight.promise;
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
