/**
 * Frontend dan API kini satu origin (Laravel + Inertia), jadi seluruh permintaan
 * JSON diarahkan ke prefix /api pada domain yang sama. Tidak ada CORS dan cookie
 * httpOnly otomatis terkirim tanpa `credentials: "include"` lintas origin.
 */
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE}/auth/refresh`, { method: "POST", credentials: "include" })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        setTimeout(() => {
          refreshInFlight = null;
        }, 0);
      });
  }
  return refreshInFlight;
}

type Options = Omit<RequestInit, "body" | "query"> & { body?: any; query?: Record<string, string | undefined> };

/** Dedupe permintaan GET identik yang berjalan bersamaan (mis. efek ganda
 * React StrictMode di pengembangan atau beberapa komponen dengan data sama). */
const inFlightGets = new Map<string, Promise<any>>();

async function requestApi<T>(
  path: string,
  url: string,
  options: Omit<Options, "body" | "query"> & { body?: any },
  isForm: boolean,
  retry: boolean,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? options.body
            : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("Tidak dapat menghubungi server. Periksa koneksi Anda.", 0);
  }

  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    if (await tryRefresh()) return requestApi<T>(path, url, options, isForm, false);
    if (
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/login") &&
      !window.location.pathname.startsWith("/attendance/validate")
    ) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
    throw new ApiError("Sesi berakhir, silakan masuk kembali.", 401);
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const message =
      (data && typeof data === "object" && (Array.isArray(data.message) ? data.message.join(", ") : data.message)) ||
      "Permintaan gagal diproses.";
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

export function api<T = any>(path: string, options: Options = {}, retry = true): Promise<T> {
  const { body, headers, query, ...rest } = options;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let url = `${API_BASE}${path}`;
  if (query && Object.keys(query).length > 0) {
    const params = Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    if (params) url += (url.includes("?") ? "&" : "?") + params;
  }
  const requestOptions = { ...rest, headers, body };
  const method = (rest.method || "GET").toUpperCase();
  if (method === "GET" && body === undefined) {
    const key = `${retry ? "r" : "n"}|${url}`;
    const pending = inFlightGets.get(key);
    if (pending) return pending as Promise<T>;
    const promise = requestApi<T>(path, url, requestOptions, false, retry).finally(() => {
      if (inFlightGets.get(key) === promise) inFlightGets.delete(key);
    });
    inFlightGets.set(key, promise);
    return promise;
  }
  return requestApi<T>(path, url, requestOptions, isForm, retry);
}

export async function uploadFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  return api<{ url: string; filename: string; size: number }>("/files/upload", { method: "POST", body: form });
}

/** Unggah berkas lamaran publik (tanpa sesi masuk). */
export async function uploadPublicFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  return api<{ url: string; filename: string; size: number }>("/public/files/upload", { method: "POST", body: form }, false);
}

export function fileUrl(path?: string | null) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  // Tautan unduhan (mis. hyperlink Excel) memerlukan URL absolut; berkas
  // unggahan tetap disajikan dari origin yang sama dengan aplikasi.
  let origin = "";
  if (/^https?:\/\//.test(API_BASE)) {
    try {
      origin = new URL(API_BASE).origin;
    } catch {
      origin = "";
    }
  }
  if (!origin && typeof window !== "undefined") {
    origin = window.location.origin;
  }
  return origin ? `${origin}${normalized}` : normalized;
}

const PERIOD_BY_USER_KEY = "labops.periodeByUser";

function readPeriodByUser(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PERIOD_BY_USER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writePeriodByUser(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PERIOD_BY_USER_KEY, JSON.stringify(map));
  } catch {
    /* abaikan jika localStorage tidak tersedia */
  }
}

/** Mengembalikan ID user yang sedang login dari localStorage. Diset saat login. */
export function getLoginUserId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("labops.userId") || null;
  } catch {
    return null;
  }
}

/** Kunci localStorage untuk pilihan periode per user. Pilihan periode disimpan
 * sebagai objek `{ userId: periodeId }` di satu kunci localStorage, sehingga
 * pilihan periode pada satu user (mis. kaprodi TIF) tidak menimpa pilihan
 * user lain (mis. kaprodi SIS) meski berperan sama (KAPRODI). */
export function periodeStorageKey(userId?: string): string {
  const u = (userId || "").trim();
  return u ? `labops.selectedPeriodeId:${u}` : "labops.selectedPeriodeId";
}

/** Mengembalikan ID periode yang dipilih untuk sebuah user dari localStorage.
 * Jika userId tidak disertakan, dibaca dari `labops.userId` (yang diset saat
 * login). Setiap user memiliki pilihan periode sendiri yang tidak saling
 * mempengaruhi user lain. */
export function getSelectedPeriodeId(userId?: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const resolvedUserId = userId || getLoginUserId() || "";
    if (!resolvedUserId) return null;
    return readPeriodByUser()[resolvedUserId] || null;
  } catch {
    return null;
  }
}

/** Menyimpan pilihan periode untuk sebuah user ke localStorage. */
export function setSelectedPeriodeId(userId: string, periodeId: string): void {
  if (typeof window === "undefined") return;
  const map = readPeriodByUser();
  map[userId] = periodeId;
  writePeriodByUser(map);
}

/** Menghapus pilihan periode untuk sebuah user dari localStorage. */
export function removeSelectedPeriodeId(userId: string): void {
  if (typeof window === "undefined") return;
  const map = readPeriodByUser();
  delete map[userId];
  writePeriodByUser(map);
}

/** Menambahkan parameter periodeId ke URL query jika ada periode yang dipilih.
 * Pilihan periode difilter per user melalui getSelectedPeriodeId. */
export function withPeriode(params: Record<string, string | undefined>): Record<string, string | undefined> {
  const periodeId = getSelectedPeriodeId();
  if (periodeId) params.periodeId = periodeId;
  return params;
}
