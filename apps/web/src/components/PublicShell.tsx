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
      <a href="#konten" className="skip-link">
        Lewati ke konten
      </a>
      <nav className="landing-nav" aria-label="Navigasi informasi" ref={navRef}>
        <Link href="/" className="brand-inline" aria-label="SIOLIK - Beranda informasi">
          <span className="rail-mark rail-mark-image" aria-hidden="true">
            <BrandIcon size={32} priority />
          </span>
          <span>
            <span className="brand-name">SIOLIK</span>
            <span className="brand-sub">Institut Teknologi Garut</span>
          </span>
        </Link>

        <div id="landing-nav-links" className="landing-nav-links-desktop">
          {links.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`landing-nav-link ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {link.href === "/informasi/jadwal" && (
                  <Icon name="home" size={15} />
                )}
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
              <Icon name="login" size={15} /> Masuk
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
              <span className="foot-brand-sub">Institut Teknologi Garut</span>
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
                {settings?.pengelola || "Laboratorium Ilmu Komputer"}
              </span>
            </div>
            <div className="foot-col">
              <span className="foot-col-title">Lokasi</span>
              <span className="foot-col-value">Kampus ITG, Garut</span>
            </div>
          </div>
          <div className="foot-social">
            <a href="#" aria-label="YouTube" target="_blank" rel="noreferrer">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
                <path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.6 2.6 0 0 0-1.8 1.8A27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15.2V8.8l5.2 3.2Z" />
              </svg>
            </a>
            <a
              href="https://github.com"
              aria-label="GitHub"
              target="_blank"
              rel="noreferrer"
            >
              <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
                <path d="M12 2.2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.9c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7c-.1-.3-.4-1.3.1-2.6 0 0 .8-.3 2.7 1a9.3 9.3 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.3.2 2.3.1 2.6a3.9 3.9 0 0 1 1 2.7c0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2.2Z" />
              </svg>
            </a>
            <a
              href="https://linkedin.com"
              aria-label="LinkedIn"
              target="_blank"
              rel="noreferrer"
            >
              <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
                <path d="M4.4 3.5h15.2A1.9 1.9 0 0 1 21.5 5.4v13.2a1.9 1.9 0 0 1-1.9 1.9H4.4a1.9 1.9 0 0 1-1.9-1.9V5.4a1.9 1.9 0 0 1 1.9-1.9Zm3 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM5.6 17.8h2.6v-7.2H5.6v7.2Zm4.3 0h2.6v-3.8c0-1 .2-2 1.5-2 1.2 0 1.3 1.2 1.3 2.1v3.7h2.6v-4.2c0-2.3-.5-4-3.2-4-1.3 0-2.2.7-2.6 1.4h-.1V9.4h-2.1v8.4Z" />
              </svg>
            </a>
          </div>
          <div className="foot-bottom">
            <span className="foot-note">
              © 2025 SIOLIK - Institut Teknologi Garut. All rights reserved.
            </span>
            <span className="foot-tagline">
              Lab. Ilmu Komputer, Unggul untuk Masa Depan
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
