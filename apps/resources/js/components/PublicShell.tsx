"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, usePage } from "@inertiajs/react";
import { api } from "@/lib/api";
import { getSiteContent, getSiteSettings } from "@/lib/site";
import { Icon } from "./Icon";

const LINKS = [
  { href: "/informasi/jadwal", label: "Jadwal Lab" },
  { href: "/informasi/peminjaman", label: "Peminjaman" },
  { href: "/informasi/kendala", label: "Kendala" },
  { href: "/informasi/program", label: "Program" },
  { href: "/informasi/rekrutmen", label: "Rekrutmen" },
];

const PROGRAM_LINK = { href: "/informasi/program", label: "Program" };

/**
 * Kerangka halaman publik: navigasi informasi laboratorium dan footer.
 * Dipakai oleh halaman awal dan halaman informasi khusus.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = usePage().url.split(/[?#]/)[0];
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
        const mapped = items.map((item) => ({ href: item.href, label: item.label }));
        // Menu tersimpan dari sebelum halaman Program ada tetap mendapat tautan
        // Program agar tidak hilang dari topbar informasi.
        if (!mapped.some((item) => item.href === PROGRAM_LINK.href)) {
          mapped.push(PROGRAM_LINK);
        }
        setLinks(mapped);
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
            <img
              src="/brand/SIOLIK%20Digital%20Orbit%20Logo.png"
              alt=""
              className="brand-logo"
              width={2172}
              height={724}
              decoding="async"
            />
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
            <img
              src="/brand/SIOLIK%20Digital%20Orbit%20Logo.png"
              alt="SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer"
              className="foot-logo"
              width={2172}
              height={724}
              loading="lazy"
              decoding="async"
            />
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
