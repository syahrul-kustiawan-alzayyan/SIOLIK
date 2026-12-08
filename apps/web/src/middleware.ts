import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = ["/", "/login", "/manifest.webmanifest", "/favicon.ico", "/icon.svg", "/apple-icon.png"];

const ROLE_RULES: { prefix: string; roles: string[] }[] = [
  { prefix: "/koordinator", roles: ["ADMIN_SYSTEM", "COORDINATOR"] },
  { prefix: "/dekan", roles: ["DEKAN"] },
  { prefix: "/courses", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "DEKAN"] },
  { prefix: "/attendance/admin", roles: ["ADMIN_SYSTEM", "LEADER"] },
  { prefix: "/attendance/validate", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN"] },
  { prefix: "/attendance", roles: ["ADMIN_SYSTEM", "USER", "INSTRUKTUR", "ASISTEN_DOSEN", "KAPRODI", "DEKAN"] },
  { prefix: "/instruktur/matakuliah", roles: ["INSTRUKTUR", "ASISTEN_DOSEN", "USER"] },
  { prefix: "/instruktur", roles: ["INSTRUKTUR", "ASISTEN_DOSEN"] },
  { prefix: "/bookings", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "DEKAN"] },
  { prefix: "/issues", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "KAPRODI", "DEKAN"] },
  { prefix: "/dashboard", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER"] },
  { prefix: "/staff", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "INSTRUKTUR", "ASISTEN_DOSEN", "LEADER", "KAPRODI", "DEKAN"] },
  { prefix: "/dosen", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "DEKAN"] },
  { prefix: "/users", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/periode", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/konten", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/pengaturan", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/audit", roles: ["ADMIN_SYSTEM"] },
  { prefix: "/labs", roles: ["ADMIN_SYSTEM", "COORDINATOR", "DEKAN"] },
  { prefix: "/inventory", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN", "DEKAN"] },
  { prefix: "/reports", roles: ["ADMIN_SYSTEM", "LEADER"] },
  { prefix: "/prodi", roles: ["ADMIN_SYSTEM", "LEADER"] },
  { prefix: "/kaprodi", roles: ["ADMIN_SYSTEM", "LEADER", "KAPRODI"] },
  { prefix: "/insentif", roles: ["ADMIN_SYSTEM", "LEADER", "KAPRODI", "DEKAN", "INSTRUKTUR", "ASISTEN_DOSEN"] },
  { prefix: "/notifications", roles: ["ADMIN_SYSTEM", "COORDINATOR", "USER", "LEADER", "INSTRUKTUR", "ASISTEN_DOSEN", "KAPRODI", "DEKAN"] },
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
      // Setiap peran dengan dasbor khusus kembali ke dasbornya masing-masing,
      // agar tidak terjadi redirect berulang ke /dashboard yang juga dilarang.
      url.pathname = ["INSTRUKTUR", "ASISTEN_DOSEN"].includes(role)
        ? "/instruktur"
        : role === "KAPRODI"
          ? "/kaprodi"
          : role === "DEKAN"
            ? "/dekan"
            : "/dashboard";
      url.searchParams.set("denied", "1");
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
