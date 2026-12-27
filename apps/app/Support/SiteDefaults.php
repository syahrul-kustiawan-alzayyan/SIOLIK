<?php

namespace App\Support;

/**
 * Port dari apps/api/src/content/site-defaults.ts.
 *
 * Nilai awal konten halaman publik dan identitas laboratorium. Dokumen
 * disimpan sebagai JSON di tabel `SiteContent` sehingga Admin System dapat
 * mengubah teks, gambar, dan urutan menu tanpa perlu mengubah kode. Nilai
 * default menjadi cadangan saat database belum memiliki dokumen.
 */
class SiteDefaults
{
    public const DEFAULT_CONTENT = [
        'hero' => [
            'eyebrow' => '> SIOLIK / OPERASIONAL LAB',
            'title' => 'Fakultas Ilmu Komputer Institut Teknologi Garut.',
            'lead' => 'Fakultas Ilmu Komputer ITG mendukung kegiatan praktikum, penelitian, dan pengembangan kompetensi mahasiswa Program Studi Ilmu Komputer. Fasilitas laboratorium dikelola untuk memastikan kegiatan akademik berjalan tertib, aman, dan terawat.',
            'primaryLabel' => 'Lihat fasilitas',
            'primaryHref' => '#fasilitas',
            'secondaryLabel' => 'Menu informasi',
            'secondaryHref' => '#menu',
            'image' => '/images/hero-lab.jpg',
            'imageAlt' => 'Perangkat komputer dan mahasiswa yang bekerja bersama di laboratorium',
            'badge' => 'Laboratorium aktif',
            'badgeNote' => 'Ruang praktikum & kolaborasi',
        ],
        'about' => [
            'eyebrow' => 'Tentang laboratorium',
            'title' => 'Tempat praktikum, riset, dan pengembangan kompetensi.',
            'note' => 'Fakultas Ilmu Komputer menjadi ruang belajar bersama bagi mahasiswa Program Studi Ilmu Komputer ITG. Selain untuk praktikum terjadwal, laboratorium digunakan untuk mengerjakan tugas besar, penelitian, dan kegiatan pengembangan keterampilan di bidang komputasi.',
            'points' => [
                'Praktikum mata kuliah dengan perangkat yang dirawat secara berkala.',
                'Ruang pengerjaan tugas, penelitian, dan proyek mahasiswa.',
                'Pendampingan dosen, instruktur, dan asisten dosen.',
            ],
            'image' => '/images/about-lab.jpg',
            'imageAlt' => 'Mahasiswa bekerja bersama menggunakan komputer di ruang laboratorium',
            'caption' => 'Belajar, berdiskusi, dan mengerjakan proyek bersama.',
        ],
        'facilities' => [
            'title' => 'Fasilitas laboratorium',
            'note' => 'Pilih ruang untuk melihat detail kapasitas, lokasi, dan galeri fotonya.',
        ],
        'gallery' => [
            'title' => 'Suasana laboratorium',
            'note' => 'Gambaran ruang praktikum dan kegiatan komputasi yang berlangsung di laboratorium.',
            'credit' => 'Foto suasana: Unsplash; Wikimedia Commons - Kiruthikapalani dan LN9267 (CC BY-SA 4.0).',
            'items' => [
                [
                    'src' => '/images/gallery-computers.jpg',
                    'alt' => 'Barisan komputer dan meja praktikum di ruang laboratorium',
                    'label' => 'Ruang praktikum',
                    'caption' => 'Komputer siap pakai untuk kegiatan terjadwal',
                ],
                [
                    'src' => '/images/gallery-lab.jpg',
                    'alt' => 'Ruang laboratorium komputer dengan meja dan kursi kerja',
                    'label' => 'Area kerja',
                    'caption' => 'Ruang nyaman untuk belajar dan berdiskusi',
                ],
                [
                    'src' => '/images/gallery-code.jpg',
                    'alt' => 'Layar komputer menampilkan kode program',
                    'label' => 'Kegiatan praktikum',
                    'caption' => 'Belajar pemrograman dan pengembangan aplikasi',
                ],
            ],
        ],
        'prestasi' => [
            'title' => 'Prestasi mahasiswa',
            'note' => 'Capaian dan prestasi mahasiswa Program Studi Ilmu Komputer di berbagai kompetisi dan kegiatan.',
            'items' => [],
        ],
        'menu' => [
            'title' => 'Menu informasi',
            'note' => 'Layanan operasional laboratorium tersedia di halaman terpisah.',
            'items' => [
                [
                    'href' => '/informasi/jadwal',
                    'label' => 'Jadwal Lab',
                    'detail' => 'Praktikum dan pemakaian ruang',
                    'icon' => 'calendar',
                    'enabled' => true,
                ],
                [
                    'href' => '/informasi/peminjaman',
                    'label' => 'Peminjaman Lab',
                    'detail' => 'Ajukan pemakaian di luar jadwal',
                    'icon' => 'booking',
                    'enabled' => true,
                ],
                [
                    'href' => '/informasi/kendala',
                    'label' => 'Pelaporan Kendala',
                    'detail' => 'Laporkan kerusakan fasilitas',
                    'icon' => 'issue',
                    'enabled' => true,
                ],
                [
                    'href' => '/informasi/program',
                    'label' => 'Program',
                    'detail' => 'Kegiatan dan pendaftaran fakultas',
                    'icon' => 'program',
                    'enabled' => true,
                ],
                [
                    'href' => '/informasi/rekrutmen',
                    'label' => 'Rekrutmen',
                    'detail' => 'Instruktur dan asisten dosen',
                    'icon' => 'recruitment',
                    'enabled' => true,
                ],
            ],
        ],
        'pages' => [
            'jadwal' => [
                'eyebrow' => 'Informasi laboratorium',
                'title' => 'Jadwal laboratorium',
                'note' => 'Jadwal praktikum yang sedang berjalan. Slot di luar jadwal ini dapat diajukan melalui halaman peminjaman.',
            ],
            'peminjaman' => [
                'eyebrow' => 'Informasi laboratorium',
                'title' => 'Peminjaman laboratorium',
                'note' => 'Ajukan pemakaian lab di luar jadwal praktikum. Tidak perlu masuk - cukup isi data dan gunakan email Anda untuk memantau status kapan saja.',
            ],
            'kendala' => [
                'eyebrow' => 'Informasi laboratorium',
                'title' => 'Pelaporan kendala laboratorium',
                'note' => 'Laporkan kerusakan perangkat, gangguan jaringan, atau masalah fasilitas. Tidak perlu masuk - isi deskripsi dan minimal salah satu kontak (email atau NIM) kami catat untuk ditindaklanjuti.',
            ],
            'program' => [
                'eyebrow' => 'Informasi laboratorium',
                'title' => 'Program & kegiatan fakultas',
                'note' => 'Seminar, pelatihan, dan kegiatan fakultas yang dapat diikuti mahasiswa. Pilih program untuk melihat detail dan membuka formulir pendaftaran.',
            ],
            'rekrutmen' => [
                'eyebrow' => 'Informasi laboratorium',
                'title' => 'Rekrutmen instruktur & asisten dosen',
                'note' => 'Lowongan yang sedang dibuka untuk mahasiswa maupun umum. Pilih salah satu lowongan untuk membuka formulir lamaran.',
            ],
        ],
    ];

    public const DEFAULT_SETTINGS = [
        'institusi' => 'Institut Teknologi Garut',
        'prodi' => 'Ilmu Komputer',
        'pengelola' => 'Fakultas Ilmu Komputer',
        'lokasi' => 'Kampus ITG, Garut',
        'alamat' => "Fakultas Ilmu Komputer, Institut Teknologi Garut\nJl. Mayor Syamsu No. 1, Jayaraga, Tarogong Kidul, Garut, Jawa Barat 44151",
        'email' => 'lab.ilkom@itg.ac.id',
        'telepon' => '(0262) 123456',
        'jamLayanan' => 'Senin-Jumat, 08.00-16.00 WIB',
        'mapsUrl' => '',
        'catatan' => 'Untuk layanan laboratorium, gunakan menu informasi di atas.',
    ];

    /**
     * Setara `mergeDefaults()` di site-defaults.ts: gabungkan dokumen
     * tersimpan dengan nilai default. Array diganti utuh agar admin dapat
     * menghapus/menyusun ulang item (mis. urutan menu), sedangkan objek
     * digabung secara rekursif agar field baru tetap punya nilai default.
     */
    public static function merge(array $defaults, mixed $stored): mixed
    {
        if (! self::isPlainObject($stored)) {
            return $stored === null ? $defaults : $stored;
        }

        $result = $defaults;
        foreach ($stored as $key => $value) {
            if (is_array($value) && $value !== [] && array_is_list($value)) {
                // Array JSON: diganti utuh.
                $result[$key] = $value;
            } elseif (is_array($value) && self::isPlainObject($defaults[$key] ?? null)) {
                // Objek bersarang: digabung rekursif.
                $result[$key] = self::merge($defaults[$key], $value);
            } else {
                $result[$key] = $value;
            }
        }

        return $result;
    }

    /**
     * Setara `isPlainObject()` di site-defaults.ts. Array PHP kosong
     * dianggap objek (JSON `{}` juga terdekode menjadi `[]`); nilai yang
     * tidak mungkin berasal dari objek (scalar, list non-kosong) bukan
     * plain object.
     */
    public static function isPlainObject(mixed $value): bool
    {
        return is_array($value) && ($value === [] || ! array_is_list($value));
    }
}
