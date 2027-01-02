"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import { Icon, type IconName } from "@/components/Icon";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import { StackedBar } from "@/components/charts/StackedBar";
import { bookingSegments, issueStatusBars, monthlyActivity } from "@/lib/dekan-dashboard";
import {
  courseAttendanceBars,
  courseAttendanceRows,
  courseSessionBars,
  userRoleSegments,
} from "@/lib/admin-dashboard";

const ADMIN_MENU: {
  href: string;
  label: string;
  icon: IconName;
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

/** Dasbor umum: statistik pengguna, periode, absensi, peminjaman, dan kendala. */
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
  const [issues, setIssues] = useState<any[]>([]);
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
      const perSearch = new URLSearchParams(per as Record<string, string>).toString();
      const perQuery = perSearch ? "?" + perSearch : "";
      const listSuffix = perSearch ? "&" + perSearch : "";

      // Admin-only data
      const [uRes, pRes, attRes, cRes, sRes, iRes] = manager
        ? await Promise.all([
            api<any[]>(`/users?${new URLSearchParams(withPeriode({ pageSize: "100" }) as Record<string, string>).toString()}`).catch(() => []),
            api<any[]>("/periode").catch(() => []),
            api<any>("/attendance/admin/stats" + perQuery).catch(() => null),
            api<any>("/content").catch(() => null),
            api<any>("/content/settings").catch(() => null),
            api<any[]>(`/issues?limit=500${listSuffix}`).catch(() => []),
          ])
        : await Promise.resolve([[], [], null, null, null, []]);

      // Operational data for all non-public users
      const [lRes, mySch, myBookings] = await Promise.all([
        api<any[]>("/labs").catch(() => []),
        api<any[]>("/schedules/mine" + perQuery).catch(() => []),
        api<any[]>(`/bookings?limit=500${listSuffix}`).catch(() => []),
      ]);
      if (!alive) return;
      setUsers(Array.isArray(uRes) ? uRes : []);
      setPeriods(Array.isArray(pRes) ? pRes : []);
      setAttStats(attRes);
      setContent(cRes);
      setSettings(sRes);
      setIssues(Array.isArray(iRes) ? iRes : []);
      setLabs(Array.isArray(lRes) ? lRes : []);
      setMine(Array.isArray(mySch) ? mySch : []);
      setBookings(Array.isArray(myBookings) ? myBookings : []);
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

  const courses = Array.isArray(attStats?.courses) ? attStats.courses : [];
  const roleSegs = userRoleSegments(users);
  const bookingSegs = bookingSegments(bookings);
  const issueBars = issueStatusBars(issues);
  const attendanceBars = courseAttendanceBars(courses);
  const sessionBars = courseSessionBars(courses);
  const attendanceRows = courseAttendanceRows(courses);
  const activity = monthlyActivity(bookings, issues);

  const roleLegend = roleSegs.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));
  const bookingLegend = bookingSegs.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));

  return (
    <>
      <header className="page-header">
        <div>
          <p className="hero-eyebrow">
            {isAdmin ? "Administrasi sistem" : me ? `Dasbor ${roleLabel(me?.role)}` : "Dasbor"}
          </p>
          <h1 className="page-title">
            {isAdmin
              ? "Dashboard Admin"
              : me
                ? `Selamat datang, ${greeting}`
                : "Dashboard"}
          </h1>
          <p className="page-subtitle">
            {isAdmin
              ? "Ringkasan administrasi sistem: pengguna, periode, absensi, konten, dan pengaturan lab."
              : `Dasbor awal untuk peran ${roleLabel(me?.role)}. Gunakan navigasi samping untuk membuka fitur terkait.`}
          </p>
          {isAdmin && !loading && (
            <ul className="page-header-meta">
              <li>
                <Icon name="users" size={14} /> {users.length} akun terdaftar
              </li>
              <li>
                <Icon name="calendar" size={14} /> {periods.length} periode akademik
              </li>
              <li>
                <Icon name="attendance" size={14} /> {attStats?.totalSessions ?? 0} sesi absensi
              </li>
            </ul>
          )}
        </div>
        {isAdmin && !loading && (
          <div className="page-actions">
            <Link href="/users" className="btn">
              <Icon name="users" size={16} /> Pengguna
            </Link>
            <Link href="/reports" className="btn">
              <Icon name="network" size={16} /> Laporan
            </Link>
            <Link href="/pengaturan" className="btn">
              <Icon name="settings" size={16} /> Pengaturan
            </Link>
          </div>
        )}
        {!isAdmin && me && (
          <div className="page-actions">
            <Link href="/pengaturan" className="btn btn-secondary">
              <Icon name="settings" size={16} /> Pengaturan
            </Link>
          </div>
        )}
      </header>

      {error && (
        <div className="alert alert-danger alert-retry" role="alert" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
            <Icon name="refresh" size={14} /> Coba lagi
          </button>
        </div>
      )}

      {loading ? (
        <>
          <div className="ops-strip" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div className="ops-stat" key={i}>
                <div className="skeleton" style={{ width: "55%", height: 14 }} />
                <div className="skeleton" style={{ width: "40%", height: 28, marginTop: 16 }} />
                <div className="skeleton" style={{ width: "70%", height: 12, marginTop: 12 }} />
              </div>
            ))}
          </div>
          <div className="dekan-chart-grid" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <section className="chart-card" key={i}>
                <div className="skeleton" style={{ width: "45%", height: 18 }} />
                <div className="skeleton" style={{ width: "75%", height: 130, margin: "18px 0" }} />
                <div className="skeleton" style={{ width: "60%", height: 12 }} />
              </section>
            ))}
          </div>
        </>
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
              <span className="ops-stat-value ops-stat-value-text">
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
              <span className="ops-stat-value ops-stat-value-text">
                {settings?.institusi ? "Terkonfigurasi" : "Belum"}
              </span>
              <span className="ops-stat-note">
                {settings?.institusi ? "Identitas lab diisi" : "Isi identitas laboratorium"}
              </span>
            </div>
          </div>

          <section className="dekan-section" aria-labelledby="admin-chart-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Visualisasi Data</p>
                <h2 id="admin-chart-title" className="dekan-section-title">
                  Peta Administrasi Sistem
                </h2>
              </div>
              <span className="dekan-section-note">
                Komposisi pengguna, peminjaman, kendala, dan kehadiran praktikum.
              </span>
            </div>

            <div className="dekan-chart-grid">
              <ChartCard
                title="Komposisi Pengguna"
                note="Sebaran akun berdasarkan peran pengguna."
                legend={roleLegend}
              >
                <DonutGauge
                  segments={roleSegs}
                  label="Komposisi pengguna"
                  centerValue={String(users.length)}
                  centerLabel="akun"
                />
              </ChartCard>

              <ChartCard
                title="Status Peminjaman"
                note="Status pengajuan peminjaman laboratorium."
                legend={bookingLegend}
              >
                <DonutGauge
                  segments={bookingSegs}
                  label="Status peminjaman"
                  centerValue={String(bookings.length)}
                  centerLabel="total"
                />
              </ChartCard>

              <ChartCard
                title="Kendala per Status"
                note="Distribusi tiket kendala laboratorium."
              >
                <BarChart items={issueBars} label="Kendala per status" />
              </ChartCard>

              <ChartCard
                title="Kehadiran per Mata Kuliah"
                note="Persentase kehadiran mata kuliah dengan absensi terbanyak."
              >
                <BarChart
                  items={attendanceBars}
                  label="Tingkat kehadiran per mata kuliah"
                  max={100}
                />
              </ChartCard>
            </div>

            <div className="dekan-chart-split">
              <ChartCard
                title="Komposisi Kehadiran per Mata Kuliah"
                note="Perbandingan kehadiran dan ketidakhadiran pengajar."
                legend={[
                  { label: "Hadir", color: "var(--ok)" },
                  { label: "Tidak hadir", color: "var(--danger)" },
                ]}
              >
                <StackedBar
                  rows={attendanceRows}
                  label="Komposisi kehadiran per mata kuliah"
                />
              </ChartCard>

              <ChartCard
                title="Pertemuan per Mata Kuliah"
                note="Jumlah pertemuan yang sudah memiliki catatan absensi."
              >
                <BarChart items={sessionBars} label="Pertemuan per mata kuliah" />
              </ChartCard>
            </div>

            <div className="dekan-chart-wide">
              <ChartCard
                title="Tren Aktivitas 6 Bulan Terakhir"
                note="Jumlah pengajuan peminjaman dan tiket kendala per bulan."
              >
                <MultiLineChart
                  series={activity.series}
                  label="Tren aktivitas peminjaman dan kendala"
                  max={activity.max}
                  unit=""
                />
              </ChartCard>
            </div>
          </section>

          <section className="dekan-section" aria-labelledby="admin-quick-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Navigasi Cepat</p>
                <h2 id="admin-quick-title" className="dekan-section-title">
                  Manajemen Cepat
                </h2>
              </div>
              <span className="dekan-section-note">
                Buka halaman administrasi sesuai tugas Anda.
              </span>
            </div>
            <div className="quick-grid">
              {ADMIN_MENU.map((item) => (
                <Link key={item.href} href={item.href} className="quick-card">
                  <span className="quick-card-icon" aria-hidden="true">
                    <Icon name={item.icon} size={17} />
                  </span>
                  <span className="quick-card-copy">
                    <strong>{item.label}</strong>
                    <span>{item.note}</span>
                  </span>
                  <span className="quick-card-arrow" aria-hidden="true">
                    <Icon name="chevron" size={13} />
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section className="dekan-section" aria-labelledby="admin-attendance-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Data Kehadiran</p>
                <h2 id="admin-attendance-title" className="dekan-section-title">
                  Ringkasan Kehadiran per Mata Kuliah
                </h2>
              </div>
              <span className="dekan-section-note">
                Data absensi instruktur dan asisten dosen per mata kuliah.
              </span>
            </div>
            <div className="dekan-table-card">
              <div className="table-wrap">
                {courses.length === 0 ? (
                  <div className="empty" style={{ padding: 28 }}>
                    <Icon name="attendance" size={24} />
                    <p className="empty-title">Belum ada data kehadiran</p>
                    <p className="empty-text">
                      Catatan absensi akan muncul setelah sesi praktikum dibuat.
                    </p>
                  </div>
                ) : (
                  <table className="data-table" role="grid">
                    <thead>
                      <tr>
                        <th scope="col">Mata Kuliah</th>
                        <th scope="col" className="num">Pertemuan</th>
                        <th scope="col" className="num">Total Absensi</th>
                        <th scope="col" className="num">Hadir</th>
                        <th scope="col" className="num">Tidak Hadir</th>
                        <th scope="col" className="num">Tingkat Kehadiran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.map((c: any) => {
                        const tone =
                          c.hadirRate >= 80
                            ? "badge-success"
                            : c.hadirRate >= 50
                              ? "badge-warning"
                              : "badge-danger";
                        return (
                          <tr key={c.kode}>
                            <td className="cell-primary">{c.nama}</td>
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
                )}
              </div>
            </div>
          </section>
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
