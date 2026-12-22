import type { ReactNode } from "react";
import { Link } from "@inertiajs/react";

/**
 * Kepala halaman untuk halaman informasi publik.
 * Pita gelap bergaya konsol laboratorium dengan latar foto lab dan kisi
 * blueprint, senada dengan halaman login.
 */
export function PublicPageHero({
  id,
  eyebrow,
  title,
  note,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <header id={id} className="info-hero">
      <div className="info-hero-inner">
        <Link href="/" className="back-link info-hero-back">
          ← Kembali ke informasi laboratorium
        </Link>
        <div className="info-hero-head">
          <div className="info-hero-copy">
            <p className="hero-eyebrow">{eyebrow}</p>
            <h1 className="page-title">{title}</h1>
            {note ? <p className="section-note">{note}</p> : null}
          </div>
          {children ? <div className="info-hero-side">{children}</div> : null}
        </div>
      </div>
    </header>
  );
}
