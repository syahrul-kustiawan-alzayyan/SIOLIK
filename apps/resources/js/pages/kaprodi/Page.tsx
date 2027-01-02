"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { labDisplayName } from "@/lib/lab-label";
import { loadKaprodiRecap, type RecapData } from "@/lib/kaprodi-recap";
import { BarChart, type BarItem } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import {
  CHART,
  courseAttendanceBars,
  courseAttendanceSeries,
  coursePertemuanBars,
  pertemuanVerificationSegments,
} from "@/lib/dashboard-charts";

type AttentionRow = {
  key: string;
  title: string;
  detail: string;
  href: string;
  action: string;
};

/** Dasbor kaprodi: rekap kehadiran dan validasi pertemuan untuk prodi yang dipimpin. */
export default function KaprodiPage() {
  const [me, setMe] = useState<any>(null);
  const [prodi, setProdi] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [labs, setLabs] = useState<any[]>([]);
  const [today, setToday] = useState<any>(null);
  const [weekly, setWeekly] = useState<any>(null);
  const [weekStart, setWeekStart] = useState(() => {
    const fromUrl =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("weekStart") : null;
    if (fromUrl && /^\d{4}-\d{2}-\d{2}$/.test(fromUrl)) return fromUrl;
    const d = new Date();
    const day = d.getDay();
    d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
    return d.toISOString().slice(0, 10);
  });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      if (!meRes.user) return;
      setMe(meRes.user);

      const prodiId = meRes.user.prodiId;
      if (!prodiId) {
        setMsg("Akun Anda belum terhubung dengan prodi apa pun. Hubungi admin sistem.");
        setLoading(false);
        return;
      }

      const per = withPeriode({});
      const perQuery = Object.keys(per).length ? new URLSearchParams(per as Record<string, string>).toString() : "";
      const coursesUrl = `/courses?prodiId=${prodiId}` + (perQuery ? "&" + perQuery : "");
      const [p, cs, rec, lb, tod] = await Promise.all([
        api<any>(`/prodi/${prodiId}`),
        api<any[]>(coursesUrl).catch(() => []),
        loadKaprodiRecap().catch(() => null),
        api<any[]>("/labs").catch(() => []),
        api<any>("/reports/today" + (perQuery ? "?" + perQuery : "")).catch(() => null),
      ]);
      setProdi(p);
      setCourses(cs);
      setRecap(rec);
      setLabs(lb);
      setToday(tod);
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat dasbor kaprodi.");
    } finally {
      setLoading(false);
    }
    // load tidak memakai closure apa pun; object me dari /auth/me selalu baru
    // sehingga menaruhnya di dependensi memicu loop permintaan tanpa henti.
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Muat ulang data saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  useEffect(() => {
    let alive = true;
    const per = withPeriode({ weekStart });
    api<any>(`/reports/weekly?${new URLSearchParams(per as Record<string, string>).toString()}`)
      .then((d) => {
        if (alive) setWeekly(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [weekStart]);

  // Lab yang dipakai mata kuliah prodi ini dipakai untuk ringkasan pemanfaatan lab.
  // Tiket sudah di-scope server-side untuk kaprodi, jadi tidak difilter ulang di sini.
  const totalSks = courses.reduce((sum, c: any) => sum + (c.sks || 0), 0);
  const totalKelas = courses.reduce((sum, c: any) => sum + (c.kelas?.length || 0), 0);
  const instructors = useMemo(
    () => new Set(courses.filter((c: any) => c.instruktur?.id).map((c: any) => c.instruktur.id)).size,
    [courses],
  );
  const asistens = useMemo(
    () => new Set(courses.flatMap((c: any) => (c.asisten || []).map((a: any) => a.id ?? a.nama))).size,
    [courses],
  );

  // Satu sumber angka: rekap tim pengajar (INSTRUKTUR_SESSION), bukan seluruh
  // catatan absensi dari endpoint /attendance.
  const summary = recap?.summary;
  const attendanceTotal = summary?.total || 0;
  const attendanceHadir = summary?.hadir || 0;
  const attendanceRate = summary?.hadirRate || 0;
  const pertemuanTotal = summary?.pertemuan ?? 0;
  const sessionStats = useMemo(() => {
    let validated = 0;
    let siapInsentif = 0;
    for (const course of recap?.courses || []) {
      for (const kelas of course.classes || []) {
        for (const session of kelas.sessions || []) {
          if (!session.total) continue;
          if (session.kaprodiValidated >= session.total) validated += 1;
          if (session.siapInsentif >= session.total) siapInsentif += 1;
        }
      }
    }
    return { validated, siapInsentif };
  }, [recap]);
  const pertemuanValidated = sessionStats.validated;

  // Pemanfaatan lab masih memakai attByLab untuk tabel di bawah.
  const attByLab = useMemo(() => {
    const map = new Map<string, { total: number; hadir: number }>();
    for (const c of recap?.courses || []) {
      for (const k of c.classes || []) {
        for (const s of k.sessions || []) {
          if (!s.labKode) continue;
          const entry = map.get(s.labKode) || { total: 0, hadir: 0 };
          entry.total += s.total || 0;
          entry.hadir += s.hadir || 0;
          map.set(s.labKode, entry);
        }
      }
    }
    return map;
  }, [recap]);

  const verificationSegments = useMemo(
    () => pertemuanVerificationSegments(recap),
    [recap],
  );
  const courseBars = useMemo(() => courseAttendanceBars(recap?.courses || []), [recap]);
  const pertemuanBars = useMemo(() => coursePertemuanBars(recap?.courses || []), [recap]);
  const courseSeries = useMemo(() => courseAttendanceSeries(recap), [recap]);
  const labBars = useMemo<BarItem[]>(() => {
    const items: BarItem[] = [];
    for (const lab of labs) {
      const att = attByLab.get(lab.kode);
      if (!att || !att.total) continue;
      const rate = Math.round((att.hadir / att.total) * 100);
      items.push({
        key: lab.id,
        label: lab.kode || lab.nama,
        value: rate,
        valueLabel: `${rate}%`,
        color: rate < 80 ? CHART.signal : CHART.ok,
      });
    }
    return items;
  }, [labs, attByLab]);

  const unrecordedClasses = useMemo(
    () =>
      (recap?.courses || []).flatMap((c) =>
        (c.classes || [])
          .filter((k) => !k.pertemuanCount)
          .map((k) => ({ courseId: c.id, kode: c.kode, kelas: k.kelas })),
      ),
    [recap],
  );
  const lowAttendanceCourses = useMemo(
    () => (recap?.courses || []).filter((c) => c.total > 0 && c.hadirRate < 80),
    [recap],
  );
  const unrecordedThisWeek = Math.max(0, (weekly?.sessionsScheduled || 0) - (weekly?.sessionsWithAttendance || 0));

  const attentionRows = useMemo<AttentionRow[]>(() => {
    const rows: AttentionRow[] = [];
    if (unrecordedClasses.length > 0) {
      rows.push({
        key: "unrecorded-classes",
        title: `${unrecordedClasses.length} kelas belum ada catatan pertemuan`,
        detail: `${unrecordedClasses[0].kode} · ${
          unrecordedClasses[0].kelas && unrecordedClasses[0].kelas !== "-"
            ? `Kelas ${unrecordedClasses[0].kelas}`
            : "belum ada kelas terjadwal"
        }`,
        href: `/attendance/rekap/${unrecordedClasses[0].courseId}`,
        action: "Buka rekap",
      });
    }
    if (unrecordedThisWeek > 0) {
      rows.push({
        key: "unrecorded-week",
        title: `${unrecordedThisWeek} sesi pekan ini belum tercatat`,
        detail: `Pekan ${weekStart}`,
        href: "/schedules",
        action: "Lihat jadwal",
      });
    }
    if (lowAttendanceCourses.length > 0) {
      rows.push({
        key: "low-attendance",
        title: `${lowAttendanceCourses.length} mata kuliah di bawah 80% kehadiran`,
        detail: `${lowAttendanceCourses[0].kode} · ${lowAttendanceCourses[0].hadirRate}%`,
        href: `/attendance/rekap/${lowAttendanceCourses[0].id}`,
        action: "Periksa detail",
      });
    }
    return rows;
  }, [unrecordedClasses, unrecordedThisWeek, lowAttendanceCourses, weekStart]);

  const weeklyAttendanceRate = useMemo(() => {
    const att = weekly?.attendance;
    if (!att) return "-";
    const total = (att.HADIR || 0) + (att.TIDAK_HADIR || 0);
    return total ? `${Math.round(((att.HADIR || 0) / total) * 100)}%` : "-";
  }, [weekly]);

  const prodiLabel = prodi ? `${prodi.kode ? `${prodi.kode} · ` : ""}${prodi.nama}` : "Prodi";

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Dasbor Kepala Prodi
          </p>
          <h1 className="page-title">Selamat datang, {me?.nama}</h1>
          <p className="page-subtitle">
            Pantau mata kuliah, jadwal praktikum, dan rekap absensi untuk prodi {prodi?.nama}.
          </p>
          {prodi && !loading && (
            <ul className="page-header-meta">
              <li>
                <Icon name="prodi" size={14} /> Prodi {prodiLabel}
              </li>
              <li>
                <Icon name="book" size={14} /> {courses.length} mata kuliah
              </li>
              <li>
                <Icon name="users" size={14} /> {instructors + asistens} pengajar
              </li>
            </ul>
          )}
        </div>
        <div className="page-actions">
          <Link href="/attendance" className="btn btn-secondary">
            <Icon name="attendance" size={16} /> Rekap absensi
          </Link>
          <Link href="/schedules" className="btn btn-secondary">
            <Icon name="calendar" size={16} /> Jadwal lab
          </Link>
        </div>
      </div>

      {msg && (
        <div className="alert alert-danger alert-retry" role="alert">
          <span>{msg}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
            <Icon name="refresh" size={14} /> Coba lagi
          </button>
        </div>
      )}

      {!prodi && loading ? (
        <div className="ops-strip reveal" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div className="ops-stat" key={i}>
              <div className="skeleton" style={{ width: "55%" }} />
              <div className="skeleton" style={{ width: "35%", height: 26, marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : prodi ? (
        <>
          <div className="ops-strip reveal">
            <Link href="/courses" className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon" aria-hidden="true">
                  <Icon name="book" size={14} />
                </span>{" "}
                Mata Kuliah
              </span>
              <span className="ops-stat-value">{courses.length}</span>
              <span className="ops-stat-note">
                {totalKelas} kelas · {totalSks} SKS
              </span>
            </Link>
            <Link href="/staff" className="ops-stat">
              <span className="ops-stat-label">
                <span className="ops-stat-icon" aria-hidden="true">
                  <Icon name="users" size={14} />
                </span>{" "}
                Instruktur &amp; Asdos
              </span>
              <span className="ops-stat-value">{instructors + asistens}</span>
              <span className="ops-stat-note">
                {instructors} instruktur · {asistens} asdos
              </span>
            </Link>
            <Link
              href="/kaprodi/attendance"
              className={`ops-stat ${attendanceTotal > 0 && attendanceRate < 80 ? "is-alert" : ""}`}
            >
              <span className="ops-stat-label">
                <span className="ops-stat-icon" aria-hidden="true">
                  <Icon name="attendance" size={14} />
                </span>{" "}
                Tingkat Kehadiran
              </span>
              <span className="ops-stat-value">{attendanceRate}%</span>
              <span className="ops-stat-note">
                {attendanceHadir} dari {attendanceTotal} catatan instruktur
              </span>
            </Link>
            <Link
              href="/attendance"
              className={`ops-stat ${pertemuanValidated < pertemuanTotal ? "is-warn" : ""}`}
            >
              <span className="ops-stat-label">
                <span className="ops-stat-icon" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>{" "}
                Pertemuan Tervalidasi
              </span>
              <span className="ops-stat-value">{pertemuanValidated}</span>
              <span className="ops-stat-note">
                {sessionStats.siapInsentif} siap insentif dari {pertemuanTotal} pertemuan
              </span>
            </Link>
          </div>

          <section className="dekan-section" aria-labelledby="kaprodi-chart-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Visualisasi Data</p>
                <h2 id="kaprodi-chart-title" className="dekan-section-title">
                  Peta Kehadiran dan Verifikasi
                </h2>
              </div>
              <span className="dekan-section-note">
                Status verifikasi pertemuan, kehadiran mata kuliah, dan sebaran sesi prodi {prodi.nama}.
              </span>
            </div>

            <div className="dekan-chart-grid">
              <ChartCard
                title="Status Verifikasi"
                note="Status verifikasi KM dan kaprodi per pertemuan pada prodi ini."
                legend={verificationSegments.map((s) => ({
                  label: s.label,
                  value: s.value,
                  color: s.color,
                }))}
              >
                <DonutGauge
                  segments={verificationSegments}
                  label="Status verifikasi"
                  centerValue={`${pertemuanTotal}`}
                  centerLabel="pertemuan"
                />
              </ChartCard>
              <ChartCard
                title="Kehadiran per Mata Kuliah"
                note="Mata kuliah dengan tingkat kehadiran terendah."
              >
                <BarChart items={courseBars} label="Kehadiran per mata kuliah" max={100} />
              </ChartCard>
              <ChartCard
                title="Pertemuan per Mata Kuliah"
                note="Jumlah pertemuan yang sudah tercatat per mata kuliah."
              >
                <BarChart items={pertemuanBars} label="Pertemuan per mata kuliah" />
              </ChartCard>
              <ChartCard
                title="Kehadiran per Laboratorium"
                note="Persentase kehadiran tim pengajar di tiap laboratorium."
              >
                <BarChart items={labBars} label="Kehadiran per laboratorium" max={100} />
              </ChartCard>
            </div>

            <div className="dekan-chart-wide">
              <ChartCard
                title="Kehadiran Tim Pengajar per Pertemuan"
                note="Satu garis per mata kuliah; tiap titik = persentase hadir pada nomor pertemuan tersebut."
              >
                <MultiLineChart
                  series={courseSeries}
                  label="Kehadiran tim pengajar per pertemuan"
                  max={100}
                />
              </ChartCard>
            </div>
          </section>

          <section className="dekan-section" aria-labelledby="kaprodi-followup-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Tindak Lanjut</p>
                <h2 id="kaprodi-followup-title" className="dekan-section-title">
                  Perlu Perhatian Hari Ini
                </h2>
              </div>
              <span className="dekan-section-note">
                Prioritas dari rekap tim pengajar pada prodi {prodi.nama}.
              </span>
            </div>

            <div className="dekan-table-grid">
              <article className="dekan-table-card">
                <header className="card-head">
                  <div>
                    <h3 className="card-title">Daftar Tindak Lanjut</h3>
                    <p className="card-desc">
                      Kelas dan pertemuan yang perlu ditindaklanjuti kaprodi.
                    </p>
                  </div>
                  <span className={`badge ${attentionRows.length ? "badge-warning" : "badge-success"}`}>
                    {attentionRows.length ? `${attentionRows.length} item` : "Bersih"}
                  </span>
                </header>
                <div className="table-wrap">
                  <table className="data-table" role="grid">
                    <thead>
                      <tr>
                        <th scope="col">Prioritas</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attentionRows.length === 0 ? (
                        <tr>
                          <td colSpan={2}>
                            <div className="empty" style={{ padding: 22 }}>
                              <Icon name="check" size={24} />
                              <p className="empty-title">Tidak ada yang perlu ditindaklanjuti</p>
                              <p className="empty-text">Seluruh kelas sudah tercatat.</p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        attentionRows.map((row) => (
                          <tr key={row.key}>
                            <td className="cell-primary">
                              {row.title}
                              <br />
                              <span className="dekan-row-sub">{row.detail}</span>
                            </td>
                            <td>
                              <Link href={row.href} className="btn btn-secondary btn-sm">
                                {row.action} <Icon name="chevron" size={13} />
                              </Link>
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
                    <h3 className="card-title">Ringkasan Mingguan</h3>
                    <p className="card-desc">Aktivitas praktikum pada pekan terpilih.</p>
                  </div>
                  <div className="field" style={{ minWidth: 154 }}>
                    <label htmlFor="kaprodi-week">Awal minggu</label>
                    <input
                      id="kaprodi-week"
                      className="input"
                      type="date"
                      value={weekStart}
                      onChange={(e) => {
                        const value = e.target.value;
                        setWeekStart(value);
                        const url = new URL(window.location.href);
                        url.searchParams.set("weekStart", value);
                        window.history.replaceState({}, "", url);
                      }}
                    />
                  </div>
                </header>
                <div style={{ padding: "0 18px 18px" }}>
                  <div className="mini-stat-row" style={{ marginBottom: 0 }}>
                    <div className="mini-stat">
                      <span className="mini-stat-label">Sesi terjadwal</span>
                      <span className="mini-stat-value">{weekly?.sessionsScheduled ?? 0}</span>
                    </div>
                    <div className="mini-stat">
                      <span className="mini-stat-label">Sesi dengan absensi</span>
                      <span className="mini-stat-value">{weekly?.sessionsWithAttendance ?? 0}</span>
                    </div>
                    <div className="mini-stat">
                      <span className="mini-stat-label">Kehadiran mingguan</span>
                      <span className="mini-stat-value">{weeklyAttendanceRate}</span>
                    </div>
                  </div>
                  {weekly && (
                    <p className="field-hint" style={{ marginTop: 10 }}>
                      Periode {weekly.weekStart} sampai {weekly.weekEnd}. Data diambil langsung dari catatan
                      absensi.
                    </p>
                  )}
                </div>
              </article>
            </div>
          </section>

          <section className="dekan-section" aria-labelledby="kaprodi-data-title">
            <div className="dekan-section-head">
              <div>
                <p className="dekan-section-kicker">Data Prodi</p>
                <h2 id="kaprodi-data-title" className="dekan-section-title">
                  Mata Kuliah dan Pemanfaatan Laboratorium
                </h2>
              </div>
              <span className="dekan-section-note">
                {courses.length} mata kuliah, {totalKelas} kelas, dan {labs.length} laboratorium.
              </span>
            </div>

            <div className="dekan-table-grid">
              <article className="dekan-table-card">
                <header className="card-head">
                  <div>
                    <h3 className="card-title">Mata Kuliah {prodi.nama}</h3>
                    <p className="card-desc">
                      Daftar mata kuliah yang dikelola dalam prodi ini.
                    </p>
                  </div>
                  <Link href="/courses" className="btn btn-secondary btn-sm">
                    Semua <Icon name="chevron" size={13} />
                  </Link>
                </header>
                <div className="table-wrap">
                  <table className="data-table" role="grid">
                    <thead>
                      <tr>
                        <th scope="col">Kode</th>
                        <th scope="col">Mata Kuliah</th>
                        <th scope="col">Kelas</th>
                        <th scope="col">Pengajar</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.length === 0 ? (
                        <tr>
                          <td colSpan={5}>
                            <div className="empty" style={{ padding: 22 }}>
                              <Icon name="book" size={24} />
                              <p className="empty-title">Belum ada mata kuliah</p>
                              <p className="empty-text">Tambahkan mata kuliah untuk prodi ini.</p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        courses.map((c: any) => (
                          <tr key={c.id}>
                            <td className="num" style={{ fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                              {c.kode}
                            </td>
                            <td className="cell-primary">
                              {c.nama}
                              <br />
                              <span className="dekan-row-sub">{c.sks} SKS</span>
                            </td>
                            <td className="num">
                              {c.kelas?.length || 0}
                              <br />
                              <span className="dekan-row-sub">{c.asisten?.length || 0} asdos</span>
                            </td>
                            <td className="dekan-col-clip" title={c.instruktur?.nama || ""}>
                              {c.instruktur?.nama || "-"}
                            </td>
                            <td>
                              <span
                                className={`badge ${c.status === "AKTIF" ? "badge-success" : "badge-muted"}`}
                              >
                                {c.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                              </span>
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
                    <h3 className="card-title">Pemanfaatan Lab</h3>
                    <p className="card-desc">
                      Kehadiran per laboratorium · {today?.sessionsToday ?? 0} sesi hari ini.
                    </p>
                  </div>
                  <span className="badge badge-plain">{labs.length} lab</span>
                </header>
                <div className="table-wrap">
                  <table className="data-table" role="grid">
                    <thead>
                      <tr>
                        <th scope="col">Lab</th>
                        <th scope="col">Kehadiran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labs.length === 0 ? (
                        <tr>
                          <td colSpan={2}>
                            <div className="empty" style={{ padding: 22 }}>
                              <Icon name="lab" size={24} />
                              <p className="empty-title">Belum ada lab</p>
                              <p className="empty-text">
                                Data pemanfaatan lab akan muncul setelah lab ditambahkan.
                              </p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        labs.map((lab: any) => {
                          const att = attByLab.get(lab.kode);
                          const rate = att && att.total ? Math.round((att.hadir / att.total) * 100) : null;
                          return (
                            <tr key={lab.id}>
                              <td className="cell-primary">
                                {lab.kode}
                                <br />
                                <span className="dekan-row-sub">{labDisplayName(lab.nama, lab.kode)}</span>
                              </td>
                              <td>
                                {rate === null ? (
                                  <span className="dekan-row-sub">belum ada data</span>
                                ) : (
                                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div
                                      style={{
                                        width: 70,
                                        height: 6,
                                        background: "var(--surface-2)",
                                        borderRadius: 999,
                                        overflow: "hidden",
                                      }}
                                    >
                                      <div
                                        style={{
                                          width: `${rate}%`,
                                          height: "100%",
                                          background: rate >= 80 ? "var(--ok)" : "var(--signal)",
                                        }}
                                      />
                                    </div>
                                    <span className="num" style={{ fontSize: 14.5 }}>
                                      {rate}%
                                    </span>
                                    <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                                      ({att!.hadir}/{att!.total})
                                    </span>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </article>
            </div>
          </section>
        </>
      ) : null}
    </>
  );
}
