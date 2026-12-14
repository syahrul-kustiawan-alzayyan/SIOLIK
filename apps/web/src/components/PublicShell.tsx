"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { getSiteContent, getSiteSettings } from "@/lib/site";
import { BrandIcon } from "./Brand";
import { Icon } from "./Icon";

const LINKS = [
  { href: "/informasi/jadwal", label: "Jadwal Lab" },
  { href: "/informasi/peminjaman", label: "Peminjaman Lab" },
  { href: "/informasi/kendala", label: "Pelaporan Kendala" },
  { href: "/informasi/rekrutmen", label: "Rekrutmen" },
];

/**
 * Kerangka halaman publik: top-bar informasi laboratorium dan footer.
 * Dipakai oleh halaman awal dan halaman informasi khusus.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLDivElement>(null);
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

  // Klik di luar menu untuk menutup dropdown.
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Tutup dengan tombol Escape.
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  const toggleMenu = useCallback(() => setMenuOpen((v) => !v), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Navigasi informasi" ref={navRef}>
        <Link href="/" className="brand-inline" aria-label="SIOLIK - Beranda informasi">
          <span className="rail-mark rail-mark-image" aria-hidden="true">
            <BrandIcon size={32} priority />
          </span>
          <span>
            <span className="brand-name">SIOLIK</span>
            <span className="brand-sub">Ilkom ITG</span>
          </span>
        </Link>

        <span className="landing-nav-category">Informasi &amp; Layanan</span>

        <div className="landing-nav-links-desktop">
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
            <Link href="/login" className="btn btn-primary">
              Masuk
            </Link>
          )}
        </div>

        <button
          type="button"
          className="landing-nav-toggle"
          onClick={toggleMenu}
          aria-controls="landing-nav-dropdown"
          aria-expanded={menuOpen}
        >
          <Icon name={menuOpen ? "close" : "menu"} size={18} />
          Menu
        </button>

        {menuOpen && (
          <div id="landing-nav-dropdown" className="landing-nav-dropdown">
            {links.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`landing-nav-dropdown-link ${active ? "is-active" : ""}`}
                  onClick={closeMenu}
                  aria-current={active ? "page" : undefined}
                >
                  {link.label}
                </Link>
              );
            })}
            <div className="landing-nav-dropdown-divider" />
            {me ? (
              <Link
                href="/dashboard"
                className="landing-nav-dropdown-link btn-link"
                onClick={closeMenu}
              >
                Buka dasbor
              </Link>
            ) : (
              <Link
                href="/login"
                className="landing-nav-dropdown-link btn-link"
                onClick={closeMenu}
              >
                Masuk
              </Link>
            )}
          </div>
        )}
      </nav>

      <main id="konten">{children}</main>

      <footer className="landing-foot">
        <div className="landing-foot-inner">
          <span className="foot-brand">
            <BrandIcon size={28} priority />
            <span>
              <span className="foot-brand-name">SIOLIK</span>
              <span className="foot-brand-sub">Institute Teknologi Garut</span>
            </span>
          </span>
          <div className="foot-cols">
            <div className="foot-col">
              <span className="foot-col-title">Program Studi</span>
              <span className="foot-col-value">Ilmu Komputer</span>
            </div>
            <div className="foot-col">
              <span className="foot-col-title">Pengelola</span>
              <span className="foot-col-value">
                {settings?.pengelola || "Fakultas Ilmu Komputer"}
              </span>
            </div>
            <div className="foot-col">
              <span className="foot-col-title">Lokasi</span>
              <span className="foot-col-value">Kampus ITG, Garut</span>
            </div>
          </div>
          <div className="foot-social">
            <a href="#" aria-label="YouTube" target="_blank" rel="noreferrer">
              <Icon name="external" size={16} />
            </a>
            <a href="#" aria-label="Instagram" target="_blank" rel="noreferrer">
              <Icon name="external" size={16} />
            </a>
            <a href="#" aria-label="TikTok" target="_blank" rel="noreferrer">
              <Icon name="external" size={16} />
            </a>
          </div>
          <span className="foot-note">
            © 2025 SIOLIK - Institut Teknologi Garut. All rights reserved.
          </span>
          <span className="foot-tagline">Lab. Ilmu Komputer, Unggul untuk Masa Depan</span>
        </div>
      </footer>
    </div>
  );
}
