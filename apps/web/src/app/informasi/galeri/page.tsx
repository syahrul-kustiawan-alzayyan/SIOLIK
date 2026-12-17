import { PublicShell } from "@/components/PublicShell";
import { PublicPageHero } from "@/components/PublicPageHero";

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
      <PublicPageHero
        eyebrow="Dokumentasi laboratorium"
        title="Galeri laboratorium"
        note="Suasana ruang praktikum dan fasilitas Laboratorium Ilmu Komputer Institut Teknologi Garut."
      />

      <section className="feature-band info-body">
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
