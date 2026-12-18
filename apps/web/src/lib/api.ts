export const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");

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

export async function api<T = any>(path: string, options: Options = {}, retry = true): Promise<T> {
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
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      credentials: "include",
      headers: {
        ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(headers || {}),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Tidak dapat menghubungi server. Periksa koneksi Anda.", 0);
  }

  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    if (await tryRefresh()) return api<T>(path, { ...options, query }, false);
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
  return path.startsWith("http") ? path : `${API_BASE}${path}`;
}

const PERIOD_BY_ROLE_KEY = "labops.periodeByRole";

function readPeriodByRole(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PERIOD_BY_ROLE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writePeriodByRole(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PERIOD_BY_ROLE_KEY, JSON.stringify(map));
  } catch {
    /* abaikan jika localStorage tidak tersedia */
  }
}

/** Kunci localStorage untuk pilihan periode per role. Pilihan periode
 * disimpan sebagai objek `{ role: periodeId }` di satu kunci localStorage,
 * sehingga pilihan periode pada satu peran (mis. koordinator) tidak
 * menimpa pilihan peran lain (mis. kaprodi). */
export function periodeStorageKey(role?: string): string {
  const r = (role || "").trim();
  return r ? `labops.selectedPeriodeId:${r}` : "labops.selectedPeriodeId";
}

/** Mengembalikan ID periode yang dipilih untuk sebuah role dari localStorage.
 * Jika role tidak disertakan, dibaca dari `labops.userRole` (yang diset saat
 * login). Setiap role memiliki pilihan periode sendiri yang tidak saling
 * mempengaruhi role lain. */
export function getSelectedPeriodeId(role?: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const resolvedRole = role || localStorage.getItem("labops.userRole") || "";
    if (!resolvedRole) return null;
    return readPeriodByRole()[resolvedRole] || null;
  } catch {
    return null;
  }
}

/** Menyimpan pilihan periode untuk sebuah role ke localStorage. */
export function setSelectedPeriodeId(role: string, periodeId: string): void {
  if (typeof window === "undefined") return;
  const map = readPeriodByRole();
  map[role] = periodeId;
  writePeriodByRole(map);
}

/** Menghapus pilihan periode untuk sebuah role dari localStorage. */
export function removeSelectedPeriodeId(role: string): void {
  if (typeof window === "undefined") return;
  const map = readPeriodByRole();
  delete map[role];
  writePeriodByRole(map);
}

/** Menambahkan parameter periodeId ke URL query jika ada periode yang dipilih.
 * Pilihan periode difilter per role melalui getSelectedPeriodeId. */
export function withPeriode(params: Record<string, string | undefined>): Record<string, string | undefined> {
  const periodeId = getSelectedPeriodeId();
  if (periodeId) params.periodeId = periodeId;
  return params;
}
