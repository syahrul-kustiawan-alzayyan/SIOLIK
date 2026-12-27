"use client";

import { useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, fileUrl } from "@/lib/api";
import { Icon, IconName } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { PublicShell } from "@/components/PublicShell";
import { labDisplayName, labRoom } from "@/lib/lab-label";
import { getSiteContent, getSiteSettings, mediaUrl } from "@/lib/site";

const MENU: { href: string; label: string; detail: string; icon: IconName }[] = [
  { href: "/informasi/jadwal", label: "Jadwal Lab", detail: "Praktikum dan pemakaian ruang", icon: "calendar" },
  { href: "/informasi/peminjaman", label: "Peminjaman Lab", detail: "Ajukan pemakaian di luar jadwal", icon: "booking" },
  { href: "/informasi/kendala", label: "Pelaporan Kendala", detail: "Laporkan kerusakan fasilitas", icon: "issue" },
  { href: "/informasi/program", label: "Program", detail: "Kegiatan dan pendaftaran fakultas", icon: "program" },
  { href: "/informasi/rekrutmen", label: "Rekrutmen", detail: "Instruktur dan asisten dosen", icon: "recruitment" },
];

const IDENTITY = [
  { label: "Institusi", value: "Institut Teknologi Garut" },
  { label: "Program studi", value: "Ilmu Komputer" },
  { label: "Pengelola", value: "Fakultas Ilmu Komputer" },
  { label: "Lokasi", value: "Kampus ITG, Garut" },
];

const LAB_PHOTOS = [
  {
    src: "/images/gallery-computers.jpg",
    alt: "Barisan komputer dan meja praktikum di ruang laboratorium",
    label: "Ruang praktikum",
  },
  {
    src: "/images/gallery-lab.jpg",
    alt: "Ruang laboratorium komputer dengan meja dan kursi kerja",
    label: "Area kerja",
  },
  {
    src: "/images/gallery-code.jpg",
    alt: "Layar komputer menampilkan kode program",
    label: "Kegiatan komputasi",
  },
  {
    src: "/images/hero-lab.jpg",
    alt: "Perangkat komputer dan mahasiswa yang bekerja bersama di laboratorium",
    label: "Suasana laboratorium",
  },
  {
    src: "/images/about-lab.jpg",
    alt: "Mahasiswa bekerja bersama menggunakan komputer di ruang laboratorium",
    label: "Kolaborasi mahasiswa",
  },
];

type LabPhoto = { src: string; alt: string; label: string; source: "unggahan" | "ilustrasi" };

type PrestasiViewItem = {
  title: string;
  student: string;
  year: string;
  level: string;
  description: string;
  image: string;
};

/** Foto unggahan lab didahulukan; ilustrasi hanya melengkapi bila perlu. */
function labPhotos(lab: any, broken: Record<string, boolean> = {}): LabPhoto[] {
  const nama = labDisplayName(lab?.nama, lab?.kode);
  const paths: string[] =
    Array.isArray(lab?.fotoUrls) && lab.fotoUrls.length
      ? lab.fotoUrls.filter((url: unknown): url is string => typeof url === "string" && !!url)
      : lab?.foto
        ? [lab.foto]
        : [];
  const uploaded: LabPhoto[] = paths
    .slice(0, 8)
    .map((path, index) => ({
      src: fileUrl(path),
      alt:
        index === 0
          ? `Foto utama ruang ${nama} yang diunggah koordinator`
          : `Foto ruang ${nama} nomor ${index + 1} yang diunggah koordinator`,
      label: index === 0 ? "Foto utama" : `Foto ruang ${index + 1}`,
      source: "unggahan" as const,
    }))
    .filter((photo) => !broken[photo.src]);

  const kode = String(lab?.kode || "");
  const seed = [...kode].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const offset = seed % LAB_PHOTOS.length;
  const illustrationCount = Math.max(0, 3 - uploaded.length);
  const rotated = [...LAB_PHOTOS.slice(offset), ...LAB_PHOTOS.slice(0, offset)].slice(
    0,
    illustrationCount,
  );

  return [
    ...uploaded,
    ...rotated.map((photo) => ({
      ...photo,
      alt: `Ilustrasi ${photo.label.toLowerCase()} laboratorium ilmu komputer`,
      source: "ilustrasi" as const,
    })),
  ];
}

export default function HomePage() {
  const [labs, setLabs] = useState<any[]>([]);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});
  const [content, setContent] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [prestasiDetail, setPrestasiDetail] = useState<PrestasiViewItem | null>(null);

  useEffect(() => {
    api<any[]>("/labs").then(setLabs).catch(() => {});
    getSiteContent().then(setContent);
    getSiteSettings().then(setSettings);
  }, []);

  const totalCapacity = useMemo(
    () => labs.reduce((sum, lab) => sum + (Number(lab.kapasitas) || 0), 0),
    [labs],
  );
  const activeLabs = labs.filter((lab) => lab.status === "AKTIF").length;
  const photos = useMemo(() => (detail ? labPhotos(detail, brokenPhotos) : []), [detail, brokenPhotos]);
  const heroPhoto = photos[0];
  const galleryPhotos = photos.slice(1);

  function markPhotoBroken(src: string) {
    setBrokenPhotos((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  }

  async function openDetail(lab: any) {
    setBrokenPhotos({});
    setDetail(lab);
    setDetailLoading(true);
    try {
      const fresh = await api<any>(`/labs/${lab.id}`);
      setDetail((current) => (current?.id === lab.id ? fresh : current));
    } catch {
      // Data dari daftar tetap dipakai bila detail gagal dimuat.
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setDetail(null);
    setDetailLoading(false);
    setBrokenPhotos({});
  }

  const hero = content?.hero ?? {};
  const about = content?.about ?? {};
  const facilities = content?.facilities ?? {};
  const gallery = content?.gallery ?? {};
  const prestasi = content?.prestasi ?? {};
  const menu = content?.menu ?? {};
  const baseMenuItems: { href: string; label: string; detail: string; icon: IconName }[] =
    Array.isArray(menu.items) && menu.items.length > 0
      ? menu.items.filter((item: any) => item?.enabled !== false)
      : MENU;
  // Konten menu yang tersimpan sebelum halaman Program ada tetap menampilkan
  // tautan Program tanpa menghapus susunan menu pilihan admin.
  const menuItems =
    baseMenuItems.some((item) => item.href === "/informasi/program")
      ? baseMenuItems
      : [
          ...baseMenuItems,
          { href: "/informasi/program", label: "Program", detail: "Kegiatan dan pendaftaran fakultas", icon: "program" as IconName },
        ];
  const galleryItems: { src: string; alt: string; label: string; caption: string }[] =
    Array.isArray(gallery.items) && gallery.items.length > 0
      ? gallery.items
      : [
          {
            src: "/images/gallery-computers.jpg",
            alt: "Barisan komputer dan meja praktikum di ruang laboratorium",
            label: "Ruang praktikum",
            caption: "Komputer siap pakai untuk kegiatan terjadwal",
          },
          {
            src: "/images/gallery-lab.jpg",
            alt: "Ruang laboratorium komputer dengan meja dan kursi kerja",
            label: "Area kerja",
            caption: "Ruang nyaman untuk belajar dan berdiskusi",
          },
          {
            src: "/images/gallery-code.jpg",
            alt: "Layar komputer menampilkan kode program",
            label: "Kegiatan praktikum",
            caption: "Belajar pemrograman dan pengembangan aplikasi",
          },
        ];
  const prestasiItems: PrestasiViewItem[] = Array.isArray(prestasi.items)
    ? prestasi.items
        .filter(
          (item: any) => item && typeof item === "object" && (item.title || item.student),
        )
        .map((item: any) => ({
          title: String(item.title || ""),
          student: String(item.student || ""),
          year: String(item.year || ""),
          level: String(item.level || ""),
          description: String(item.description || ""),
          image: typeof item.image === "string" ? item.image : "",
        }))
    : [];
  const identity = [
    { label: "Institusi", value: settings?.institusi || IDENTITY[0].value },
    { label: "Program studi", value: settings?.prodi || IDENTITY[1].value },
    { label: "Pengelola", value: settings?.pengelola || IDENTITY[2].value },
    { label: "Lokasi", value: settings?.lokasi || IDENTITY[3].value },
  ];
  const aboutPoints: string[] =
    Array.isArray(about.points) && about.points.length > 0
      ? about.points
      : [
          "Praktikum mata kuliah dengan perangkat yang dirawat secara berkala.",
          "Ruang pengerjaan tugas, penelitian, dan proyek mahasiswa.",
          "Pendampingan dosen, instruktur, dan asisten dosen.",
        ];

  return (
    <PublicShell>
      <header className="hero hero-home">
        <div className="hero-copy">
          <p className="hero-eyebrow">{hero.eyebrow || "> SIOLIK / OPERASIONAL LAB"}</p>
          <h1 className="hero-title">
            {hero.title || "Fakultas Ilmu Komputer Institut Teknologi Garut."}
          </h1>
          <p className="hero-lead">
            {hero.lead ||
              "Fakultas Ilmu Komputer ITG mendukung kegiatan praktikum, penelitian, dan pengembangan kompetensi mahasiswa Program Studi Ilmu Komputer. Fasilitas laboratorium dikelola untuk memastikan kegiatan akademik berjalan tertib, aman, dan terawat."}
          </p>
          <div className="hero-actions">
            <a href={hero.primaryHref || "#fasilitas"} className="btn">
              <Icon name="lab" size={17} /> {hero.primaryLabel || "Lihat fasilitas"}
            </a>
            <a href={hero.secondaryHref || "#menu"} className="btn btn-secondary">
              {hero.secondaryLabel || "Menu informasi"}
            </a>
          </div>
          <div className="hero-stats">
            <div>
              <strong>{labs.length}</strong>
              <span>laboratorium</span>
            </div>
            <div>
              <strong>{activeLabs}</strong>
              <span>berstatus aktif</span>
            </div>
            <div>
              <strong>{totalCapacity}</strong>
              <span>total kapasitas</span>
            </div>
          </div>
        </div>

        <figure className="hero-visual">
          <img
            src={mediaUrl(hero.image) || "/images/hero-lab.jpg"}
            alt={hero.imageAlt || "Perangkat komputer dan mahasiswa yang bekerja bersama di laboratorium"}
          />
          <figcaption className="hero-visual-caption">
            <span className="badge badge-success">{hero.badge || "Laboratorium aktif"}</span>
            <strong>{hero.badgeNote || "Ruang praktikum & kolaborasi"}</strong>
            <span>
              {labs.length > 0
                ? `${labs.length} laboratorium · ${totalCapacity} kursi praktikum`
                : "Komputer, jaringan, dan ruang belajar bersama"}
            </span>
          </figcaption>
        </figure>
      </header>

      <section className="feature-band" style={{ paddingTop: 0 }}>
        <div className="identity-band">
          {identity.map((item) => (
            <div className="identity-item" key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="feature-band">
        <div className="about-split">
          <figure className="media-figure">
            <img
              src={mediaUrl(about.image) || "/images/about-lab.jpg"}
              alt={about.imageAlt || "Mahasiswa bekerja bersama menggunakan komputer di ruang laboratorium"}
            />
            <figcaption>{about.caption || "Belajar, berdiskusi, dan mengerjakan proyek bersama."}</figcaption>
          </figure>
          <div className="about-copy">
            <p className="hero-eyebrow">{about.eyebrow || "Tentang laboratorium"}</p>
            <h2 className="section-title">
              {about.title || "Tempat praktikum, riset, dan pengembangan kompetensi."}
            </h2>
            <p className="section-note">
              {about.note ||
                "Fakultas Ilmu Komputer menjadi ruang belajar bersama bagi mahasiswa Program Studi Ilmu Komputer ITG. Selain untuk praktikum terjadwal, laboratorium digunakan untuk mengerjakan tugas besar, penelitian, dan kegiatan pengembangan keterampilan di bidang komputasi."}
            </p>
            <ul className="info-list info-list-lg">
              {aboutPoints.map((point) => (
                <li key={point}>
                  <Icon name="check" size={17} /> {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="fasilitas" className="feature-band">
        <div className="section-head">
          <div>
            <h2 className="section-title">{facilities.title || "Fasilitas laboratorium"}</h2>
            <p className="section-note">
              {facilities.note || "Pilih ruang untuk melihat detail kapasitas, lokasi, dan galeri fotonya."}
            </p>
          </div>
          <div className="facility-summary">
            <span className="badge badge-muted">{labs.length} ruang terdaftar</span>
            {totalCapacity > 0 && (
              <span className="badge badge-info">{totalCapacity} kursi praktikum</span>
            )}
          </div>
        </div>

        {labs.length === 0 ? (
          <div className="card">
            <div className="empty">
              <Icon name="lab" size={24} />
              <p className="empty-title">Data laboratorium belum tersedia</p>
              <p className="empty-text">Informasi fasilitas akan tampil di sini.</p>
            </div>
          </div>
        ) : (
          <div className="lab-grid">
            {labs.map((lab, index) => {
              const namaLab = labDisplayName(lab.nama, lab.kode);
              const ruangLab = labRoom(lab.nama, lab.lokasi);
              const coverFoto = lab.fotoUrls?.[0] || lab.foto;
              const coverSrc = coverFoto ? fileUrl(coverFoto) : null;
              const showCover = !!coverSrc && !brokenCovers[coverSrc];
              const photoCount = Array.isArray(lab.fotoUrls)
                ? lab.fotoUrls.filter(Boolean).length
                : lab.foto
                  ? 1
                  : 0;
              const isActive = lab.status === "AKTIF";
              return (
                <button
                  type="button"
                  className="lab-fac-card"
                  key={lab.id}
                  style={{ animationDelay: `${Math.min(index, 11) * 35}ms` }}
                  onClick={() => openDetail(lab)}
                  aria-label={`Lihat detail fasilitas ${namaLab}`}
                >
                  <span className="lab-fac-media">
                    <span className="lab-fac-cover" aria-hidden="true">
                      <span className="lab-fac-cover-icon">
                        <Icon name="lab" size={26} />
                      </span>
                    </span>
                    {showCover && coverSrc && (
                      <img
                        src={coverSrc}
                        alt=""
                        className="lab-fac-photo"
                        loading="lazy"
                        onError={() =>
                          setBrokenCovers((prev) => (prev[coverSrc] ? prev : { ...prev, [coverSrc]: true }))
                        }
                      />
                    )}
                    {showCover && <span className="lab-fac-shade" aria-hidden="true" />}
                    <span className={`lab-fac-status ${isActive ? "" : "is-off"}`}>
                      {isActive ? "Aktif" : lab.status || "Nonaktif"}
                    </span>
                    {showCover && photoCount > 0 && (
                      <span className="lab-fac-photocount">{photoCount} foto</span>
                    )}
                    {lab.kode && <span className="lab-fac-code">{lab.kode}</span>}
                  </span>

                  <span className="lab-fac-body">
                    <span className="lab-fac-title">{namaLab}</span>
                    <span className="lab-fac-facts">
                      <span className="lab-fac-fact">
                        <span className="lab-fac-fact-top">
                          <Icon name="home" size={13} /> Lokasi
                        </span>
                        <strong title={`Ruang ${ruangLab}`}>Ruang {ruangLab}</strong>
                      </span>
                      <span className="lab-fac-fact">
                        <span className="lab-fac-fact-top">
                          <Icon name="users" size={13} /> Kapasitas
                        </span>
                        <strong>{lab.kapasitas ?? "-"} orang</strong>
                      </span>
                    </span>
                  </span>

                  <span className="lab-fac-foot">
                    <span>Lihat detail fasilitas</span>
                    <span className="lab-fac-arrow" aria-hidden="true">
                      <Icon name="chevron" size={15} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="feature-band">
        <div className="section-head">
          <div>
            <h2 className="section-title">{gallery.title || "Suasana laboratorium"}</h2>
            <p className="section-note">
              {gallery.note || "Gambaran ruang praktikum dan kegiatan komputasi yang berlangsung di laboratorium."}
            </p>
          </div>
        </div>
        <div className="gallery-grid">
          {galleryItems.map((item, index) => (
            <figure
              className={`gallery-item ${index === 0 ? "gallery-item-wide" : ""}`}
              key={`${item.src}-${index}`}
            >
              <img src={mediaUrl(item.src)} alt={item.alt || item.label || "Foto laboratorium"} loading="lazy" />
              <figcaption>
                <span>{item.label}</span>
                <strong>{item.caption}</strong>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="gallery-credit">
          {gallery.credit ||
            "Foto suasana: Unsplash; Wikimedia Commons - Kiruthikapalani dan LN9267 (CC BY-SA 4.0)."}
        </p>
      </section>

      <section id="prestasi" className="feature-band">
        <div className="section-head">
          <div>
            <h2 className="section-title">{prestasi.title || "Prestasi mahasiswa"}</h2>
            <p className="section-note">
              {prestasi.note ||
                "Capaian dan prestasi mahasiswa Program Studi Ilmu Komputer di berbagai kompetisi dan kegiatan."}
            </p>
          </div>
          {prestasiItems.length > 0 && (
            <div className="facility-summary">
              <span className="badge badge-info">{prestasiItems.length} prestasi tercatat</span>
            </div>
          )}
        </div>

        {prestasiItems.length === 0 ? (
          <div className="card">
            <div className="empty">
              <Icon name="award" size={24} />
              <p className="empty-title">Belum ada prestasi mahasiswa</p>
              <p className="empty-text">
                Prestasi mahasiswa yang ditambahkan koordinator laboratorium akan tampil di sini.
              </p>
            </div>
          </div>
        ) : (
          <div className="prestasi-grid">
            {prestasiItems.map((item, index) => (
              <button
                type="button"
                className="prestasi-card"
                key={`${item.title}-${index}`}
                onClick={() => setPrestasiDetail(item)}
                aria-label={`Lihat detail prestasi ${item.title}`}
              >
                <figure className="prestasi-media">
                  <span className="prestasi-media-fallback" aria-hidden="true">
                    <Icon name="award" size={30} />
                  </span>
                  {item.image && (
                    <img
                      src={mediaUrl(item.image)}
                      alt=""
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  {item.level && <span className="prestasi-level">{item.level}</span>}
                  <span className="prestasi-zoom" aria-hidden="true">
                    <Icon name="search" size={15} />
                  </span>
                </figure>
                <div className="prestasi-body">
                  <h3 className="prestasi-title">{item.title}</h3>
                  {item.student && (
                    <p className="prestasi-student">
                      <Icon name="award" size={15} /> {item.student}
                    </p>
                  )}
                  <span className="prestasi-more">
                    Lihat detail <Icon name="chevron" size={12} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section id="menu" className="feature-band">
        <div className="section-head">
          <div>
            <h2 className="section-title">{menu.title || "Menu informasi"}</h2>
            <p className="section-note">
              {menu.note || "Layanan operasional laboratorium tersedia di halaman terpisah."}
            </p>
          </div>
        </div>
        <div className="menu-grid">
          {menuItems.map((item) => (
            <Link key={item.href} href={item.href} className="menu-card">
              <span className="info-icon">
                <Icon name={item.icon as IconName} size={20} />
              </span>
              <span className="menu-copy">
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </span>
              <Icon name="chevron" size={18} />
            </Link>
          ))}
        </div>
      </section>

      <section className="feature-band" style={{ paddingTop: 0 }}>
        <div className="contact-card">
          <span className="info-icon">
            <Icon name="prodi" size={22} />
          </span>
          <div>
            <h3>Kontak &amp; lokasi</h3>
            <p style={{ whiteSpace: "pre-line" }}>
              {settings?.alamat ||
                "Fakultas Ilmu Komputer, Institut Teknologi Garut\nJl. Mayor Syamsu No. 1, Jayaraga, Tarogong Kidul, Garut, Jawa Barat 44151"}
            </p>
            {(settings?.email || settings?.telepon || settings?.jamLayanan) && (
              <p className="info-hint">
                {[settings?.email, settings?.telepon].filter(Boolean).join(" · ")}
                {settings?.jamLayanan ? ` · ${settings.jamLayanan}` : ""}
              </p>
            )}
            <p className="info-hint">
              {settings?.catatan || "Untuk layanan laboratorium, gunakan menu informasi di atas."}
            </p>
            {settings?.mapsUrl && (
              <a href={settings.mapsUrl} target="_blank" rel="noreferrer" className="back-link" style={{ marginTop: 8 }}>
                Buka peta <Icon name="external" size={13} />
              </a>
            )}
          </div>
        </div>
      </section>

      <Modal
        open={!!prestasiDetail}
        onClose={() => setPrestasiDetail(null)}
        title={prestasiDetail?.title ?? ""}
        subtitle={
          prestasiDetail && (prestasiDetail.level || prestasiDetail.year)
            ? [prestasiDetail.level, prestasiDetail.year].filter(Boolean).join(" · ")
            : undefined
        }
        eyebrow="Detail prestasi mahasiswa"
        size="lg"
        footer={
          <button type="button" className="btn btn-secondary" onClick={() => setPrestasiDetail(null)}>
            Tutup
          </button>
        }
      >
        {prestasiDetail && (
          <div className="prestasi-detail">
            <figure className="prestasi-detail-photo">
              <span className="prestasi-media-fallback" aria-hidden="true">
                <Icon name="award" size={40} />
              </span>
              {prestasiDetail.image && (
                <img
                  src={mediaUrl(prestasiDetail.image)}
                  alt={`Foto prestasi ${prestasiDetail.title}`}
                  loading="eager"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
            </figure>

            {(prestasiDetail.student || prestasiDetail.level || prestasiDetail.year) && (
              <dl className="prestasi-detail-facts">
                {prestasiDetail.student && (
                  <div>
                    <dt>Mahasiswa</dt>
                    <dd>{prestasiDetail.student}</dd>
                  </div>
                )}
                {prestasiDetail.level && (
                  <div>
                    <dt>Tingkat</dt>
                    <dd>{prestasiDetail.level}</dd>
                  </div>
                )}
                {prestasiDetail.year && (
                  <div>
                    <dt>Tahun</dt>
                    <dd>{prestasiDetail.year}</dd>
                  </div>
                )}
              </dl>
            )}

            {prestasiDetail.description && (
              <div className="prestasi-detail-desc">
                <h3>Deskripsi prestasi</h3>
                <p>{prestasiDetail.description}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!detail}
        onClose={closeDetail}
        title={detail ? labDisplayName(detail.nama, detail.kode) : ""}
        subtitle={
          detail
            ? `${detail.kode || "-"} · Kapasitas ${detail.kapasitas ?? "-"} orang`
            : undefined
        }
        eyebrow="Detail laboratorium"
        size="lg"
        headerRight={
          detail ? (
            <span
              className={`badge ${
                detail.status === "AKTIF" ? "badge-success" : "badge-muted"
              } lab-detail-badge`}
            >
              {detail.status === "AKTIF" ? "Aktif" : detail.status || "Nonaktif"}
            </span>
          ) : undefined
        }
        footer={
          detail ? (
            <>
              <Link href="/informasi/peminjaman" className="btn btn-secondary">
                <Icon name="booking" size={16} /> Ajukan peminjaman
              </Link>
              <Link href="/informasi/jadwal" className="btn">
                <Icon name="calendar" size={16} /> Lihat jadwal lab
              </Link>
            </>
          ) : undefined
        }
      >
        {detail && (
          <div className="lab-detail">
            {heroPhoto && (
              <figure className="lab-detail-hero" data-source={heroPhoto.source}>
                <span className="lab-detail-media-fallback" aria-hidden="true">
                  <Icon name="lab" size={26} />
                </span>
                <img
                  src={heroPhoto.src}
                  alt={heroPhoto.alt}
                  loading="eager"
                  onError={() => markPhotoBroken(heroPhoto.src)}
                />
                <figcaption>
                  <span>{heroPhoto.source === "unggahan" ? "Foto lab" : "Ilustrasi"}</span>
                  <strong>{heroPhoto.label}</strong>
                </figcaption>
                {detailLoading && (
                  <span className="lab-detail-loading" role="status">
                    <Icon name="refresh" size={13} /> Memuat foto terbaru…
                  </span>
                )}
              </figure>
            )}

            <div className="lab-detail-facts">
              <div className="lab-detail-fact">
                <span className="lab-detail-fact-icon">
                  <Icon name="lab" size={16} />
                </span>
                <span className="lab-detail-fact-copy">
                  <span>Kode lab</span>
                  <strong>{detail.kode || "-"}</strong>
                </span>
              </div>
              <div className="lab-detail-fact">
                <span className="lab-detail-fact-icon">
                  <Icon name="users" size={16} />
                </span>
                <span className="lab-detail-fact-copy">
                  <span>Kapasitas</span>
                  <strong>{detail.kapasitas ?? "-"} orang</strong>
                </span>
              </div>
              <div className="lab-detail-fact lab-detail-fact-location">
                <span className="lab-detail-fact-icon">
                  <Icon name="home" size={16} />
                </span>
                <span className="lab-detail-fact-copy">
                  <span>Lokasi</span>
                  <strong title={`Ruang ${labRoom(detail.nama, detail.lokasi)}`}>
                    Ruang {labRoom(detail.nama, detail.lokasi)}
                  </strong>
                </span>
              </div>
            </div>

            {galleryPhotos.length > 0 && (
              <div className="lab-detail-gallery-block">
                <div className="lab-detail-gallery-head">
                  <h3>Galeri ruang</h3>
                  <span>{galleryPhotos.length} foto</span>
                </div>
                <div
                  className="lab-detail-gallery"
                  role="group"
                  aria-label="Galeri foto laboratorium"
                >
                  {galleryPhotos.map((photo, index) => (
                    <figure
                      className="lab-detail-photo"
                      data-source={photo.source}
                      key={`${photo.src}-${index}`}
                    >
                      <span className="lab-detail-media-fallback" aria-hidden="true">
                        <Icon name="lab" size={22} />
                      </span>
                      <img
                        src={photo.src}
                        alt={photo.alt}
                        loading="lazy"
                        onError={() => markPhotoBroken(photo.src)}
                      />
                      <figcaption>
                        <span>{photo.source === "unggahan" ? "Foto lab" : "Ilustrasi"}</span>
                        <strong>{photo.label}</strong>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            )}

            <p className="lab-detail-note">
              <Icon name="info" size={15} />
              <span>
                Foto berlabel ilustrasi menunjukkan suasana fasilitas laboratorium. Foto spesifik
                ruang mengikuti unggahan koordinator laboratorium.
              </span>
            </p>
          </div>
        )}
      </Modal>
    </PublicShell>
  );
}
