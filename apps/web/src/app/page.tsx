import Link from "next/link";
import { Icon, IconName } from "@/components/Icon";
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

const LAB_ICONS: [RegExp, IconName][] = [
  [/jaringan|iot/i, "network"],
  [/multimedia/i, "content"],
  [/industri/i, "cpu"],
  [/pemrograman\s*2/i, "terminal"],
  [/pemrograman/i, "code"],
  [/komputasi/i, "server"],
  [/basis data/i, "database"],
  [/perencanaan/i, "report"],
  [/kelas|interaktif/i, "lab"],
];

function iconFor(nama: string): IconName {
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

const MENU: { href: string; label: string; detail: string; icon: IconName }[] = [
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
    icon: "staff",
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
                <Icon name="lab" size={22} />
              </span>
              <span className="hero-stat-body">
                <strong>{labs.length}</strong>
                <span>Laboratorium</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <Icon name="users" size={22} />
              </span>
              <span className="hero-stat-body">
                <strong>{activeLabs}</strong>
                <span>Operator Aktif</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <Icon name="database" size={22} />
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
                <Icon name="prodi" size={15} />
              </span>
              Fasilitas modern dan terstandar
            </li>
            <li>
              <span className="feature-icon">
                <Icon name="staff" size={15} />
              </span>
              Dukungan teknis dari laboran berpengalaman
            </li>
            <li>
              <span className="feature-icon">
                <Icon name="users" size={15} />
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
                <Icon name={iconFor(lab.nama)} size={18} />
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
                <Icon name={item.icon} size={17} />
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
