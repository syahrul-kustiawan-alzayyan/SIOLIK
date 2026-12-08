"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { getSiteContent, getSiteSettings } from "@/lib/site";
import { BrandIcon } from "./Brand";
import { Icon } from "./Icon";

const LINKS = [
  { href: "/informasi/jadwal", label: "Jadwal Lab" },
  { href: "/informasi/peminjaman", label: "Peminjaman" },
  { href: "/informasi/kendala", label: "Kendala" },
  { href: "/informasi/rekrutmen", label: "Rekrutmen" },
];

/**
 * Kerangka halaman publik: navigasi informasi laboratorium dan footer.
 * Dipakai oleh halaman awal dan halaman informasi khusus.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<any>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [links, setLinks] = useState(LINKS);
  const [settings, setSettings] = useState<any>(null);

  useEffect(() => {
    api<{ user: any }>("/auth/me", {}, false)
      .then((d) => setMe(d.user))
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    getSiteContent().then((content) => {
      const items = content?.menu?.items?.filter((item) => item?.enabled !== false) ?? [];
      if (items.length > 0) {
        setLinks(items.map((item) => ({ href: item.href, label: item.label })));
      }
    });
    getSiteSettings().then(setSettings);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Navigasi informasi">
        <Link href="/" className="brand-inline" aria-label="SIOLIK - Beranda informasi">
          <span className="rail-mark rail-mark-image" aria-hidden="true">
            <BrandIcon size={32} priority />
          </span>
          <span>
            <span className="brand-name">SIOLIK</span>
            <span className="brand-sub">Ilkom ITG</span>
          </span>
        </Link>

        <button
          type="button"
          className="landing-nav-toggle"
          onClick={() => setMenuOpen((v) => !v)}
          aria-controls="landing-nav-links"
          aria-expanded={menuOpen}
        >
          <Icon name={menuOpen ? "close" : "menu"} size={18} />
          Menu
        </button>

        <div
          id="landing-nav-links"
          className={`landing-nav-links ${menuOpen ? "is-open" : ""}`}
        >
          {links.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`landing-nav-link ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
          {me ? (
            <Link href="/dashboard" className="btn btn-sm">
              Buka dasbor
            </Link>
          ) : (
            <Link href="/login" className="btn btn-sm">
              Masuk
            </Link>
          )}
        </div>
      </nav>

      <main id="konten">{children}</main>

      <footer className="landing-foot">
        <div className="landing-foot-inner">
          <span>© 2026 {settings?.pengelola || "Laboratorium Ilmu Komputer"} · {settings?.institusi || "Institut Teknologi Garut"}</span>
          <span>SIOLIK · sistem operasional laboratorium</span>
        </div>
      </footer>
    </div>
  );
}
