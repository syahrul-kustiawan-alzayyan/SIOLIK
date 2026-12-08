/**
 * Nilai awal konten halaman publik dan identitas laboratorium.
 *
 * Dokumen disimpan sebagai JSON di tabel `SiteContent` sehingga Admin System
 * dapat mengubah teks, gambar, dan urutan menu tanpa perlu mengubah kode.
 * Nilai default menjadi cadangan saat database belum memiliki dokumen.
 */

export type PageCopy = {
  eyebrow: string;
  title: string;
  note: string;
};

export type MenuItemCopy = {
  href: string;
  label: string;
  detail: string;
  icon: string;
  enabled: boolean;
};

export type GalleryItemCopy = {
  src: string;
  alt: string;
  label: string;
  caption: string;
};

export type SiteContentData = {
  hero: {
    eyebrow: string;
    title: string;
    lead: string;
    primaryLabel: string;
    primaryHref: string;
    secondaryLabel: string;
    secondaryHref: string;
    image: string;
    imageAlt: string;
    badge: string;
    badgeNote: string;
  };
  about: {
    eyebrow: string;
    title: string;
    note: string;
    points: string[];
    image: string;
    imageAlt: string;
    caption: string;
  };
  facilities: {
    title: string;
    note: string;
  };
  gallery: {
    title: string;
    note: string;
    credit: string;
    items: GalleryItemCopy[];
  };
  menu: {
    title: string;
    note: string;
    items: MenuItemCopy[];
  };
  pages: {
    jadwal: PageCopy;
    peminjaman: PageCopy;
    kendala: PageCopy;
    rekrutmen: PageCopy;
  };
};

export type SiteSettingsData = {
  institusi: string;
  prodi: string;
  pengelola: string;
  lokasi: string;
  alamat: string;
  email: string;
  telepon: string;
  jamLayanan: string;
  mapsUrl: string;
  catatan: string;
};

export const DEFAULT_CONTENT: SiteContentData = {
  hero: {
    eyebrow: "> SIOLIK / OPERASIONAL LAB",
    title: "Laboratorium Ilmu Komputer Institut Teknologi Garut.",
    lead: "Laboratorium Ilmu Komputer ITG mendukung kegiatan praktikum, penelitian, dan pengembangan kompetensi mahasiswa Program Studi Ilmu Komputer. Fasilitas laboratorium dikelola untuk memastikan kegiatan akademik berjalan tertib, aman, dan terawat.",
    primaryLabel: "Lihat fasilitas",
    primaryHref: "#fasilitas",
    secondaryLabel: "Menu informasi",
    secondaryHref: "#menu",
    image: "/images/hero-lab.jpg",
    imageAlt: "Perangkat komputer dan mahasiswa yang bekerja bersama di laboratorium",
    badge: "Laboratorium aktif",
    badgeNote: "Ruang praktikum & kolaborasi",
  },
  about: {
    eyebrow: "Tentang laboratorium",
    title: "Tempat praktikum, riset, dan pengembangan kompetensi.",
    note: "Laboratorium Ilmu Komputer menjadi ruang belajar bersama bagi mahasiswa Program Studi Ilmu Komputer ITG. Selain untuk praktikum terjadwal, laboratorium digunakan untuk mengerjakan tugas besar, penelitian, dan kegiatan pengembangan keterampilan di bidang komputasi.",
    points: [
      "Praktikum mata kuliah dengan perangkat yang dirawat secara berkala.",
      "Ruang pengerjaan tugas, penelitian, dan proyek mahasiswa.",
      "Pendampingan dosen, instruktur, dan asisten dosen.",
    ],
    image: "/images/about-lab.jpg",
    imageAlt: "Mahasiswa bekerja bersama menggunakan komputer di ruang laboratorium",
    caption: "Belajar, berdiskusi, dan mengerjakan proyek bersama.",
  },
  facilities: {
    title: "Fasilitas laboratorium",
    note: "Pilih ruang untuk melihat detail kapasitas, lokasi, dan galeri fotonya.",
  },
  gallery: {
    title: "Suasana laboratorium",
    note: "Gambaran ruang praktikum dan kegiatan komputasi yang berlangsung di laboratorium.",
    credit: "Foto suasana: Unsplash; Wikimedia Commons - Kiruthikapalani dan LN9267 (CC BY-SA 4.0).",
    items: [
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
    ],
  },
  menu: {
    title: "Menu informasi",
    note: "Layanan operasional laboratorium tersedia di halaman terpisah.",
    items: [
      {
        href: "/informasi/jadwal",
        label: "Jadwal Lab",
        detail: "Praktikum dan pemakaian ruang",
        icon: "calendar",
        enabled: true,
      },
      {
        href: "/informasi/peminjaman",
        label: "Peminjaman Lab",
        detail: "Ajukan pemakaian di luar jadwal",
        icon: "booking",
        enabled: true,
      },
      {
        href: "/informasi/kendala",
        label: "Pelaporan Kendala",
        detail: "Laporkan kerusakan fasilitas",
        icon: "issue",
        enabled: true,
      },
      {
        href: "/informasi/rekrutmen",
        label: "Rekrutmen",
        detail: "Instruktur dan asisten dosen",
        icon: "recruitment",
        enabled: true,
      },
    ],
  },
  pages: {
    jadwal: {
      eyebrow: "Informasi laboratorium",
      title: "Jadwal laboratorium",
      note: "Jadwal praktikum yang sedang berjalan. Slot di luar jadwal ini dapat diajukan melalui halaman peminjaman.",
    },
    peminjaman: {
      eyebrow: "Informasi laboratorium",
      title: "Peminjaman laboratorium",
      note: "Ajukan pemakaian lab di luar jadwal praktikum. Tidak perlu masuk - cukup isi data dan gunakan email Anda untuk memantau status kapan saja.",
    },
    kendala: {
      eyebrow: "Informasi laboratorium",
      title: "Pelaporan kendala laboratorium",
      note: "Laporkan kerusakan perangkat, gangguan jaringan, atau masalah fasilitas. Tidak perlu masuk - isi deskripsi dan minimal salah satu kontak (email atau NIM) kami catat untuk ditindaklanjuti.",
    },
    rekrutmen: {
      eyebrow: "Informasi laboratorium",
      title: "Rekrutmen instruktur & asisten dosen",
      note: "Lowongan yang sedang dibuka untuk mahasiswa maupun umum. Pilih salah satu lowongan untuk membuka formulir lamaran.",
    },
  },
};

export const DEFAULT_SETTINGS: SiteSettingsData = {
  institusi: "Institut Teknologi Garut",
  prodi: "Ilmu Komputer",
  pengelola: "Laboratorium Ilmu Komputer",
  lokasi: "Kampus ITG, Garut",
  alamat:
    "Gedung Ilmu Komputer, Institut Teknologi Garut\nJl. Mayor Syamsu No. 1, Jayaraga, Tarogong Kidul, Garut, Jawa Barat 44151",
  email: "lab.ilkom@itg.ac.id",
  telepon: "(0262) 123456",
  jamLayanan: "Senin-Jumat, 08.00-16.00 WIB",
  mapsUrl: "",
  catatan: "Untuk layanan laboratorium, gunakan menu informasi di atas.",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Gabungkan dokumen tersimpan dengan nilai default. Array diganti utuh agar
 * admin dapat menghapus/menyusun ulang item (mis. urutan menu), sedangkan
 * objek digabung agar field baru tetap punya nilai default.
 */
export function mergeDefaults<T>(defaults: T, stored: unknown): T {
  if (!isPlainObject(defaults) || !isPlainObject(stored)) {
    return (stored === undefined || stored === null ? defaults : stored) as T;
  }
  const result: Record<string, unknown> = { ...defaults };
  for (const [key, value] of Object.entries(stored)) {
    if (Array.isArray(value)) {
      result[key] = value;
    } else if (isPlainObject(value) && isPlainObject((defaults as Record<string, unknown>)[key])) {
      result[key] = mergeDefaults((defaults as Record<string, unknown>)[key], value);
    } else if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as T;
}
