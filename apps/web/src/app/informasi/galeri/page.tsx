import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";

const PHOTOS = [
  {
    src: "/images/gallery-computers.jpg",
    alt: "Ruang praktikum dengan deretan komputer",
    caption: "Ruang Praktikum",
  },
  {
    src: "/images/gallery-lab.jpg",
    alt: "Ruang laboratorium dengan meja dan kursi",
    caption: "Ruang Laboratorium",
  },
  {
    src: "/images/gallery-code.jpg",
    alt: "Layar menampilkan kode program",
    caption: "Kegiatan Praktikum",
  },
  {
    src: "/images/about-lab.jpg",
    alt: "Mahasiswa berdiskusi mengerjakan tugas",
    caption: "Diskusi Mahasiswa",
  },
];

export default function GaleriPage() {
  return (
    <PublicShell>
      <section className="feature-band" style={{ paddingTop: 32 }}>
        <Link href="/" className="back-link">
          ← Kembali ke informasi laboratorium
        </Link>

        <div className="section-head" style={{ marginTop: 12 }}>
          <div>
            <p className="hero-eyebrow" style={{ marginBottom: 8 }}>
              Dokumentasi laboratorium
            </p>
            <h1 className="page-title" style={{ margin: 0 }}>
              Galeri laboratorium
            </h1>
            <p className="section-note">
              Suasana ruang praktikum dan fasilitas Laboratorium Ilmu Komputer
              Institut Teknologi Garut.
            </p>
          </div>
        </div>

        <div className="gallery-page-grid">
          {PHOTOS.map((photo, index) => (
            <figure key={`${photo.src}-${index}`} className="gallery-page-item">
              <img src={photo.src} alt={photo.alt} loading="lazy" />
              <figcaption>{photo.caption}</figcaption>
            </figure>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
