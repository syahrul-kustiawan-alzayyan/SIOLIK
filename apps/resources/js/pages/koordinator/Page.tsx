"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon, IconName } from "@/components/Icon";
import { StaffRoleTables, type CourseStaffItem } from "@/components/StaffRoleTables";
import { labDisplayName, labRoom } from "@/lib/lab-label";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import { StackedBar } from "@/components/charts/StackedBar";
import { fmtDate } from "@/lib/format";
import {
  monthlyActivity,
  scheduleByDayBars,
  scheduleByLabBars,
} from "@/lib/dekan-dashboard";
import {
  applicationStatusSegments,
  assetConditionSegments,
  bookingStatusSegments,
} from "@/lib/dashboard-charts";

const STATUS_ISSUE: Record<string, string> = {
  BARU: "Baru",
  DIVERIFIKASI: "Diverifikasi",
  DALAM_PENANGANAN: "Ditangani",
  SELESAI: "Selesai",
  DITOLAK: "Ditolak",
};

const BADGE_ISSUE: Record<string, string> = {
  BARU: "badge-warning",
  DIVERIFIKASI: "badge-info",
  DALAM_PENANGANAN: "badge-info",
  SELESAI: "badge-success",
  DITOLAK: "badge-danger",
};

function fmtShort(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

export default function KoordinatorPage() {
  const [me, setMe] = useState<any>(null);
  const [today, setToday] = useState<any>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [labs, setLabs] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [assetSummary, setAssetSummary] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [bookingList, setBookingList] = useState<any[]>([]);
  const [issueList, setIssueList] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    let alive = true;
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      if (!alive) return;
      setMe(meRes.user);

      const per = withPeriode({});
      const params = new URLSearchParams(per as Record<string, string>);
      const perQuery = params.toString();
      const perSuffix = perQuery ? `&${perQuery}` : "";
      const todayUrl = "/reports/today?" + perQuery;
      const dashUrl = "/reports/dashboard?" + perQuery;
      const coursesUrl = "/courses?" + perQuery;
      const [t, d, l, c, inv, p, apps, bookingRows, issueRows, scheduleRows] = await Promise.all([
        api<any>(todayUrl),
        api<any>(dashUrl),
        api<any[]>("/labs?" + perQuery),
        api<any[]>(coursesUrl),
        api<any[]>("/inventory/summary?" + perQuery).catch(() => []),
        api<any[]>("/recruitment/periods?" + perQuery).catch(() => []),
        api<any[]>("/recruitment/applications?" + perQuery).catch(() => []),
        api<any[]>(`/bookings?limit=500${perSuffix}`).catch(() => []),
        api<any[]>(`/issues?limit=500${perSuffix}`).catch(() => []),
        api<any[]>(`/schedules?limit=500${perSuffix}`).catch(() => []),
      ]);
      if (!alive) return;

      setToday(t);
      setDashboard(d);
      setLabs(l);
      setCourses(c);
      setAssetSummary(inv);
      setPeriods(p);
      setApplications(apps);
      setBookingList(Array.isArray(bookingRows) ? bookingRows : []);
      setIssueList(Array.isArray(issueRows) ? issueRows : []);
      setSchedules(Array.isArray(scheduleRows) ? scheduleRows : []);
    } catch (e: any) {
      if (alive) setError(e?.message || "Tidak dapat memuat dasbor koordinator.");
    } finally {
      if (alive) setLoading(false);
    }
  }, [getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

  // Muat ulang data saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const activeCourses = useMemo(
    () => courses.filter((c) => c.status === "AKTIF"),
    [courses],
  );

  const openPeriods = useMemo(() => {
    const now = new Date(new Date().toDateString());
    return periods
      .filter((p) => p.status === "DIBUKA" && new Date(p.tenggat) >= now)
      .sort((a, b) => new Date(a.tenggat).getTime() - new Date(b.tenggat).getTime());
  }, [periods]);

  const pendingApplications = useMemo(
    () => applications.filter((a) => a.status === "PROSES"),
    [applications],
  );

  const rooms = useMemo(() => {
    const map = new Map<string, any>();
    for (const lab of labs) {
      map.set(lab.id, { total: 0, BAIK: 0, PERLU_PERAWATAN: 0, RUSAK: 0, DIHAPUSKAN: 0 });
    }
    for (const row of assetSummary) {
      const entry = map.get(row.labId);
      if (!entry) continue;
      const count = row._count?._all || 0;
      entry.total += count;
      if (row.kondisi in entry) (entry as any)[row.kondisi] += count;
    }
    return labs
      .map((lab) => ({ lab, ...(map.get(lab.id) || { total: 0, BAIK: 0, PERLU_PERAWATAN: 0, RUSAK: 0, DIHAPUSKAN: 0 }) }))
      .sort((a, b) => (a.lab.kode || "").localeCompare(b.lab.kode || ""));
  }, [labs, assetSummary]);

  const totalAssets = useMemo(() => rooms.reduce((sum, r) => sum + r.total, 0), [rooms]);
  const needAttention = useMemo(
    () => rooms.reduce((sum, r) => sum + r.PERLU_PERAWATAN + r.RUSAK, 0),
    [rooms],
  );

  const bookingSegments = useMemo(() => bookingStatusSegments(dashboard?.bookings || {}), [dashboard]);
  const applicationSegments = useMemo(() => applicationStatusSegments(applications), [applications]);
  const assetRows = useMemo(
    () =>
      rooms.slice(0, 8).map((room) => ({
        key: room.lab.id,
        label: room.lab.kode || "Lab",
        segments: assetConditionSegments(room),
      })),
    [rooms],
  );
  const assetSegments = useMemo(() => {
    const totals = rooms.reduce(
      (acc, room) => ({
        BAIK: acc.BAIK + room.BAIK,
        PERLU_PERAWATAN: acc.PERLU_PERAWATAN + room.PERLU_PERAWATAN,
        RUSAK: acc.RUSAK + room.RUSAK,
        DIHAPUSKAN: acc.DIHAPUSKAN + room.DIHAPUSKAN,
      }),
      { BAIK: 0, PERLU_PERAWATAN: 0, RUSAK: 0, DIHAPUSKAN: 0 },
    );
    return assetConditionSegments(totals);
  }, [rooms]);
  const scheduleDayBars = useMemo(() => scheduleByDayBars(schedules), [schedules]);
  const scheduleLabBars = useMemo(() => scheduleByLabBars(schedules), [schedules]);
  const activity = useMemo(() => monthlyActivity(bookingList, issueList), [bookingList, issueList]);
  const pending = useMemo(
    () => bookingList.filter((booking) => booking.status === "DIAJUKAN").slice(0, 5),
    [bookingList],
  );
  const openIssues = useMemo(
    () => issueList.filter((issue) => !["SELESAI", "DITOLAK"].includes(issue.status)).slice(0, 5),
    [issueList],
  );

  const assetLegend = assetSegments.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));
  const applicationLegend = applicationSegments.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));

  /** Satu kartu per mata kuliah agar tim pengajar tidak berulang per orang. */
  const courseStaffItems = useMemo<CourseStaffItem[]>(
    () =>
      courses.map((course) => ({
        id: course.id,
        kode: course.kode,
        nama: course.nama,
        status: course.status,
        instruktur: course.instruktur
          ? { id: course.instruktur.id, nama: course.instruktur.nama, nim: course.instruktur.nim ?? null }
          : null,
        dosen: course.dosenNama ? { nama: course.dosenNama } : null,
        kelas: (course.kelas || []).map((kelas: any) => ({
          id: kelas.id,
          nama: kelas.kelas || kelas.nama || "-",
          hari: kelas.hari ?? null,
          jamMulai: kelas.jamMulai ?? null,
          jamSelesai: kelas.jamSelesai ?? null,
          lab: kelas.lab?.kode || "",
        })),
        asisten: (course.asisten || []).map((asisten: any) => ({
          id: asisten.id ?? asisten.nama,
          nama: asisten.nama,
          nim: asisten.nim ?? null,
        })),
      })),
    [courses],
  );
  const instructorCount = useMemo(
    () => new Set(courses.filter((course) => course.instruktur?.id).map((course) => course.instruktur.id)).size,
    [courses],
  );
  const asistenCount = useMemo(
    () => new Set(courses.flatMap((course) => (course.asisten || []).map((asisten: any) => asisten.id ?? asisten.nama))).size,
    [courses],
  );
  const totalCourseSessions = useMemo(
    () => courses.reduce((total, course) => total + (course.kelas?.length || 0), 0),
    [courses],
  );

  const greeting = me?.nama ? me.nama.split(" ")[0] : "Rekan";
  const sessionsToday = today?.sessions || [];

  const MENU: {
    href: string;
    label: string;
    desc: string;
    icon: IconName;
    meta: string;
    accent?: boolean;
  }[] = [
    {
      href: "/courses",
      label: "Mata kuliah",
      desc: "Kelola mata kuliah praktikum, tim pengajar, dan kelas yang terdaftar.",
      icon: "book",
      meta: `${activeCourses.length} aktif · ${courses.length} terdaftar`,
    },
    {
      href: "/schedules",
      label: "Jadwal",
      desc: "Atur jadwal praktikum, ruangan, dan bentrok antar sesi.",
      icon: "calendar",
      meta: `${dashboard?.schedules ?? 0} jadwal aktif · ${sessionsToday.length} sesi hari ini`,
    },
    {
      href: "/bookings",
      label: "Peminjaman lab",
      desc: "Tinjau pengajuan pemakaian lab di luar jadwal praktikum.",
      icon: "booking",
      meta: `${today?.pendingBookings ?? 0} menunggu · ${today?.approvedToday ?? 0} disetujui hari ini`,
      accent: (today?.pendingBookings ?? 0) > 0,
    },
    {
      href: "/issues",
      label: "Kendala",
      desc: "Verifikasi laporan kerusakan dan tetapkan penanggung jawab.",
      icon: "issue",
      meta: `${today?.openIssues ?? 0} terbuka · ${today?.overdueIssues ?? 0} lewat tenggat`,
      accent: (today?.overdueIssues ?? 0) > 0,
    },
    {
      href: "/inventory",
      label: "Inventaris aset per ruangan",
      desc: "Pantau kondisi aset tiap laboratorium dan mutasi antar-ruang.",
      icon: "inventory",
      meta: `${totalAssets} aset · ${needAttention} perlu perhatian`,
      accent: needAttention > 0,
    },
    {
      href: "/program",
      label: "Program & pendaftaran",
      desc: "Kelola program/kegiatan fakultas, field pendaftaran, dan daftar pendaftar.",
      icon: "program",
      meta: "Kegiatan fakultas dan formulir pendaftaran",
    },
    {
      href: "/recruitment?tab=kelola",
      label: "Buat lowongan instruktur/asdos",
      desc: "Buka periode rekrutmen dan kelola lamaran instruktur maupun asisten dosen.",
      icon: "recruitment",
      meta: `${openPeriods.length} lowongan dibuka · ${pendingApplications.length} lamaran diproses`,
    },
    {
      href: "/labs",
      label: "Lab",
      desc: "Kelola data laboratorium, kapasitas, lokasi, status, dan fasilitas di dalamnya.",
      icon: "lab",
      meta: `${labs.length} ruangan · ${totalAssets} aset tercatat`,
    },
    {
      href: "/jadwal-tambahan",
      label: "Jadwal Tambahan",
      desc: "Tinjau ajukan jadwal praktikum tambahan dari instruktur dan berikan keputusan.",
      icon: "calendar",
      meta: "Ajukan jadwal praktikum tambahan",
    },
    {
      href: "/konten",
      label: "Prestasi mahasiswa",
      desc: "Tambahkan prestasi mahasiswa yang akan tampil di halaman informasi publik.",
      icon: "award",
      meta: "Kelola konten prestasi publik",
    },
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Dasbor koordinator laboratorium
          </p>
          <h1 className="page-title">Selamat datang, {greeting}</h1>
          <p className="page-subtitle">
            Kendali operasional laboratorium: mata kuliah, jadwal, peminjaman, kendala, aset ruangan,
            dan rekrutmen instruktur/asisten dosen.
          </p>
          {!loading && (
            <ul className="page-header-meta">
              <li>
                <Icon name="book" size={14} /> {courses.length} mata kuliah
              </li>
              <li>
                <Icon name="calendar" size={14} /> {schedules.length} jadwal aktif
              </li>
              <li>
                <Icon name="users" size={14} /> {instructorCount + asistenCount} pengajar
              </li>
            </ul>
          )}
        </div>
        <div className="page-actions">
          <Link href="/recruitment?tab=kelola" className="btn btn-secondary">
            <Icon name="plus" size={16} /> Buat lowongan
          </Link>
          <Link href="/schedules" className="btn">
            <Icon name="calendar" size={16} /> Kelola jadwal
          </Link>
        </div>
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
      ) : (
        <div className="ops-strip reveal">
          <Link href="/bookings?status=DIAJUKAN" className={`ops-stat ${today?.pendingBookings ? "is-alert" : ""}`}>
            <span className="ops-stat-label">
              <span className="ops-stat-icon" aria-hidden="true">
                <Icon name="clock" size={14} />
              </span>{" "}
              Menunggu persetujuan
            </span>
            <span className="ops-stat-value">{today?.pendingBookings ?? 0}</span>
            <span className="ops-stat-note">pengajuan peminjaman lab</span>
          </Link>
          <Link href="/issues" className={`ops-stat ${today?.overdueIssues ? "is-danger" : ""}`}>
            <span className="ops-stat-label">
              <span className="ops-stat-icon" aria-hidden="true">
                <Icon name="issue" size={14} />
              </span>{" "}
              Kendala terbuka
            </span>
            <span className="ops-stat-value">{today?.openIssues ?? 0}</span>
            <span className="ops-stat-note">
              {today?.overdueIssues ? `${today.overdueIssues} melewati tenggat` : "semua dalam tenggat"}
            </span>
          </Link>
          <Link href="/inventory" className={`ops-stat ${needAttention ? "is-alert" : ""}`}>
            <span className="ops-stat-label">
              <span className="ops-stat-icon" aria-hidden="true">
                <Icon name="inventory" size={14} />
              </span>{" "}
              Aset perlu perhatian
            </span>
            <span className="ops-stat-value">{needAttention}</span>
            <span className="ops-stat-note">dari {totalAssets} aset di {rooms.length} ruangan</span>
          </Link>
          <Link href="/recruitment?tab=kelola" className="ops-stat">
            <span className="ops-stat-label">
              <span className="ops-stat-icon" aria-hidden="true">
                <Icon name="recruitment" size={14} />
              </span>{" "}
              Lowongan dibuka
            </span>
            <span className="ops-stat-value">{openPeriods.length}</span>
            <span className="ops-stat-note">{pendingApplications.length} lamaran belum final</span>
          </Link>
        </div>
      )}

      <section className="dekan-section" aria-labelledby="koor-chart-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Visualisasi Data</p>
            <h2 id="koor-chart-title" className="dekan-section-title">
              Peta Operasional Laboratorium
            </h2>
          </div>
          <span className="dekan-section-note">
            Komposisi aset, peminjaman, rekrutmen, dan sebaran jadwal praktikum.
          </span>
        </div>

        {loading ? (
          <div className="dekan-chart-grid" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <section className="chart-card" key={i}>
                <div className="skeleton" style={{ width: "45%", height: 18 }} />
                <div className="skeleton" style={{ width: "75%", height: 130, margin: "18px 0" }} />
                <div className="skeleton" style={{ width: "60%", height: 12 }} />
              </section>
            ))}
          </div>
        ) : (
          <>
            <div className="dekan-chart-grid">
              <ChartCard
                title="Kondisi Aset Laboratorium"
                note="Komposisi kondisi seluruh aset laboratorium."
                legend={assetLegend}
              >
                <DonutGauge
                  segments={assetSegments}
                  label="Kondisi aset laboratorium"
                  centerValue={String(totalAssets)}
                  centerLabel="aset"
                />
              </ChartCard>
              <ChartCard
                title="Status Peminjaman"
                note="Seluruh peminjaman pada periode berjalan."
                legend={bookingSegments.map((s) => ({ label: s.label, value: s.value, color: s.color }))}
              >
                <DonutGauge
                  segments={bookingSegments}
                  label="Status peminjaman"
                  centerValue={String(bookingSegments.reduce((sum, s) => sum + s.value, 0))}
                  centerLabel="total"
                />
              </ChartCard>
              <ChartCard
                title="Status Lamaran Rekrutmen"
                note="Lamaran pada periode rekrutmen yang dimuat."
                legend={applicationLegend}
              >
                <BarChart
                  items={applicationSegments.map((s) => ({
                    key: s.key,
                    label: s.label,
                    value: s.value,
                    color: s.color,
                  }))}
                  label="Status lamaran rekrutmen"
                />
              </ChartCard>
              <ChartCard title="Jadwal per Hari" note="Jumlah jadwal praktikum aktif setiap hari.">
                <BarChart items={scheduleDayBars} label="Jadwal praktikum per hari" />
              </ChartCard>
            </div>

            <div className="dekan-chart-split">
              <ChartCard
                title="Kondisi Aset per Lab"
                note="Komposisi aset inventaris pada tiap ruangan."
                legend={assetLegend}
              >
                <StackedBar rows={assetRows} label="Kondisi aset per lab" />
              </ChartCard>
              <ChartCard
                title="Jadwal per Laboratorium"
                note="Laboratorium dengan jadwal praktikum aktif terbanyak."
              >
                <BarChart items={scheduleLabBars} label="Jadwal per laboratorium" />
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
          </>
        )}
      </section>

      <section className="dekan-section" aria-labelledby="koor-menu-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Navigasi Cepat</p>
            <h2 id="koor-menu-title" className="dekan-section-title">
              Menu Utama Koordinator
            </h2>
          </div>
          <span className="dekan-section-note">{MENU.length} area kerja yang paling sering Anda tangani.</span>
        </div>

        <div className="coord-grid">
          {MENU.map((item) => (
            <Link key={item.href} href={item.href} className="coord-menu-card">
              <div className="coord-menu-top">
                <span className="coord-menu-icon">
                  <Icon name={item.icon} size={19} />
                </span>
                <span className={`coord-menu-count ${item.accent ? "is-alert" : ""}`}>{item.meta}</span>
              </div>
              <h3>{item.label}</h3>
              <p>{item.desc}</p>
              <span className="coord-menu-foot">
                Buka menu <Icon name="chevron" size={13} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="dekan-section" aria-labelledby="koor-followup-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Tindak Lanjut</p>
            <h2 id="koor-followup-title" className="dekan-section-title">
              Antrian Perlu Perhatian
            </h2>
          </div>
          <span className="dekan-section-note">
            Pengajuan peminjaman dan kendala yang menunggu tindakan.
          </span>
        </div>

        <div className="dekan-table-grid">
          <article className="dekan-table-card">
            <header className="card-head">
              <div>
                <h3 className="card-title">Antrean Persetujuan Peminjaman</h3>
                <p className="card-desc">Pengajuan terbaru yang menunggu keputusan.</p>
              </div>
              <Link href="/bookings?status=DIAJUKAN" className="btn btn-secondary btn-sm">
                Kelola <Icon name="chevron" size={13} />
              </Link>
            </header>
            <div className="table-wrap">
              <table className="data-table" role="grid">
                <thead>
                  <tr>
                    <th scope="col">Peminjam</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Jadwal</th>
                    <th scope="col">Keperluan</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <div className="empty" style={{ padding: 22 }}>
                          <Icon name="check" size={24} />
                          <p className="empty-title">Antrean bersih</p>
                          <p className="empty-text">Tidak ada pengajuan peminjaman yang menunggu.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    pending.map((b) => (
                      <tr key={b.id}>
                        <td className="cell-primary">{b.peminjam?.nama || b.namaPeminjam || "Publik"}</td>
                        <td>{b.lab?.kode || b.lab?.nama || "-"}</td>
                        <td className="num">
                          {fmtShort(b.tanggal)}
                          <br />
                          {b.jamMulai} - {b.jamSelesai}
                        </td>
                        <td className="dekan-col-clip" title={b.keperluan || ""}>
                          {b.keperluan || "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>

          <article className="dekan-table-card">
            <header className="card-head">
              <div>
                <h3 className="card-title">Kendala Perlu Ditangani</h3>
                <p className="card-desc">Laporan aktif beserta tenggat penanganannya.</p>
              </div>
              <Link href="/issues" className="btn btn-secondary btn-sm">
                Kelola <Icon name="chevron" size={13} />
              </Link>
            </header>
            <div className="table-wrap">
              <table className="data-table" role="grid">
                <thead>
                  <tr>
                    <th scope="col">Tiket</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Kategori</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {openIssues.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <div className="empty" style={{ padding: 22 }}>
                          <Icon name="check" size={24} />
                          <p className="empty-title">Tidak ada kendala terbuka</p>
                          <p className="empty-text">Semua laporan sudah selesai atau ditolak.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    openIssues.map((i) => (
                      <tr key={i.id}>
                        <td className="cell-primary">
                          {i.nomorTiket}
                          <br />
                          <span className="dekan-row-sub">
                            {i.deskripsi} · tenggat {fmtDate(i.dueAt)}
                          </span>
                        </td>
                        <td>{i.lab?.kode || i.lab?.nama || "-"}</td>
                        <td>{i.kategori || "-"}</td>
                        <td>
                          <span className={`badge ${BADGE_ISSUE[i.status] || "badge-muted"}`}>
                            {STATUS_ISSUE[i.status] || i.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </section>

      <section className="dekan-section" aria-labelledby="koor-support-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Aset &amp; Pengajar</p>
            <h2 id="koor-support-title" className="dekan-section-title">
              Ringkasan Ruangan dan Tim Pengajar
            </h2>
          </div>
          <span className="dekan-section-note">
            {labs.length} ruangan, {totalAssets} aset, {instructorCount} instruktur, dan {asistenCount} asisten dosen.
          </span>
        </div>

        <div className="dekan-table-card">
          <div className="card-head">
            <div>
              <h3 className="card-title">Aset per Ruangan</h3>
              <p className="card-desc">Ringkasan kondisi inventaris tiap laboratorium.</p>
            </div>
            <Link href="/inventory" className="btn btn-secondary btn-sm">
              Inventaris <Icon name="chevron" size={13} />
            </Link>
          </div>
          {rooms.length === 0 ? (
            <div className="empty" style={{ padding: 22 }}>
              <Icon name="lab" size={24} />
              <p className="empty-title">Belum ada ruangan</p>
              <p className="empty-text">Tambahkan lab untuk mulai mencatat aset.</p>
            </div>
          ) : (
            <div className="room-list">
              {rooms.slice(0, 5).map((r) => (
                <div className="room-row" key={r.lab.id}>
                  <div>
                    <Link href={`/inventory?labId=${r.lab.id}`} className="room-name room-link">
                      {labDisplayName(r.lab.nama, r.lab.kode)}
                    </Link>
                    <div className="room-sub">
                      {r.lab.kode} · {labRoom(r.lab.nama, r.lab.lokasi)} · {r.total} aset
                    </div>
                  </div>
                  <div className="room-cond">
                    <span className="badge badge-success">{r.BAIK} baik</span>
                    <span className={`badge ${r.PERLU_PERAWATAN ? "badge-warning" : "badge-muted"}`}>
                      {r.PERLU_PERAWATAN} perawatan
                    </span>
                    <span className={`badge ${r.RUSAK ? "badge-danger" : "badge-muted"}`}>
                      {r.RUSAK} rusak
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="dekan-table-card" style={{ marginTop: 16 }}>
          <div className="card-head">
            <div>
              <h3 className="card-title">Tenaga Pengajar &amp; Jadwal</h3>
              <p className="card-desc">
                Setiap mata kuliah tampil sekali dengan instruktur, kelas, jadwal, dan asisten dosennya.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link href="/staff" className="btn btn-secondary btn-sm">
                Lihat Semua <Icon name="chevron" size={13} />
              </Link>
              <Link href="/schedules" className="btn btn-secondary btn-sm">
                Kelola Jadwal <Icon name="chevron" size={13} />
              </Link>
            </div>
          </div>
          <div className="mini-stat-row">
            <div className="mini-stat">
              <span className="mini-stat-label">Instruktur</span>
              <span className="mini-stat-value">
                {instructorCount}
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Asisten Dosen</span>
              <span className="mini-stat-value">
                {asistenCount}
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Total Sesi</span>
              <span className="mini-stat-value">
                {totalCourseSessions}
              </span>
            </div>
          </div>
          {courseStaffItems.length === 0 ? (
            <div className="empty" style={{ padding: "24px 0" }}>
              <Icon name="users" size={20} />
              <p className="empty-title">Belum ada tenaga pengajar</p>
              <p className="empty-text">Tambahkan jadwal atau buka rekrutmen instruktur/asisten dosen.</p>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <Link href="/recruitment?tab=kelola" className="btn btn-sm">
                  <Icon name="plus" size={14} /> Buat Lowongan
                </Link>
                <Link href="/schedules" className="btn btn-secondary btn-sm">
                  <Icon name="calendar" size={14} /> Buat Jadwal
                </Link>
              </div>
            </div>
          ) : (
            <StaffRoleTables items={courseStaffItems} maxRowsPerRole={5} />
          )}
        </div>
      </section>
    </>
  );
}
