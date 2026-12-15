import Link from "next/link";
import { Icon, IconName } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

const FACILITIES: { name: string; lab: string; icon: IconName }[] = [
  { name: "Laboratorium Jaringan Komputer", lab: "Lab. 1A", icon: "network" },
  { name: "Laboratorium Pemrograman", lab: "Lab. 1B", icon: "code" },
  { name: "Laboratorium Basis Data", lab: "Lab. 1C", icon: "database" },
  { name: "Laboratorium Sistem Operasi", lab: "Lab. 1D", icon: "server" },
  { name: "Laboratorium Multimedia", lab: "Lab. 2A", icon: "content" },
  { name: "Laboratorium Kecerdasan Buatan", lab: "Lab. 2B", icon: "cpu" },
  { name: "Laboratorium Keamanan Jaringan", lab: "Lab. 2C", icon: "shield" },
  { name: "Laboratorium Pengembangan Web", lab: "Lab. 2D", icon: "terminal" },
];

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
    detail: "Laporan kendala pelaksanaan laboratorium",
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
  { src: "/images/gallery-computers.jpg", alt: "Ruang praktikum komputer laboratorium" },
  { src: "/images/gallery-lab.jpg", alt: "Ruang laboratorium komputer" },
  { src: "/images/gallery-code.jpg", alt: "Kegiatan praktikum pemrograman" },
];

export default function HomePage() {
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
            Pusat kegiatan praktikum dan penelitian di bidang ilmu komputer,
            dilengkapi fasilitas modern untuk mendukung kegiatan akademik
            sivitas akademika ITG.
          </p>
          <div className="hero-actions">
            <Link href="/informasi/jadwal" className="btn btn-primary">
              <Icon name="calendar" size={16} /> Lihat Jadwal Lab
            </Link>
            <a href="#menu" className="btn btn-secondary">
              <Icon name="info" size={16} /> Menu Informasi
            </a>
          </div>

          <div className="hero-stats">
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <Icon name="lab" size={20} />
              </span>
              <span className="hero-stat-body">
                <strong>8</strong>
                <span>Laboratorium</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <Icon name="users" size={20} />
              </span>
              <span className="hero-stat-body">
                <strong>8</strong>
                <span>Operator Aktif</span>
              </span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-icon">
                <Icon name="database" size={20} />
              </span>
              <span className="hero-stat-body">
                <strong>320</strong>
                <span>Kapasitas</span>
              </span>
            </div>
          </div>
        </div>

        <figure className="hero-visual">
          <img
            src="/images/gallery-computers.jpg"
            alt="Ruang praktikum komputer di Laboratorium Ilmu Komputer ITG"
            className="hero-image"
          />
        </figure>
      </section>

      {/* Tentang Laboratorium */}
      <section className="feature-band about-split">
        <figure className="media-figure">
          <img
            src="/images/about-lab.jpg"
            alt="Mahasiswa berdiskusi di laboratorium komputer"
            className="about-image"
          />
        </figure>

        <div className="about-copy">
          <p className="section-eyebrow">Tentang Laboratorium</p>
          <h2 className="section-title about-title">
            Tempat praktikum, riset, dan pengembangan kompetensi.
          </h2>
          <p className="section-note about-note">
            Laboratorium Ilmu Komputer ITG menyediakan fasilitas lengkap dan
            lingkungan belajar yang kondusif untuk mendukung kegiatan praktikum,
            penelitian, dan pengembangan kompetensi di bidang ilmu komputer.
          </p>
          <ul className="feature-list">
            <li>
              <span className="feature-icon">
                <Icon name="lab" size={16} />
              </span>
              <span>Fasilitas modern dan terstandar</span>
            </li>
            <li>
              <span className="feature-icon">
                <Icon name="users" size={16} />
              </span>
              <span>Dukungan teknis dari laboran berpengalaman</span>
            </li>
            <li>
              <span className="feature-icon">
                <Icon name="book" size={16} />
              </span>
              <span>Lingkungan belajar yang nyaman</span>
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
            Lihat Semua Lab <Icon name="chevron" size={14} />
          </Link>
        </div>

        <div className="facility-grid">
          {FACILITIES.map((f) => (
            <Link
              key={f.name}
              href="/informasi/jadwal"
              className="facility-card"
              aria-label={`Lihat jadwal ${f.name}, ${f.lab}`}
            >
              <span className="facility-icon">
                <Icon name={f.icon} size={20} />
              </span>
              <span className="facility-copy">
                <span className="facility-name">{f.name}</span>
                <span className="facility-sub">{f.lab}</span>
              </span>
              <span className="facility-arrow">
                <Icon name="chevron" size={14} />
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
            Lihat Galeri <Icon name="chevron" size={14} />
          </Link>
        </div>

        <div className="gallery-grid">
          {GALLERY.map((item) => (
            <figure key={item.src} className="gallery-item">
              <img
                src={item.src}
                alt={item.alt}
                className="gallery-image"
                loading="lazy"
              />
            </figure>
          ))}
        </div>
      </section>

      {/* Menu Informasi */}
      <section id="menu" className="feature-band menu-section">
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
                <Icon name={item.icon} size={20} />
              </span>
              <span className="menu-copy">
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </span>
              <Icon name="chevron" size={14} className="menu-arrow" />
            </Link>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
