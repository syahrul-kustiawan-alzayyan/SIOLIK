"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, fileUrl } from "@/lib/api";
import { Icon, IconName } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { PublicShell } from "@/components/PublicShell";
import { labDisplayName, labRoom } from "@/lib/lab-label";
import { getSiteContent, mediaUrl } from "@/lib/site";

const MENU: { href: string; label: string; detail: string; icon: IconName }[] = [
  { href: "/informasi/jadwal", label: "Jadwal Praktikum", detail: "Informasi jadwal praktikum terbaru", icon: "calendar" },
  { href: "/informasi/peminjaman", label: "Peminjaman Lab", detail: "Ajukan pemakaian di luar jadwal", icon: "booking" },
  { href: "/informasi/kendala", label: "Pelaporan Kendala", detail: "Laporkan kerusakan fasilitas", icon: "issue" },
  { href: "/informasi/rekrutmen", label: "Rekrutmen", detail: "Instruktur dan asisten dosen", icon: "recruitment" },
];

const FACILITY_ICONS: Record<string, IconName> = {
  "Jaringan Komputer": "network",
  "Pemrograman": "code",
  "Basis Data": "database",
  "Sistem Operasi": "lab",
  "Multimedia": "lab",
  "Kecerdasan Buatan": "cpu",
  "Keamanan Jaringan": "shield",
  "Pengembangan Web": "external",
};

type LabPhoto = { src: string; alt: string; label: string; source: "unggahan" | "ilustrasi" };

function labPhotos(lab: any): LabPhoto[] {
  const nama = labDisplayName(lab?.nama, lab?.kode);
  const paths: string[] =
    Array.isArray(lab?.fotoUrls) && lab.fotoUrls.length
      ? lab.fotoUrls.filter((url: unknown): url is string => typeof url === "string" && !!url)
      : lab?.foto
        ? [lab.foto]
        : [];
  const uploaded: LabPhoto[] = paths.slice(0, 8).map((path, index) => ({
    src: fileUrl(path),
    alt:
      index === 0
        ? `Foto utama ruang ${nama} yang diunggah koordinator`
        : `Foto ruang ${nama} nomor ${index + 1} yang diunggah koordinator`,
    label: index === 0 ? "Foto utama" : `Foto ruang ${index + 1}`,
    source: "unggahan",
  }));

  const kode = String(lab?.kode || "");
  const seed = [...kode].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const offset = seed % 3;
  const illustrationCount = Math.max(0, 3 - uploaded.length);
  const rotated = ["/images/gallery-computers.jpg", "/images/gallery-lab.jpg", "/images/gallery-code.jpg"]
    .slice(offset)
    .concat([...["/images/gallery-computers.jpg", "/images/gallery-lab.jpg", "/images/gallery-code.jpg"]].slice(0, offset))
    .slice(0, illustrationCount);

  return [
    ...uploaded,
    ...rotated.map((src, index) => ({
      src,
      alt: `Ilustrasi ruang praktikum ${index + 1}`,
      label: "Ilustrasi",
      source: "ilustrasi" as const,
    })),
  ];
}

export default function HomePage() {
  const [labs, setLabs] = useState<any[]>([]);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [content, setContent] = useState<any>(null);

  useEffect(() => {
    api<any[]>("/labs").then(setLabs).catch(() => {});
    getSiteContent().then(setContent);
  }, []);

  const totalCapacity = useMemo(
    () => labs.reduce((sum, lab) => sum + (Number(lab.kapasitas) || 0), 0),
    [labs],
  );
  const activeLabs = labs.filter((lab) => lab.status === "AKTIF").length;
  const photos = useMemo(() => (detail ? labPhotos(detail) : []), [detail]);

  const hero = content?.hero ?? {};
  const about = content?.about ?? {};
  const facilities = content?.facilities ?? {};
  const gallery = content?.gallery ?? {};
  const menu = content?.menu ?? {};
  const menuItems: { href: string; label: string; detail: string; icon: IconName }[] =
    Array.isArray(menu.items) && menu.items.length > 0
      ? menu.items.filter((item: any) => item?.enabled !== false)
      : MENU;

  async function openDetail(lab: any) {
    setDetail(lab);
    setDetailLoading(true);
    try {
      const fresh = await api<any>(`/labs/${lab.id}`);
      setDetail((current) => (current?.id === lab.id ? fresh : current));
    } catch {
      /* data dari daftar tetap dipakai bila detail gagal dimuat */
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setDetail(null);
    setDetailLoading(false);
  }

  return (
    <PublicShell>
      <section className="hero hero-home">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            {hero.eyebrow || "Informasi & Layanan"}
          </p>
          <h1 className="hero-title">
            {hero.title || "Laboratorium Ilmu Komputer Institut Teknologi Garut"}
          </h1>
          <p className="hero-lead">
            {hero.lead ||
              "Pusat kegiatan praktikum dan penelitian di bidang ilmu computer yang dilengkapi dengan fasilitas modern untuk mendukung kegiatan akademik sivitas akademik Institut Teknologi Garut."}
          </p>
          <div className="hero-actions">
            <a href="#fasilitas" className="btn btn-primary">
              <Icon name="calendar" size={16} /> Lihat Jadwal Lab
            </a>
            <a href="#menu" className="btn btn-secondary">
              <Icon name="content" size={16} /> Menu Informasi
            </a>
          </div>
        </div>

        <figure className="hero-visual">
          <img
            src={mediaUrl(hero.image) || "/images/hero-lab.jpg"}
            alt={hero.imageAlt || "Ruang praktikum komputer di laboratorium"}
            className="hero-image"
          />
        </figure>
      </section>

      <section className="stats-band">
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon">
              <Icon name="lab" size={24} />
            </div>
            <div className="stat-value">{labs.length}</div>
            <div className="stat-label">Laboratorium</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">
              <Icon name="users" size={24} />
            </div>
            <div className="stat-value">{activeLabs}</div>
            <div className="stat-label">Operator Aktif</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">
              <Icon name="database" size={24} />
            </div>
            <div className="stat-value">{totalCapacity}</div>
            <div className="stat-label">Kapasitas</div>
          </div>
        </div>
      </section>

      <section className="feature-band about-split">
        <figure className="media-figure">
          <img
            src={mediaUrl(about.image) || "/images/about-lab.jpg"}
            alt={about.imageAlt || "Mahasiswa praktikum di laboratorium komputer"}
            className="about-image"
          />
        </figure>
        <div className="about-copy">
          <p className="section-eyebrow">{about.eyebrow || "Tentang Laboratorium"}</p>
          <h2 className="section-title">
            {about.title || "Tempat praktikum, riset, dan pengembangan kompetensi."}
          </h2>
          <p className="section-note">
            {about.note ||
              "Laboratorium Ilmu Komputer ITG menyediakan fasilitas lengkap dan lingkungan belajar yang kondusif untuk mendukung kegiatan praktikum, penelitian, dan pengembangan kompetensi di bidang ilmu komputer."}
          </p>
          <ul className="feature-list">
            <li>
              <Icon name="shield" size={16} />
              <span>Fasilitas modern dan terstandar</span>
            </li>
            <li>
              <Icon name="cpu" size={16} />
              <span>Dukungan teknis dari laborasi berpengalaman</span>
            </li>
            <li>
              <Icon name="book" size={16} />
              <span>Lingkungan belajar yang nyaman</span>
            </li>
          </ul>
        </div>
      </section>

      <section id="fasilitas" className="feature-band">
        <div className="section-head">
          <div>
            <h2 className="section-title">{facilities.title || "Fasilitas Laboratorium"}</h2>
            <p className="section-note">
              {facilities.note || "Berikut adalah daftar laboratorium yang tersedia di lingkungan Institut Teknologi Garut."}
            </p>
          </div>
          <a href="#menu" className="btn btn-sm btn-secondary">
            Lihat Semua Lab <Icon name="chevron" size={14} />
          </a>
        </div>
        <div className="facility-grid">
          {labs.map((lab) => {
            const namaLab = labDisplayName(lab.nama, lab.kode);
            const iconName = FACILITY_ICONS[namaLab] || "lab";
            return (
              <Link
                key={lab.id}
                href="#"
                className="facility-card"
                onClick={(e) => { e.preventDefault(); openDetail(lab); }}
                aria-label={`Detail ${namaLab}`}
              >
                <div className="facility-icon">
                  <Icon name={iconName} size={20} />
                </div>
                <div className="facility-copy">
                  <div className="facility-name">{namaLab}</div>
                  <div className="facility-sub">Lab. {lab.kode}</div>
                </div>
                <Icon name="chevron" size={14} className="facility-arrow" />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="feature-band gallery-section">
        <div className="section-head">
          <div>
            <h2 className="section-title">{gallery.title || "Sarana & Prasarana Laboratorium"}</h2>
            <p className="section-note">
              {gallery.note || "Ruas ruang belajar dan fasilitas pendukung di laboratorium komputer ITG."}
            </p>
          </div>
          <a href="#" className="btn btn-sm btn-secondary">
            Lihat Galeri <Icon name="chevron" size={14} />
          </a>
        </div>
        <div className="gallery-grid">
          {[
            { src: "/images/gallery-computers.jpg", label: "Ruang Praktikum" },
            { src: "/images/gallery-lab.jpg", label: "Ruang Laboratorium" },
            { src: "/images/gallery-code.jpg", label: "Kegiatan Praktikum" },
          ].map((item, index) => (
            <figure
              key={item.src}
              className={`gallery-item ${index === 0 ? "gallery-item-wide" : ""}`}
            >
              <img src={item.src} alt={item.label} className="gallery-image" loading="lazy" />
              <figcaption className="gallery-caption">
                <span>{item.label}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="gallery-credit">
          {gallery.credit ||
            "Foto suasana: Dokumentasi Laboratorium Ilmu Komputer Institut Teknologi Garut."}
        </p>
      </section>

      <section id="menu" className="feature-band menu-section">
        <div className="section-head">
          <div>
            <h2 className="section-title">{menu.title || "Menu Informasi"}</h2>
            <p className="section-note">
              {menu.note || "Temukan informasi penting seputar laboratorium ITG di bawah ini."}
            </p>
          </div>
        </div>
        <div className="menu-grid">
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="menu-card"
            >
              <div className="menu-icon">
                <Icon name={item.icon} size={20} />
              </div>
              <div className="menu-copy">
                <strong>{item.label}</strong>
                <span>{item.detail || "Informasi seputar laboratorium"}</span>
              </div>
              <Icon name="chevron" size={14} className="menu-arrow" />
            </Link>
          ))}
        </div>
      </section>

      <Modal
        open={!!detail}
        onClose={closeDetail}
        title={detail ? labDisplayName(detail.nama, detail.kode) : ""}
        subtitle={
          detail
            ? `${detail.kode} · Ruang ${labRoom(detail.nama, detail.lokasi)}`
            : undefined
        }
        eyebrow="Detail laboratorium"
        size="lg"
      >
        {detail && (
          <div className="lab-detail">
            <div className="lab-detail-facts">
              <div className="lab-detail-fact">
                <span>Kode lab</span>
                <strong>{detail.kode}</strong>
              </div>
              <div className="lab-detail-fact">
                <span>Kapasitas</span>
                <strong>{detail.kapasitas} orang</strong>
              </div>
              <div className="lab-detail-fact">
                <span>Status</span>
                <strong>{detail.status === "AKTIF" ? "Aktif" : detail.status}</strong>
              </div>
              <div className="lab-detail-fact lab-detail-fact-wide">
                <span>Lokasi</span>
                <strong>Ruang {labRoom(detail.nama, detail.lokasi)}</strong>
              </div>
            </div>

            <div className="lab-detail-gallery" role="group" aria-label="Galeri foto laboratorium">
              {detailLoading && (
                <p className="lab-detail-loading" role="status">
                  <Icon name="lab" size={14} /> Memuat foto laboratorium…
                </p>
              )}
              {photos.map((photo, index) => (
                <figure
                  className="lab-detail-photo"
                  data-source={photo.source}
                  key={`${photo.src}-${index}`}
                >
                  <img src={photo.src} alt={photo.alt} loading={index === 0 ? "eager" : "lazy"} />
                  <figcaption>
                    <span>{photo.source === "unggahan" ? "Foto lab" : "Ilustrasi"}</span>
                    <strong>{photo.label}</strong>
                  </figcaption>
                </figure>
              ))}
            </div>

            <p className="lab-detail-note">
              Foto dengan label ilustrasi menunjukkan suasana fasilitas laboratorium. Foto spesifik
              ruang mengikuti unggahan koordinator laboratorium.
            </p>
          </div>
        )}
      </Modal>
    </PublicShell>
  );
}
