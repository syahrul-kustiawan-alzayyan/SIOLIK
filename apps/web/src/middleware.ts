import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = [
  "/",
  "/login",
  "/attendance/validate",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon.svg",
  "/apple-icon.png",
];

const ROLE_RULES: { prefix: string; roles: string[] }[] = [
  { prefix: "/koordinator", roles: ["ADMIN_SYSTEM", "COORDINATOR"] },
  { prefix: "/courses", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"] },
  { prefix: "/attendance/admin", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/attendance", roles: ["ADMIN_SYSTEM", "INSTRUKTUR", "KAPRODI"] },
  { prefix: "/instruktur/matakuliah", roles: ["INSTRUKTUR"] },
  { prefix: "/instruktur", roles: ["INSTRUKTUR"] },
  { prefix: "/bookings", roles: ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR"] },
  { prefix: "/issues", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"] },
  { prefix: "/dashboard", roles: ["ADMIN_SYSTEM", "COORDINATOR"] },
  { prefix: "/staff", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"] },
  { prefix: "/dosen", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"] },
  { prefix: "/users", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/periode", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/konten", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/pengaturan", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/audit", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/labs", roles: ["ADMIN_SYSTEM", "COORDINATOR"] },
  { prefix: "/inventory", roles: ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR"] },
  { prefix: "/reports", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/prodi", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/kaprodi", roles: ["ADMIN_SYSTEM", "KAPRODI"] },
  { prefix: "/insentif", roles: ["ADMIN_SYSTEM", "KAPRODI", "INSTRUKTUR"] },
  { prefix: "/notifications", roles: ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR", "KAPRODI"] },
];

function decodeRole(token?: string): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const json = decodeURIComponent(
      Array.from(atob(padded))
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    return JSON.parse(json).role || null;
  } catch {
    return null;
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // KM kelas dapat memindai QR dan memvalidasi kehadiran tanpa perlu login.
  // Halaman validasi diakses langsung setelah memindai gambar QR instruktur di layar lab.
  if (pathname === "/attendance/validate" || pathname.startsWith("/attendance/validate/")) {
    return NextResponse.next();
  }

  if (
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith("/informasi") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/uploads") ||
    pathname.startsWith("/templates") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/brand") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/background") ||
    pathname.startsWith("/newbackground") ||
    pathname.startsWith("/apple-icon")
  ) {
    return NextResponse.next();
  }

  const access = req.cookies.get("access_token")?.value;
  const refresh = req.cookies.get("refresh_token")?.value;
  if (!access && !refresh) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  const role = decodeRole(access);
  if (role) {
    const rule = ROLE_RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
    if (rule && !rule.roles.includes(role)) {
      const url = req.nextUrl.clone();
      url.pathname = role === "INSTRUKTUR" ? "/instruktur" : role === "KAPRODI" ? "/kaprodi" : "/dashboard";
      url.searchParams.set("denied", "1");
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
