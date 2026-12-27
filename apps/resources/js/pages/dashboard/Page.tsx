"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import { Icon } from "@/components/Icon";

const ADMIN_MENU: {
  href: string;
  label: string;
  icon: string;
  note: string;
}[] = [
  {
    href: "/users",
    label: "Pengguna",
    icon: "users",
    note: "Kelola akun, peran, dan sub-peran.",
  },
  {
    href: "/periode",
    label: "Periode",
    icon: "calendar",
    note: "Atur periode akademik yang aktif.",
  },
  {
    href: "/attendance/admin",
    label: "Absensi",
    icon: "attendance",
    note: "Koreksi dan validasi cadangan kehadiran.",
  },
  {
    href: "/konten",
    label: "Konten",
    icon: "content",
    note: "Kelola teks, gambar, prestasi mahasiswa, dan menu publik.",
  },
  {
    href: "/program",
    label: "Program",
    icon: "program",
    note: "Kelola kegiatan fakultas dan pendaftaran.",
  },
  {
    href: "/pengaturan",
    label: "Pengaturan",
    icon: "settings",
    note: "Identitas dan kontak laboratorium.",
  },
];

type RoleCount = Record<string, number>;

/** Dasbor umum: statistik pengguna, periode, laporan harian, dan booking. */
export default function DashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [attStats, setAttStats] = useState<any>(null);
  const [content, setContent] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [mine, setMine] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    let alive = true;
    setError("");
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      if (!alive) return;
      setMe(meRes.user);
      const manager = ["ADMIN_SYSTEM", "COORDINATOR"].includes(meRes.user.role);
      const per = withPeriode({});
      const perQuery = Object.keys(per).length
        ? "?" + new URLSearchParams(per as Record<string, string>).toString()
        : "";

      // Admin-only data
      const [uRes, pRes, attRes, cRes, sRes] = manager
        ? await Promise.all([
            api<any[]>(`/users?${new URLSearchParams(withPeriode({ pageSize: "100" }) as Record<string, string>).toString()}`).catch(() => []),
            api<any[]>("/periode").catch(() => []),
            api<any>("/attendance/admin/stats" + perQuery).catch(() => null),
            api<any>("/content").catch(() => null),
            api<any>("/content/settings").catch(() => null),
          ])
        : await Promise.resolve([[], [], null, null, null]);

      // Operational data for all non-public users
      const [lRes, mySch, myBookings] = await Promise.all([
        api<any[]>("/labs").catch(() => []),
        api<any[]>("/schedules/mine" + perQuery).catch(() => []),
        api<any[]>(`/bookings?limit=50&${new URLSearchParams(per).toString()}`).catch(() => []),
      ]);
      if (!alive) return;
      setUsers(uRes);
      setPeriods(pRes);
      setAttStats(attRes);
      setContent(cRes);
      setSettings(sRes);
      setLabs(lRes);
      setMine(mySch);
      setBookings(myBookings);
    } catch {
      if (alive) setError("Gagal memuat data dasbor. Periksa koneksi lalu coba lagi.");
    } finally {
      if (alive) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const roleCounts = useMemo<RoleCount>(() => {
    const map: RoleCount = {};
    for (const u of users) map[u.role] = (map[u.role] || 0) + 1;
    return map;
  }, [users]);

  const activePeriod = periods.find((p) => p.berjalan) || periods[0];
  const isAdmin = me?.role === "ADMIN_SYSTEM";
  const greeting = me?.nama ? me.nama.split(" ")[0] : "Administrator";

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{isAdmin ? "Dashboard Admin" : `Selamat datang, ${greeting}`}</h1>
          <p className="page-subtitle">
            {isAdmin
              ? "Ringkasan administrasi sistem: pengguna, periode, absensi, konten, dan pengaturan lab."
              : `Dasbor awal untuk peran ${roleLabel(me?.role)}. Gunakan navigasi samping untuk membuka fitur terkait.`}
          </p>
        </div>
        {!isAdmin && (
          <div className="page-actions">
            <Link href="/pengaturan" className="btn btn-secondary">
              <Icon name="settings" size={16} /> Pengaturan
            </Link>
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-danger alert-retry" role="alert" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
            <Icon name="refresh" size={14} /> Coba lagi
          </button>
        </div>
      )}

      {loading ? (
        <div className="ops-strip">
          {[0, 1, 2, 3].map((i) => (
            <div className="ops-stat" key={i}>
              <div className="skeleton" style={{ width: "55%" }} />
              <div className="skeleton" style={{ width: "35%", height: 26, marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : isAdmin ? (
        <>
          <div className="ops-strip reveal">
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="users" size={14} /></span> Total akun
              </span>
              <span className="ops-stat-value">{users.length}</span>
              <span className="ops-stat-note">{roleCounts.ADMIN_SYSTEM || 0} admin sistem</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="calendar" size={14} /></span> Periode berjalan
              </span>
              <span className="ops-stat-value">
                {activePeriod?.nama ?? "-"}
              </span>
              <span className="ops-stat-note">
                {periods.length} periode terdaftar
              </span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="attendance" size={14} /></span> Total sesi
              </span>
              <span className="ops-stat-value">{attStats?.totalSessions ?? 0}</span>
              <span className="ops-stat-note">Sesi praktikum dengan absensi</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="check" size={14} /></span> Tingkat kehadiran
              </span>
              <span className="ops-stat-value">{attStats?.hadirRate ?? 0}%</span>
              <span className="ops-stat-note">
                {attStats?.hadirCount ?? 0} dari {attStats?.totalAttendance ?? 0} hadir
              </span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="content" size={14} /></span> Item konten
              </span>
              <span className="ops-stat-value">
                {content?.menu?.items?.length ?? 0}
              </span>
              <span className="ops-stat-note">Menu halaman informasi publik</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="settings" size={14} /></span> Pengaturan
              </span>
              <span className="ops-stat-value">
                {settings?.institusi ? "Terkonfigurasi" : "Belum"}
              </span>
              <span className="ops-stat-note">
                {settings?.institusi ? "Identitas lab diisi" : "Isi identitas laboratorium"}
              </span>
            </div>
          </div>

          <div className="card reveal reveal-2" style={{ marginBottom: 20 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Manajemen cepat</h2>
                <p className="card-note">Buka halaman administrasi sesuai tugas Anda.</p>
              </div>
            </div>
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
              {ADMIN_MENU.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="chip quick-action"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    textDecoration: "none",
                    border: "1px solid var(--line)",
                    borderRadius: "10px",
                    background: "var(--surface)",
                    transition: "border-color 140ms ease, box-shadow 140ms ease",
                  }}
                >
                  <Icon name={item.icon as any} size={14} />
                  <span style={{ flex: 1, fontWeight: 600, fontSize: 14, color: "var(--ink)" }}>
                    {item.label}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>{item.note}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", color: "var(--ink-soft)" }}>
                    <Icon name="chevron" size={12} />
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {attStats?.courses && attStats.courses.length > 0 && (
            <div className="card reveal reveal-3">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Ringkasan kehadiran per mata kuliah</h2>
                  <p className="card-note">Data absensi instruktur dan asisten dosen per mata kuliah.</p>
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mata Kuliah</th>
                      <th>Pertemuan</th>
                      <th>Total Absensi</th>
                      <th>Hadir</th>
                      <th>Tidak Hadir</th>
                      <th>Tingkat Kehadiran</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attStats.courses.map((c: any) => {
                      const tone = c.hadirRate >= 80 ? "badge-success" : c.hadirRate >= 50 ? "badge-warning" : "badge-danger";
                      return (
                        <tr key={c.kode}>
                          <td>{c.nama}</td>
                          <td className="num">{c.pertemuanCount}</td>
                          <td className="num">{c.total}</td>
                          <td className="num">{c.hadir}</td>
                          <td className="num">{c.notHadir}</td>
                          <td className="num">
                            <span className={`badge ${tone}`}>{c.hadirRate}%</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="card reveal reveal-2">
          <div className="card-head">
            <div>
              <h2 className="card-title">Selamat datang, {greeting}</h2>
              <p className="card-note">
                Dasbor awal untuk peran {roleLabel(me?.role)}. Gunakan navigasi samping untuk membuka fitur terkait.
              </p>
            </div>
          </div>
          <div className="ops-strip reveal">
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="calendar" size={14} /></span> Jadwal hari ini
              </span>
              <span className="ops-stat-value">{mine?.length ?? 0}</span>
              <span className="ops-stat-note">sesimu pada periode berjalan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="booking" size={14} /></span> Peminjaman
              </span>
              <span className="ops-stat-value">{bookings?.length ?? 0}</span>
              <span className="ops-stat-note">pengajuan pada periode berjalan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon"><Icon name="lab" size={14} /></span> Laboratorium
              </span>
              <span className="ops-stat-value">{labs?.length ?? 0}</span>
              <span className="ops-stat-note">lab terdaftar</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
