"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, router, usePage } from "@inertiajs/react";
import { api, getSelectedPeriodeId, setSelectedPeriodeId } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import { BrandFullRail, BrandIcon } from "./Brand";
import { Icon, IconName } from "./Icon";
import { useConfirm } from "@/components/Modal";

type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  roles: string[] | null;
  group: string;
  /** Grup khusus saat pengguna berperan koordinator, agar menu utamanya mengelompok. */
  coordGroup?: string;
  /** Grup khusus saat pengguna berperan admin system, agar menu administrasinya terstruktur. */
  adminGroup?: string;
  /** Peran yang tidak boleh melihat menu ini meskipun roles-nya null. */
  hiddenFor?: string[];
  /** Label alternatif untuk kaprodi, mis. menu absensi yang berisi rekap. */
  kaprodiLabel?: string;
};

const NAV: NavItem[] = [
  // --- Operasi Laboratorium ---
  { href: "/dashboard", label: "Dasbor", icon: "terminal", roles: ["ADMIN_SYSTEM", "COORDINATOR"], group: "Operasi Laboratorium" },
  { href: "/dekan/dashboard", label: "Dasbor Dekan", icon: "dashboard", roles: ["DEKAN"], group: "Operasi Laboratorium" },
  { href: "/koordinator", label: "Dasbor Koordinator", icon: "network", roles: ["ADMIN_SYSTEM", "COORDINATOR"], group: "Operasi Laboratorium", coordGroup: "Operasi Laboratorium" },
  { href: "/kaprodi", label: "Dasbor Kaprodi", icon: "database", roles: ["ADMIN_SYSTEM", "KAPRODI"], group: "Operasi Laboratorium" },
  { href: "/instruktur", label: "Dasbor Instruktur", icon: "code", roles: ["INSTRUKTUR"], group: "Operasi Laboratorium" },
  { href: "/schedules", label: "Jadwal", icon: "calendar", roles: ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR", "KAPRODI", "DEKAN"], group: "Operasi Laboratorium", coordGroup: "Operasi Laboratorium" },
  { href: "/jadwal-tambahan", label: "Jadwal Tambahan", icon: "calendar", roles: ["ADMIN_SYSTEM", "COORDINATOR"], group: "Operasi Laboratorium", coordGroup: "Operasi Laboratorium" },
  { href: "/courses", label: "Mata Kuliah", icon: "code", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "DEKAN"], group: "Manajemen Data", coordGroup: "Manajemen Pengajar" },
  { href: "/dosen", label: "Dosen", icon: "users", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "DEKAN"], group: "Manajemen Data", coordGroup: "Manajemen Pengajar", hiddenFor: ["INSTRUKTUR"] },
  { href: "/staff", label: "Instruktur & Asisten", icon: "staff", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI", "DEKAN"], group: "Manajemen Data", coordGroup: "Manajemen Pengajar", hiddenFor: ["INSTRUKTUR"] },
  { href: "/bookings", label: "Peminjaman", icon: "booking", roles: ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR", "DEKAN"], group: "Operasi Laboratorium", coordGroup: "Operasi Laboratorium", hiddenFor: ["INSTRUKTUR"] },
  { href: "/attendance", label: "Absensi", kaprodiLabel: "Rekap Absensi", icon: "scan-line", roles: ["ADMIN_SYSTEM", "INSTRUKTUR", "KAPRODI"], group: "Operasi Laboratorium" },
  { href: "/kaprodi/attendance", label: "Kehadiran", icon: "scan-line", roles: ["KAPRODI"], group: "Operasi Laboratorium" },
  { href: "/issues", label: "Kendala", icon: "issue", roles: ["ADMIN_SYSTEM", "COORDINATOR", "DEKAN"], group: "Operasi Laboratorium", coordGroup: "Operasi Laboratorium", hiddenFor: ["INSTRUKTUR"] },
  { href: "/dekan/attendance", label: "Kehadiran", icon: "scan-line", roles: ["DEKAN"], group: "Operasi Laboratorium" },
  { href: "/instruktur/matakuliah", label: "Mata Kuliah Saya", icon: "book", roles: ["INSTRUKTUR"], group: "Operasi Laboratorium" },
  { href: "/program", label: "Program", icon: "program", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"], group: "Manajemen Data", coordGroup: "Konten Publik", hiddenFor: ["INSTRUKTUR"] },
  { href: "/recruitment", label: "Rekrutmen", icon: "recruitment", roles: ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"], group: "Manajemen Data", coordGroup: "Manajemen Pengajar", hiddenFor: ["INSTRUKTUR", "DEKAN"] },
  { href: "/labs", label: "Lab", icon: "cpu", roles: ["ADMIN_SYSTEM", "COORDINATOR", "DEKAN"], group: "Manajemen Data", coordGroup: "Data Referensi", hiddenFor: ["INSTRUKTUR"] },
  { href: "/inventory", label: "Inventaris", icon: "database", roles: ["ADMIN_SYSTEM", "COORDINATOR", "DEKAN"], group: "Manajemen Data", coordGroup: "Data Referensi", hiddenFor: ["INSTRUKTUR"] },
  { href: "/konten", label: "Prestasi Mahasiswa", icon: "award", roles: ["ADMIN_SYSTEM", "COORDINATOR"], group: "Manajemen Data", coordGroup: "Konten Publik", hiddenFor: ["INSTRUKTUR"] },
  { href: "/attendance/admin", label: "Admin Absensi", icon: "attendance", roles: ["ADMIN_SYSTEM"], group: "Manajemen Data" },
  { href: "/insentif", label: "Insentif", icon: "binary", roles: ["ADMIN_SYSTEM", "KAPRODI"], group: "Manajemen Data" },

  // --- Wawasan & Sistem ---
  { href: "/reports", label: "Laporan", icon: "network", roles: ["ADMIN_SYSTEM"], group: "Wawasan & Sistem" },
  { href: "/prodi", label: "Prodi", icon: "network", roles: ["ADMIN_SYSTEM"], group: "Wawasan & Sistem" },
  { href: "/audit", label: "Jejak Audit", icon: "shield", roles: ["ADMIN_SYSTEM"], group: "Wawasan & Sistem" },
  { href: "/bugs", label: "Pantau Bug", icon: "alert", roles: ["ADMIN_SYSTEM"], group: "Wawasan & Sistem" },
  { href: "/users", label: "Pengguna", icon: "users", roles: ["ADMIN_SYSTEM"], group: "Wawasan & Sistem" },
];

/**
 * Admin System memiliki menu terpisah agar area administrasi tidak bercampur
 * dengan menu operasional. Menu lain tetap dapat diakses lewat URL bila
 * diperlukan, tetapi tidak ditampilkan di sidebar.
 */
const ADMIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard Admin", icon: "dashboard", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Dasbor" },
  { href: "/users", label: "Pengguna", icon: "users", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Manajemen Data" },
  { href: "/periode", label: "Periode", icon: "calendar", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Manajemen Data" },
  { href: "/attendance/admin", label: "Absensi", icon: "attendance", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Absensi" },
  { href: "/konten", label: "Konten", icon: "content", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Konten & Pengaturan" },
  { href: "/program", label: "Program", icon: "program", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Konten & Pengaturan" },
  { href: "/pengaturan", label: "Pengaturan", icon: "settings", roles: ["ADMIN_SYSTEM"], group: "Admin System", adminGroup: "Konten & Pengaturan" },
];

function initials(name?: string) {
  if (!name) return "?";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export default function Chrome({ children }: { children: React.ReactNode }) {
  const { url } = usePage();
  const pathname = url.split("?")[0];
  const [user, setUser] = useState<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [checkedPath, setCheckedPath] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [today, setToday] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [periods, setPeriods] = useState<any[]>([]);
  const [currentPeriod, setCurrentPeriod] = useState<any>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const isPublic =
    pathname === "/login" || pathname === "/" || pathname.startsWith("/informasi");

  // Halaman validasi KM dipakai petugas di ponsel: tampil mandiri tanpa rail
  // dan topbar agar layar kecil tidak terpotong navigasi.
  const isStandalone = pathname === "/attendance/validate";

  useEffect(() => {
    setOpen(window.localStorage.getItem("labops.rail") === "open");
    setToday(
      new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    );
  }, []);

  // Drawer navigasi ponsel: pilihan lebar/sempit dari desktop tidak boleh
  // terbawa, jadi drawer selalu mulai tertutup dan hanya dibuka lewat tombol.
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileNavOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.classList.add("rail-lock");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("rail-lock");
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    // Kembali ke tampilan desktop: tutup drawer agar tidak menempel di rail.
    const mq = window.matchMedia("(min-width: 861px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileNavOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const loadUser = useCallback(() => {
    let cancelled = false;
    api<{ user: any }>("/auth/me")
      .then((d) => {
        if (!cancelled) setUser(d.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoaded(true);
          setCheckedPath(pathname);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    // Halaman publik tidak memakai kerangka dasbor; /auth/me sudah diambil
    // oleh PublicShell bila perlu, jadi lewati permintaan ganda.
    if (isPublic || isStandalone) return;
    return loadUser();
  }, [isPublic, isStandalone, loadUser]);

  // Nama/username yang diubah di halaman profil langsung terlihat di topbar
  // dan sidebar tanpa perlu memuat ulang halaman.
  useEffect(() => {
    const handler = () => loadUser();
    window.addEventListener("labops:profile-changed", handler);
    return () => window.removeEventListener("labops:profile-changed", handler);
  }, [loadUser]);

  const loadNotifications = useCallback(async () => {
    try {
      const [list, count] = await Promise.all([
        api<any[]>("/notifications"),
        api<number>("/notifications/unread-count"),
      ]);
      setNotifications(list);
      setUnread(count);
    } catch {
      /* diamkan, notifikasi bukan alur kritis */
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadNotifications();
    const id = setInterval(loadNotifications, 60_000);
    return () => clearInterval(id);
  }, [user, loadNotifications]);

  const loadPeriods = useCallback(async () => {
    try {
      const data = await api<any[]>("/periode");
      setPeriods(data);

      // Periode berjalan ditentukan server dari status + rentang tanggal.
      // Instruktur selalu mengikuti periode berjalan; peran lain boleh memilih
      // periode lain untuk dilihat (pilihan lokal di perangkat).
      const role = user?.role;
      const berjalan = data.find((p) => p.berjalan) || data[0];

      // Ambil pilihan tersimpan, tapi pastikan masih ada di database.
      // Setelah reset/re-seed database, id lama bisa tidak valid dan membuat
      // semua halaman terfilter ke periode yang tidak ada (data tampak kosong).
      let storedId: string | null = null;
      try {
        storedId = getSelectedPeriodeId(user?.id);
      } catch {
        /* localStorage tidak tersedia */
      }
      const stored = storedId ? data.find((p) => p.id === storedId) : undefined;
      const cur = role === "INSTRUKTUR" ? berjalan : stored || berjalan;
      setCurrentPeriod(cur || null);

      if (cur?.id) {
        try {
          if (storedId !== cur.id) setSelectedPeriodeId(user!.id, cur.id);
        } catch {
          /* abaikan */
        }
        // Pilihan lama berbeda dari periode yang dipakai (atau kunjungan pertama
        // tanpa pilihan tersimpan): beri tahu halaman agar memuat ulang data
        // sesuai periode yang benar.
        if (storedId !== cur.id) {
          try {
            window.dispatchEvent(
              new CustomEvent("labops:periode-changed", { detail: { periodeId: cur.id } }),
            );
          } catch {
            /* abaikan */
          }
        }
      }
    } catch {
      /* periode bersifat opsional di sidebar */
    }
  }, [user]);

  useEffect(() => {
    if (loaded && user) loadPeriods();
  }, [loaded, user, loadPeriods]);

  function switchPeriod(periodeId: string) {
    const cur = periods.find((p) => p.id === periodeId) || null;
    setCurrentPeriod(cur);
    // Simpan pilihan periode ke localStorage agar halaman lain bisa menggunakannya.
    try {
      if (user?.id) setSelectedPeriodeId(user.id, periodeId);
    } catch {
      /* abaikan jika localStorage tidak tersedia */
    }
    // Beri tahu semua halaman untuk memuat ulang data sesuai periode baru.
    try {
      window.dispatchEvent(
        new CustomEvent("labops:periode-changed", { detail: { periodeId } }),
      );
    } catch {
      /* abaikan */
    }
  }

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setNotifOpen(false);
    }
    if (notifOpen) document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [notifOpen]);

  useEffect(() => {
    // Tunggu hasil /auth/me untuk path ini agar tidak memakai status pengguna
    // dari halaman sebelumnya (mis. setelah login dari /login).
    if (checkedPath !== pathname) return;
    // Halaman validasi QR oleh KM kelas bisa diakses tanpa login.
    if (!user && !isPublic && pathname !== "/attendance/validate") {
      router.visit(`/login?next=${encodeURIComponent(pathname)}`, { replace: true });
    }
  }, [checkedPath, pathname, user, isPublic, router]);

  function toggleRail() {
    const next = !open;
    setOpen(next);
    window.localStorage.setItem("labops.rail", next ? "open" : "closed");
  }

  async function logout() {
    const ok = await confirm({
      title: "Keluar dari akun?",
      message: (
        <>
          Yakin ingin keluar dari akun <strong>{user?.nama || user?.email}</strong>?
          Semua sesi yang aktif akan ditutup.
        </>
      ),
      confirmLabel: "Keluar",
    });
    if (!ok) return;
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      /* tetap arahkan ke login */
    }
    router.visit("/login");
  }

  async function markRead(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnread((u) => Math.max(0, u - 1));
    } catch {
      /* abaikan */
    }
  }

  async function markAll() {
    try {
      await api("/notifications/read-all", { method: "PATCH" });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnread(0);
    } catch {
      /* abaikan */
    }
  }

  if (isPublic || isStandalone) return <>{children}</>;

  const role = user?.role;
  // Periode yang sedang ditampilkan: pilihan lokal per pengguna, default periode berjalan.
  const effectivePeriodId = currentPeriod?.id;
  const isInstruktur = role === "INSTRUKTUR";
  const isKaprodi = role === "KAPRODI";
  const isDekan = role === "DEKAN";
  // Admin System memakai daftar menu administrasi yang ringkas.
  const nav = role === "ADMIN_SYSTEM" ? ADMIN_NAV : NAV;
  const labelOf = (n: NavItem) =>
    isKaprodi && n.kaprodiLabel ? n.kaprodiLabel : n.label;
  // Koordinator terbatas hanya pada 6 menu utama + dasbor koordinator itu sendiri.
  // Instruktur/asdos memakai menu kerja sendiri; lab, inventaris, personel, dan
  // rekrutmen adalah data manajemen yang tidak boleh mereka lihat.
  // Kaprodi hanya melihat menu terkait prodi miliknya.
  const allowed = nav.filter((n) => {
    if (role && n.hiddenFor?.includes(role)) return false;
    if (role === "COORDINATOR") return n.href === "/koordinator" || !!n.coordGroup;
    if (isKaprodi) return n.href === "/kaprodi" || (n.roles && n.roles.includes("KAPRODI"));
    if (!n.roles) return true;
    return !!role && n.roles.includes(role);
  });
  const groupOf = (n: NavItem) => {
    if (role === "ADMIN_SYSTEM") return n.adminGroup ?? n.group;
    if (role === "COORDINATOR" && n.coordGroup) return n.coordGroup;
    if (isKaprodi) {
      // Section khusus kaprodi, tidak mengikuti section koordinator
      if (
        n.href === "/kaprodi" ||
        n.href === "/schedules" ||
        n.href === "/attendance" ||
        n.href === "/kaprodi/attendance" ||
        n.href === "/issues"
      ) {
        return "Dasbor & Operasi";
      }
      if (n.href === "/courses" || n.href === "/staff" || n.href === "/dosen") return "Manajemen Pengajar";
      if (n.href === "/insentif") return "Keuangan";
      return "Menu Kaprodi";
    }
    if (isDekan) {
      // Dekan: kelompokkan menu per section agar navigasi terstruktur.
      if (n.href === "/dekan/dashboard" || n.href === "/dashboard") return "Dasbor";
      if (n.href === "/schedules" || n.href === "/bookings" || n.href === "/issues" || n.href === "/dekan/attendance") return "Operasi Laboratorium";
      if (n.href === "/courses" || n.href === "/dosen" || n.href === "/staff") return "Manajemen Akademik";
      if (n.href === "/labs" || n.href === "/inventory") return "Sumber Daya Lab";
      return "Menu Dekan";
    }
    if (isInstruktur) {
      // Bagi menu instruktur menjadi beberapa section agar navigasi lebih terstruktur,
      // bukan satu section panjang dengan semua menu kerja.
      if (n.href === "/instruktur") return "Dasbor";
      if (n.href === "/schedules") return "Jadwal & Kelas";
      if (n.href === "/attendance") return "Absensi";
      if (n.href === "/instruktur/matakuliah") return "Mata Kuliah";
      return "Menu Instruktur";
    }
    return n.group;
  };
  const groups = Array.from(new Set(allowed.map(groupOf)));
  const current = nav.find((n) => n.href === pathname);
  // Halaman notifikasi tetap dapat dibuka dari tombol lonceng, walau tidak lagi ada di sidebar.
  const pageTitle = current ? labelOf(current) : (pathname.startsWith("/notifications") ? "Notifikasi" : "SIOLIK");
  const homeHref =
    role === "COORDINATOR"
      ? "/koordinator"
      : isKaprodi
        ? "/kaprodi"
        : isDekan
          ? "/dekan/dashboard"
          : isInstruktur
            ? "/instruktur"
            : "/dashboard";
  // Jika beberapa menu berbagi prefix (mis. /attendance dan /attendance/admin),
  // hanya menu dengan prefix terpanjang yang ditandai aktif.
  const activeHref = allowed
    .filter((n) => pathname === n.href || pathname.startsWith(n.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="app-shell">
      <aside
        id="rail-navigasi"
        className={`rail ${open || mobileNavOpen ? "is-open" : ""} ${mobileNavOpen ? "is-mobile-open" : ""}`}
        aria-label="Navigasi utama"
      >
        <Link
          href={homeHref}
          className="rail-brand"
          style={{ textDecoration: "none" }}
          title="SIOLIK - Beranda"
          aria-label="SIOLIK - Beranda"
        >
          {open || mobileNavOpen ? (
            <span className="rail-brand-full-wrap">
              <BrandFullRail width={196} className="rail-brand-full" priority />
            </span>
          ) : (
            <span className="rail-mark rail-mark-image" aria-hidden="true">
              <BrandIcon size={30} priority />
            </span>
          )}
        </Link>

        {loaded && user && periods.length > 0 && !isInstruktur && (
          <div className="rail-period">
            <label className="rail-period-label">Periode</label>
            <div className="rail-period-wrap">
              <select
                className="rail-period-select input"
                value={effectivePeriodId || ""}
                onChange={(e) => switchPeriod(e.target.value)}
                aria-label="Pilih periode akademik"
              >
                {periods.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    disabled={p.deletedAt}
                    className={p.id === effectivePeriodId ? "rail-period-active" : undefined}
                  >
                    {p.nama}
                  </option>
                ))}
              </select>
              {currentPeriod && (
                <span className="rail-period-dot" aria-hidden="true" />
              )}
            </div>
            {currentPeriod && (
              <div className="rail-period-status">
                <span className="rail-period-status-dot" aria-hidden="true" />
                <span className="rail-period-status-text">
                  {currentPeriod.berjalan ? "Berjalan" : "Periode"}: {currentPeriod.nama}
                </span>
              </div>
            )}
          </div>
        )}

        <nav className="rail-nav">
          {groups.map((group) => (
            <div key={group}>
              <div className="rail-section">{group}</div>
              {allowed
                .filter((n) => groupOf(n) === group)
                .map((n) => {
                  const active = n.href === activeHref;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      className={`rail-link ${active ? "active" : ""}`}
                      title={labelOf(n)}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon name={n.icon} size={18} />
                      <span className="rail-label">{labelOf(n)}</span>
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="rail-foot">
          {loaded && user && (
            <div className="rail-user">
              <div className="rail-user-profile" onClick={logout} role="button" tabIndex={0} aria-label="Keluar">
                <span className="rail-user-avatar">{initials(user.nama)}</span>
                <div className="rail-user-meta">
                  <span className="rail-user-name">{user.nama || user.email}</span>
                  <span className="rail-user-role">{roleLabel(user.role)}</span>
                </div>
                <button className="rail-user-logout" onClick={(e) => { e.stopPropagation(); logout(); }} aria-label="Keluar">
                  <Icon name="logout" size={15} />
                </button>
              </div>
            </div>
          )}
          <div className="rail-divider" aria-hidden="true" />
          <button
            className="rail-close"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Tutup navigasi"
            title="Tutup navigasi"
          >
            <Icon name="close" size={16} />
            <span>Tutup</span>
          </button>
          <button
            className="rail-toggle"
            onClick={toggleRail}
            aria-label={open ? "Sempitkan navigasi" : "Lebarkan navigasi"}
            aria-expanded={open}
            title={open ? "Sempitkan navigasi" : "Lebarkan navigasi"}
          >
            <Icon name="chevron" size={16} />
            {open && <span>Sempitkan</span>}
          </button>
        </div>
      </aside>

      {mobileNavOpen && (
        <div
          className="rail-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="main">
        <header className="topbar">
          <div className="topbar-context">
            <button
              className="rail-menu-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi"
              aria-expanded={mobileNavOpen}
              aria-controls="rail-navigasi"
            >
              <Icon name="menu" size={20} />
            </button>
            <span className="topbar-title">{pageTitle}</span>
            {today && <span className="topbar-date">{today}</span>}
          </div>

          <div className="topbar-actions">
            {user && (
              <div className="popover-wrap" ref={popRef}>
                <button
                  className="icon-btn"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    if (!notifOpen) loadNotifications();
                  }}
                  aria-label={`Notifikasi${unread ? `, ${unread} belum dibaca` : ""}`}
                  aria-expanded={notifOpen}
                >
                  <Icon name="bell" size={19} />
                  {unread > 0 && <span className="dot" />}
                </button>
                {notifOpen && (
                  <div className="popover" role="dialog" aria-label="Notifikasi">
                    <div className="popover-head">
                      <span className="popover-title">Notifikasi</span>
                      {unread > 0 && (
                        <button className="btn btn-ghost btn-sm" onClick={markAll}>
                          Tandai dibaca
                        </button>
                      )}
                    </div>
                    <div className="popover-list">
                      {notifications.length === 0 ? (
                        <div className="empty" style={{ padding: 24 }}>
                          <Icon name="bell" size={20} />
                          <p className="empty-title">Belum ada notifikasi</p>
                          <p className="empty-text">Kabar terbaru akan muncul di sini.</p>
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            className={`notif ${n.isRead ? "" : "is-unread"}`}
                            onClick={() => markRead(n.id)}
                          >
                            {n.isi}
                            <span className="notif-meta">
                              <span>{n.jenis?.replaceAll("_", " ").toLowerCase()}</span>
                              <span>{new Date(n.createdAt).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="popover-foot">
                      <span>{unread > 0 ? `${unread} belum dibaca` : "Semua sudah dibaca"}</span>
                      <Link href="/notifications" onClick={() => setNotifOpen(false)}>
                        Lihat semua
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {loaded && user ? (
              <Link href="/profile" className="topbar-profile" aria-label="Profil saya" title="Profil saya">
                <div className="topbar-user">
                  <div className="user-meta">
                    <span className="user-name">{user.nama || user.email}</span>
                    <span className="user-role">{roleLabel(user.role)}</span>
                  </div>
                  <span className="avatar" aria-hidden="true">
                    {initials(user.nama)}
                  </span>
                </div>
              </Link>
            ) : loaded ? (
              <Link href="/login" className="btn btn-sm">
                Masuk
              </Link>
            ) : null}
          </div>
        </header>

        <main id="konten" className="content">
          {children}
        </main>
        {confirmDialog}
      </div>
    </div>
  );
}
