import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { labDisplayName } from "@/lib/lab-label";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");

type LabCard = {
  kode: string;
  nama: string;
  kapasitas: number;
  status: string;
};

/**
 * Data acuan bila API tidak dapat dihubungi saat render.
 * Diambil dari basis data laboratorium ITG: 8 ruang, kapasitas 40 kursi/ruang.
 */
const LAB_FALLBACK: LabCard[] = [
  { kode: "C-I-01", nama: "Kelas Interaktif", kapasitas: 40, status: "AKTIF" },
  { kode: "C-I-02", nama: "Lab Komputasi", kapasitas: 40, status: "AKTIF" },
  { kode: "C-II-Lab1", nama: "Laboratorium Pemrograman 1", kapasitas: 40, status: "AKTIF" },
  { kode: "C-II-Lab2", nama: "Laboratorium Pemrograman 2", kapasitas: 40, status: "AKTIF" },
  { kode: "C-II-Lab3", nama: "Labkom Industri", kapasitas: 40, status: "AKTIF" },
  { kode: "D-II-01", nama: "Laboratorium Komputer Multimedia", kapasitas: 40, status: "AKTIF" },
  {
    kode: "D-II-02",
    nama: "Laboratorium Jaringan Komputer dan IoT",
    kapasitas: 40,
    status: "AKTIF",
  },
  { kode: "F-I-03", nama: "Laboratorium Perencanaan", kapasitas: 40, status: "AKTIF" },
];

type GlyphName =
  | "network"
  | "code"
  | "db"
  | "grid"
  | "image"
  | "chip"
  | "shield"
  | "report"
  | "lab"
  | "flask"
  | "calendar"
  | "users"
  | "alert"
  | "briefcase";

/** Ikon padat (solid) agar serasi dengan gaya ilustrasi halaman informasi. */
function SolidIcon({ name, size = 17 }: { name: GlyphName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
  };
  switch (name) {
    case "network":
      return (
        <svg {...common} fill="currentColor">
          <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
          <rect x="4.9" y="6.4" width="14.2" height="7.7" rx="1" fill="#e8f2ff" />
          <path
            d="M6.8 12.3l2.5-2.7 2.1 1.7 2.5-3 2 1.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M8 20h8l-1-3.2H9L8 20Z" />
        </svg>
      );
    case "code":
      return (
        <svg {...common} fill="currentColor">
          <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
          <rect x="4.9" y="6.4" width="14.2" height="7.7" rx="1" fill="#e8f2ff" />
          <path
            d="M9.3 8.6 7.2 10.6l2.1 2M14.7 8.6l2.1 2-2.1 2M12.7 8.2l-1.4 4.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M8 20h8l-1-3.2H9L8 20Z" />
        </svg>
      );
    case "lab":
      return (
        <svg {...common} fill="currentColor">
          <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
          <rect x="4.9" y="6.4" width="14.2" height="7.7" rx="1" fill="#e8f2ff" />
          <path
            d="M7.2 9h4.2M7.2 11.4h6.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="M8 20h8l-1-3.2H9L8 20Z" />
        </svg>
      );
    case "flask":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M9.2 2.6h5.6v1.7h-1.2v4.2l4.7 8.2a2.4 2.4 0 0 1-2.1 3.6H7.8a2.4 2.4 0 0 1-2.1-3.6l4.7-8.2V4.3H9.2V2.6Zm2.1 8.9-2.5 4.4c-.3.6.1 1.4.9 1.4h4.6c.8 0 1.2-.8.9-1.4l-2.5-4.4h-1.4Z"
          />
        </svg>
      );
    case "db":
      return (
        <svg {...common} fill="currentColor">
          <ellipse cx="12" cy="6" rx="7" ry="2.9" />
          <path d="M5 9.4c1.7 1.2 4.1 1.9 7 1.9s5.3-.7 7-1.9V13c0 1.7-3.1 3-7 3s-7-1.3-7-3V9.4Z" />
          <path d="M5 14.9c1.7 1.2 4.1 1.9 7 1.9s5.3-.7 7-1.9v2.6c0 1.7-3.1 3-7 3s-7-1.3-7-3v-2.6Z" />
        </svg>
      );
    case "grid":
      return (
        <svg {...common} fill="currentColor">
          <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.6" />
          <rect x="13" y="3.5" width="7.5" height="7.5" rx="1.6" />
          <rect x="3.5" y="13" width="7.5" height="7.5" rx="1.6" />
          <rect x="13" y="13" width="7.5" height="7.5" rx="1.6" />
        </svg>
      );
    case "image":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M4 4.8h16a1.5 1.5 0 0 1 1.5 1.5v11.4A1.5 1.5 0 0 1 20 19.2H4a1.5 1.5 0 0 1-1.5-1.5V6.3A1.5 1.5 0 0 1 4 4.8Zm10.2 3.1a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm-9.7 9h15l-4.3-5.2-3.2 3.8-2-2.3-5.5 3.7Z"
          />
        </svg>
      );
    case "chip":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M9 2.8h6v2.4h3a1 1 0 0 1 1 1v3h2.2v6h-2.2v3a1 1 0 0 1-1 1h-3v2H9v-2H6a1 1 0 0 1-1-1v-3H2.8v-6H5v-3a1 1 0 0 1 1-1h3V2.8Zm-.4 5.6v7.2h6.8V8.4H8.6Z"
          />
        </svg>
      );
    case "shield":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M12 2.4 20 5v6.3c0 4.6-3.2 8.1-8 10.3-4.8-2.2-8-5.7-8-10.3V5l8-2.6Zm-1.1 12.9 5.1-5.3-1.5-1.4-3.6 3.8-1.6-1.7L7.8 12l3.1 3.3Z"
          />
        </svg>
      );
    case "report":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M6 2.8h8.2l4.3 4.3V21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1Zm2 9.4h3v5.6H8v-5.6Zm4.6-2.4h2.4v8H12.6V9.8Z"
          />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M7 2.5v2H5.5A2.5 2.5 0 0 0 3 7v12a2.5 2.5 0 0 0 2.5 2.5h13A2.5 2.5 0 0 0 21 19V7a2.5 2.5 0 0 0-2.5-2.5H17v-2h-2v2H9v-2H7Zm-1.5 7h13v9.5h-13V9.5Zm2 2v2.2h2.3v-2.2H7.5Zm3.8 0v2.2h2.3v-2.2h-2.3Zm3.8 0v2.2H17v-2.2h-1.9Zm-7.6 3.5v2.2h2.3V15H7.5Zm3.8 0v2.2h2.3V15h-2.3Z"
          />
        </svg>
      );
    case "users":
      return (
        <svg {...common} fill="currentColor">
          <circle cx="9" cy="7.8" r="3.2" />
          <path d="M2.8 19.5c0-3.3 2.8-5.7 6.2-5.7s6.2 2.4 6.2 5.7c0 .8-.6 1.3-1.3 1.3H4.1c-.7 0-1.3-.5-1.3-1.3Z" />
          <circle cx="17" cy="8.6" r="2.4" />
          <path d="M17.2 13.9c2.5.2 4.4 2 4.4 4.6 0 .7-.5 1.2-1.2 1.2h-3.2c.2-.4.3-.9.3-1.4 0-1.7-.5-3.2-1.4-4.4.4 0 .7 0 1.1 0Z" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M12 2.8 22.2 20.6H1.8L12 2.8Zm-1.2 5.8h2.4v5.9h-2.4V8.6Zm0 7.3h2.4v2.4h-2.4v-2.4Z"
          />
        </svg>
      );
    case "briefcase":
      return (
        <svg {...common} fill="currentColor">
          <path
            fillRule="evenodd"
            d="M9 3h6a2 2 0 0 1 2 2v1.5h3A1.5 1.5 0 0 1 21.5 8v10A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V8A1.5 1.5 0 0 1 4 6.5h3V5a2 2 0 0 1 2-2Zm0 3.5h6V5H9v1.5Zm-3.3 4v3h12.6v-3H5.7Z"
          />
        </svg>
      );
  }
}

const LAB_ICONS: [RegExp, GlyphName][] = [
  [/jaringan|iot/i, "network"],
  [/multimedia/i, "image"],
  [/industri/i, "chip"],
  [/keamanan/i, "shield"],
  [/pemrograman\s*2/i, "code"],
  [/pemrograman/i, "code"],
  [/komputasi/i, "db"],
  [/basis data/i, "db"],
  [/perencanaan/i, "report"],
  [/sistem operasi/i, "grid"],
  [/kelas|interaktif/i, "lab"],
];

function glyphFor(nama: string): GlyphName {
  return LAB_ICONS.find(([pattern]) => pattern.test(nama))?.[1] ?? "lab";
}

function prettyName(nama: string, kode: string) {
  return labDisplayName(nama, kode)
    .replace(/\bDan\b/g, "dan")
    .replace(/\bIot\b/g, "IoT");
}

async function loadLabs(): Promise<LabCard[]> {
  try {
    const res = await fetch(`${API_BASE}/labs`, { next: { revalidate: 60 } });
    if (!res.ok) return LAB_FALLBACK;
    const data = (await res.json()) as any[];
    const labs = (Array.isArray(data) ? data : [])
      .filter((lab) => lab?.kode && lab?.nama)
      .slice(0, 8)
      .map((lab) => ({
        kode: String(lab.kode),
        nama: prettyName(String(lab.nama), String(lab.kode)),
        kapasitas: Number(lab.kapasitas) || 0,
        status: String(lab.status || "AKTIF"),
      }));
    return labs.length > 0 ? labs : LAB_FALLBACK;
  } catch {
    return LAB_FALLBACK;
  }
}

const MENU: { href: string; label: string; detail: string; icon: GlyphName }[] = [
  {
    href: "/informasi/jadwal",
    label: "Jadwal Praktikum",
    detail: "Informasi jadwal praktikum terbaru",
    icon: "calendar",
  },
  {
    href: "/informasi/peminjaman",
    label: "Peminjaman Lab",
    detail: "Panduan peminjaman laboratorium",
    icon: "users",
  },
  {
    href: "/informasi/kendala",
    label: "Pelaporan Kendala",
    detail: "Laporkan kendala pelaksanaan laboratorium",
    icon: "alert",
  },
  {
    href: "/informasi/rekrutmen",
    label: "Rekrutmen",
    detail: "Informasi lowongan asisten laboratorium",
    icon: "briefcase",
  },
];

const GALLERY = [
  {
    src: "/images/gallery-lab.jpg",
    alt: "Ruang laboratorium komputer dengan meja kerja",
  },
  {
    src: "/images/gallery-computers.jpg",
    alt: "Barisan komputer di ruang praktikum laboratorium",
  },
  {
    src: "/images/gallery-code.jpg",
    alt: "Layar komputer menampilkan kode program",
  },
];

export default async function HomePage() {
  const labs = await loadLabs();
  const totalCapacity = labs.reduce((sum, lab) => sum + lab.kapasitas, 0);
  const activeLabs = labs.filter((lab) => lab.status === "AKTIF").length;

  return (
    <PublicShell>
      {/* Hero */}
      <section className="hero hero-home">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            <Icon name="info" size={14} /> Informasi &amp; Layanan
          </p>
          <h1 className="hero-title">
            Laboratorium Ilmu Komputer
            <br />
            Institut Teknologi Garut
          </h1>
          <p className="hero-lead">
            Pusat kegiatan praktikum dan penelitian di bidang ilmu komputer yang
            dilengkapi dengan fasilitas modern untuk mendukung kegiatan akademik
            sivitas akademika ITG.
          </p>
          <div className="hero-actions">
            <Link href="/informasi/jadwal" className="btn btn-primary">
              <Icon name="calendar" size={15} /> Lihat Jadwal Lab
            </Link>
            <a href="#menu" className="btn btn-secondary">
              <Icon name="info" size={15} /> Menu Informasi
            </a>
          </div>

          <div className="hero-stats">
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <SolidIcon name="flask" size={21} />
              </span>
              <span className="hero-stat-body">
                <strong>{labs.length}</strong>
                <span>Laboratorium</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <SolidIcon name="users" size={21} />
              </span>
              <span className="hero-stat-body">
                <strong>{activeLabs}</strong>
                <span>Operator Aktif</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <SolidIcon name="db" size={21} />
              </span>
              <span className="hero-stat-body">
                <strong>{totalCapacity}</strong>
                <span>Kapasitas</span>
              </span>
            </div>
          </div>
        </div>

        <figure className="hero-visual">
          <span className="hero-frame" aria-hidden="true" />
          <span className="hero-band" aria-hidden="true" />
          <img
            className="hero-photo"
            src="/images/gallery-computers.jpg"
            alt="Ruang praktikum komputer di Laboratorium Ilmu Komputer ITG"
          />
          <span className="hero-tone" aria-hidden="true" />
        </figure>
      </section>

      {/* Tentang Laboratorium */}
      <section className="feature-band about-split">
        <figure className="media-figure">
          <img
            className="about-image"
            src="/images/about-lab.jpg"
            alt="Mahasiswa dan instruktur berdiskusi di laboratorium komputer"
          />
        </figure>

        <div className="about-copy">
          <p className="section-eyebrow">Tentang Laboratorium</p>
          <h2 className="about-title">
            Tempat praktikum, riset,
            <br />
            dan pengembangan kompetensi.
          </h2>
          <p className="about-note">
            Laboratorium Ilmu Komputer ITG menyediakan fasilitas lengkap dan
            lingkungan belajar yang kondusif untuk mendukung kegiatan praktikum,
            penelitian, dan pengembangan kompetensi di bidang ilmu komputer.
          </p>
          <ul className="feature-list">
            <li>
              <span className="feature-icon">
                <SolidIcon name="shield" size={15} />
              </span>
              Fasilitas modern dan terstandar
            </li>
            <li>
              <span className="feature-icon">
                <SolidIcon name="users" size={15} />
              </span>
              Dukungan teknis dari laboran berpengalaman
            </li>
            <li>
              <span className="feature-icon">
                <SolidIcon name="briefcase" size={15} />
              </span>
              Lingkungan belajar yang nyaman
            </li>
          </ul>
        </div>
      </section>

      {/* Fasilitas Laboratorium */}
      <section id="fasilitas" className="feature-band">
        <div className="section-head">
          <div className="section-head-copy">
            <h2 className="section-title">Fasilitas Laboratorium</h2>
            <p className="section-note">
              Berikut adalah daftar laboratorium yang tersedia di lingkungan
              Institut Teknologi Garut.
            </p>
          </div>
          <Link href="/informasi/jadwal" className="section-link">
            Lihat Semua Lab <Icon name="chevron" size={12} />
          </Link>
        </div>

        <div className="facility-grid">
          {labs.map((lab) => (
            <Link
              key={lab.kode}
              href="/informasi/jadwal"
              className="facility-card"
              aria-label={`Lihat jadwal ${lab.nama}, ${lab.kode}`}
            >
              <span className="facility-icon">
                <SolidIcon name={glyphFor(lab.nama)} size={18} />
              </span>
              <span className="facility-copy">
                <span className="facility-name">{lab.nama}</span>
                <span className="facility-code">{lab.kode}</span>
              </span>
              <span className="facility-arrow">
                <Icon name="chevron" size={13} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Suasana Laboratorium */}
      <section id="galeri" className="feature-band">
        <div className="section-head">
          <div className="section-head-copy">
            <h2 className="section-title">Suasana Laboratorium</h2>
            <p className="section-note">
              Rasakan suasana belajar yang nyaman dan fasilitas yang lengkap di
              laboratorium kami.
            </p>
          </div>
          <Link href="/informasi/galeri" className="section-link">
            Lihat Galeri <Icon name="chevron" size={12} />
          </Link>
        </div>

        <div className="gallery-grid">
          {GALLERY.map((photo) => (
            <figure key={photo.src} className="gallery-item">
              <img className="gallery-image" src={photo.src} alt={photo.alt} loading="lazy" />
            </figure>
          ))}
        </div>
      </section>

      {/* Menu Informasi */}
      <section id="menu" className="feature-band">
        <div className="section-head">
          <div className="section-head-copy">
            <h2 className="section-title">Menu Informasi</h2>
            <p className="section-note">
              Temukan informasi penting seputar laboratorium ITG di bawah ini.
            </p>
          </div>
        </div>

        <div className="menu-grid">
          {MENU.map((item) => (
            <Link key={item.href} href={item.href} className="menu-card">
              <span className="menu-icon">
                <SolidIcon name={item.icon} size={17} />
              </span>
              <span className="menu-copy">
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </span>
              <Icon name="chevron" size={13} className="menu-arrow" />
            </Link>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
