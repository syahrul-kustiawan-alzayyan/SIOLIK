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
      <header className="landing-topbar">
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
      </header>

      <main id="konten">{children}</main>

      <footer className="landing-foot">
        <div className="landing-foot-inner">
          <div className="foot-identity">
            <span className="rail-mark rail-mark-image" aria-hidden="true">
              <BrandIcon size={30} priority />
            </span>
            <span>
              <span className="foot-brand-name">SIOLIK</span>
              <span className="foot-brand-sub">Institut Teknologi Garut</span>
            </span>
          </div>

          <div className="foot-contact">
            <div className="foot-contact-item">
              <Icon name="prodi" size={18} />
              <span className="foot-contact-label">Program studi</span>
              <span className="foot-contact-value">{settings?.prodi || "Ilmu Komputer"}</span>
            </div>
            <div className="foot-contact-item">
              <Icon name="staff" size={18} />
              <span className="foot-contact-label">Pengelola</span>
              <span className="foot-contact-value">{settings?.pengelola || "Fakultas Ilmu Komputer"}</span>
            </div>
            <div className="foot-contact-item">
              <Icon name="clock" size={18} />
              <span className="foot-contact-label">Lokasi</span>
              <span className="foot-contact-value">{settings?.lokasi || "Kampus ITG, Garut"}</span>
            </div>
          </div>

          <p className="foot-copy">
            © 2026 <strong>{settings?.pengelola || "Fakultas Ilmu Komputer"}</strong> ·{" "}
            <strong>{settings?.institusi || "Institut Teknologi Garut"}</strong>
            <br />
            SIOLIK · Sistem Informasi Operasional Laboratorium
          </p>
        </div>
      </footer>
    </div>
  );
}
