"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon, IconName } from "@/components/Icon";
import { RoleBadge } from "@/components/RoleBadge";
import { ScheduleGrid } from "@/components/ScheduleGrid";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { TrendChart } from "@/components/charts/TrendChart";
import {
  attendanceSegments,
  instructorAttendanceTrend,
  instructorSessionBars,
  instructorTeamBars,
  instructorValidationProgress,
} from "@/lib/dashboard-charts";
import { attendanceBadge } from "@/lib/format";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

type Course = {
  id: string;
  kode: string;
  nama: string;
  instrukturId: string | null;
  asistenIds: string[];
  kelas: string[];
  jadwalHariIni: Array<{
    kelas: string;
    jamMulai: string;
    jamSelesai: string;
    labKode: string | null;
  }>;
  asistenCount: number;
  team: Array<{
    id: string;
    nama: string;
    email: string;
    subRoles: string[];
    peran: string;
  }>;
};

type SessionGroup = {
  key: string;
  sesiId: string;
  mataKuliahId: string;
  mataKuliah: string;
  kelas: string;
  labKode: string | null;
  jamMulai: string;
  jamSelesai: string;
  tanggal: string | null;
  pertemuanKe: number;
  materi: string | null;
  total: number;
  hadir: number;
  validated: number;
  canEdit?: boolean;
  members: Array<{ id: string; nama: string; status: string; validated: boolean }>;
};

type ScheduleItem = {
  id: string;
  labId: string;
  mataKuliah: string;
  kelas: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  lab?: { kode?: string; nama?: string } | null;
  pengampu?: { nama?: string } | null;
  course?: { id?: string; kode?: string; nama?: string } | null;
  asisten?: Array<{ id: string; nama: string }>;
};

function fmtDate(value?: string | null) {
  if (!value) return "-";
  const d = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function toMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

/** Dasbor instruktur: ringkasan jadwal, kehadiran, dan validasi KM per mata kuliah. */
export default function InstrukturDashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<SessionGroup[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    let alive = true;
    try {
      const per = withPeriode({});
      const query = Object.keys(per).length ? "?" + new URLSearchParams(per as Record<string, string>).toString() : "";
      const [meRes, courseRes, sessionRes, scheduleRes] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<Course[]>("/attendance/instruktur/courses" + query),
        api<SessionGroup[]>("/attendance/instruktur/sessions" + query),
        api<ScheduleItem[]>("/schedules/mine" + query).catch(() => []),
      ]);
      if (!alive) return;
      setMe(meRes.user);
      setCourses(courseRes);
      setSessions(sessionRes);
      setSchedules(scheduleRes);
    } catch (e: any) {
      if (alive) setError(e?.message || "Tidak dapat memuat dasbor instruktur.");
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

  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
  const todayDow = now.getDay();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todaySchedules = useMemo(() => {
    return schedules
      .filter((s) => {
        const start = (s.tanggalMulai || "").slice(0, 10);
        const end = (s.tanggalSelesai || "").slice(0, 10);
        const inRange = (!start || start <= todayIso) && (!end || end >= todayIso);
        return s.hari === todayDow && inRange;
      })
      .sort((a, b) => a.jamMulai.localeCompare(b.jamMulai));
  }, [schedules, todayDow, todayIso]);

  const focusSession = useMemo(() => {
    return todaySchedules.find((s) => toMinutes(s.jamSelesai) > nowMinutes) ?? null;
  }, [todaySchedules, nowMinutes]);

  const gridLabs = useMemo(() => {
    const map = new Map<string, { id: string; kode: string; nama: string }>();
    for (const s of todaySchedules) {
      if (!s.lab) continue;
      map.set(s.labId, { id: s.labId, kode: s.lab.kode || "-", nama: s.lab.nama || "" });
    }
    return [...map.values()];
  }, [todaySchedules]);

  const courseStats = useMemo(() => {
    const map = new Map<string, { sesi: number; total: number; hadir: number; lastTanggal: string | null }>();
    for (const s of sessions) {
      if (!s.mataKuliahId) continue;
      if (!map.has(s.mataKuliahId)) {
        map.set(s.mataKuliahId, { sesi: 0, total: 0, hadir: 0, lastTanggal: null });
      }
      const st = map.get(s.mataKuliahId)!;
      st.sesi += 1;
      st.total += s.total;
      st.hadir += s.hadir;
      if (s.tanggal && (!st.lastTanggal || s.tanggal > st.lastTanggal)) st.lastTanggal = s.tanggal;
    }
    return map;
  }, [sessions]);

  const totals = useMemo(() => {
    let total = 0;
    let hadir = 0;
    for (const s of sessions) {
      total += s.total;
      hadir += s.hadir;
    }
    return {
      total,
      hadir,
      pct: total ? Math.round((hadir / total) * 100) : 0,
    };
  }, [sessions]);

  const pendingSessions = useMemo(
    () => sessions.filter((s) => s.total > s.validated).length,
    [sessions],
  );
  const attendanceSegmentsData = useMemo(
    () => attendanceSegments({ hadir: totals.hadir, tidakHadir: Math.max(0, totals.total - totals.hadir) }),
    [totals],
  );
  const teamBars = useMemo(() => instructorTeamBars(sessions, courses), [sessions, courses]);
  const sessionBars = useMemo(() => instructorSessionBars(courseStats, courses), [courseStats, courses]);
  const validationProgress = useMemo(() => instructorValidationProgress(sessions), [sessions]);
  const trendPoints = useMemo(() => instructorAttendanceTrend(sessions), [sessions]);


  const asInstruktur = useMemo(
    () => courses.filter((c) => me?.id && c.instrukturId === me.id).length,
    [courses, me],
  );
  const asAsisten = Math.max(0, courses.length - asInstruktur);
  const isAsdos = me?.role === "ASISTEN_DOSEN";
  const greeting = me?.nama ? me.nama.split(" ")[0] : "Rekan";
  const activeLabs = new Set(todaySchedules.map((s) => s.labId)).size;

  const QUICK_ACTIONS: { href: string; label: string; desc: string; icon: IconName }[] = [
    {
      href: "/attendance",
      label: "Buat sesi absensi",
      desc: "Buka QR kehadiran untuk kelas yang Anda ampu.",
      icon: "qr",
    },
    {
      href: "/instruktur/matakuliah",
      label: "Mata kuliah saya",
      desc: "Periksa kelas, tim pengajar, dan rekap kehadiran.",
      icon: "book",
    },
    {
      href: "/schedules",
      label: "Jadwal mengajar",
      desc: "Lihat ruangan dan jam praktikum Anda.",
      icon: "calendar",
    },
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Panel {isAsdos ? "asisten dosen" : "instruktur"} · {HARI[todayDow]}, {fmtDate(todayIso)}
          </p>
          <h1 className="page-title">Selamat datang, {greeting}</h1>
          <p className="page-subtitle">
            Ringkasan kelas yang Anda ampu, jadwal mengajar hari ini, dan rekam kehadiran
            mahasiswa dalam satu papan kerja.
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className={`badge ${isAsdos ? "badge-muted" : "badge-info"}`}>
              {isAsdos ? "Asisten dosen" : "Instruktur"}
            </span>
            <span style={{ color: "var(--ink-soft)", fontSize: 12 }}>{asInstruktur} instruktur · {asAsisten} asisten</span>
          </div>
        </div>
        <div className="page-actions">
          <Link href="/instruktur/matakuliah" className="btn btn-secondary">
            <Icon name="book" size={16} /> Mata kuliah saya
          </Link>
          <Link href="/attendance" className="btn">
            <Icon name="qr" size={16} /> Buat sesi absensi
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
        <div className="ops-strip reveal">
          {[0, 1, 2, 3].map((i) => (
            <div className="ops-stat" key={i}>
              <div className="skeleton" style={{ width: "55%" }} />
              <div className="skeleton" style={{ width: "35%", height: 26, marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="ops-strip reveal">
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="book" size={14} /> Mata kuliah
              </span>
              <span className="ops-stat-value">{courses.length}</span>
              <span className="ops-stat-note">
                {asInstruktur} instruktur · {asAsisten} asisten
              </span>
            </div>
            <div className={`ops-stat ${todaySchedules.length ? "is-alert" : ""}`}>
              <span className="ops-stat-label">
                <Icon name="calendar" size={14} /> Jadwal hari ini
              </span>
              <span className="ops-stat-value">{todaySchedules.length}</span>
              <span className="ops-stat-note">
                {HARI[todayDow]} · {activeLabs} ruang lab
              </span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="attendance" size={14} /> Kehadiran rata-rata
              </span>
              <span className="ops-stat-value">{totals.pct}%</span>
              <span className="ops-stat-note">
                {totals.hadir} hadir dari {totals.total} catatan
              </span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="qr" size={14} /> Sesi tervalidasi KM
              </span>
              <span className="ops-stat-value">
                {validationProgress.value}
                <span className="ops-stat-fraction">/{validationProgress.total}</span>
              </span>
              <span className="ops-stat-note">
                {pendingSessions
                  ? `${pendingSessions} sesi menunggu validasi`
                  : "Semua sesi sudah tervalidasi"}
              </span>
            </div>
          </div>

          <section className="instr-focus reveal" aria-labelledby="focus-title">
            <div className="instr-focus-main">
              <span className="instr-focus-kicker">
                {HARI[todayDow]} · {fmtDate(todayIso)}
              </span>
              <h2 id="focus-title" className="card-title instr-focus-title">
                Fokus mengajar hari ini
              </h2>
              {focusSession ? (
                <>
                  <p className="instr-focus-time">
                    {focusSession.jamMulai}
                    <span className="instr-focus-time-sep">–</span>
                    {focusSession.jamSelesai}
                  </p>
                  <p className="instr-focus-course">{focusSession.mataKuliah}</p>
                  <p className="instr-focus-meta">
                    Kelas {focusSession.kelas || "-"} ·{" "}
                    {focusSession.lab?.kode || "Lab belum ditentukan"} ·{" "}
                    {focusSession.pengampu?.nama || "Belum ada pengampu"}
                  </p>
                </>
              ) : (
                <p className="instr-focus-meta">
                  {todaySchedules.length
                    ? "Semua kelas hari ini sudah selesai. Siapkan sesi absensi berikutnya."
                    : "Tidak ada jadwal mengajar hari ini."}
                </p>
              )}
              <div className="instr-focus-actions">
                <Link href="/attendance" className="btn btn-sm">
                  <Icon name="qr" size={14} /> Buat sesi absensi
                </Link>
                <Link href="/schedules" className="btn btn-secondary btn-sm">
                  <Icon name="calendar" size={14} /> Semua jadwal
                </Link>
              </div>
            </div>
            <div className="instr-focus-rail">
              <div className="instr-focus-row">
                <span>Jadwal hari ini</span>
                <strong>{todaySchedules.length}</strong>
              </div>
              <div className="instr-focus-row">
                <span>Ruang lab</span>
                <strong>{activeLabs}</strong>
              </div>
              <div className="instr-focus-row">
                <span>Belum divalidasi</span>
                <strong className={pendingSessions ? "is-signal" : undefined}>
                  {pendingSessions}
                </strong>
              </div>
              <div className="instr-focus-progress">
                <div className="instr-focus-row">
                  <span>Validasi KM</span>
                  <strong>
                    {validationProgress.value}/{validationProgress.total}
                  </strong>
                </div>
                <div className="instr-progress-track">
                  <span
                    style={{
                      width: `${
                        validationProgress.total
                          ? Math.round(
                              (validationProgress.value / validationProgress.total) * 100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          <div className="chart-grid" aria-label="Ringkasan visual instruktur">
            <ChartCard
              title="Kehadiran kelas saya"
              note="Catatan pada sesi yang Anda ampu."
              legend={attendanceSegmentsData.map((s) => ({ label: s.label, value: s.value, color: s.color }))}
            >
              <DonutGauge
                segments={attendanceSegmentsData}
                label="Kehadiran kelas saya"
                centerValue={`${totals.pct}%`}
                centerLabel="hadir"
              />
            </ChartCard>
            <ChartCard title="Kehadiran per tim pengajar" note="Persentase hadir catatan absensi kelas yang diampu/didampingi setiap anggota pengajar.">
              <BarChart items={teamBars} label="Kehadiran per tim pengajar" max={100} />
            </ChartCard>
            <ChartCard title="Volume sesi" note="Banyaknya sesi tercatat per mata kuliah.">
              <BarChart items={sessionBars} label="Jumlah sesi per mata kuliah" unit=" sesi" />
            </ChartCard>
            <ChartCard title="Tren kehadiran" note="Sesi terakhir, dari yang paling lama.">
              <TrendChart points={trendPoints} label="Tren kehadiran sesi terakhir" />
            </ChartCard>
          </div>

          <div className="card card-flush instr-card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Jadwal mengajar hari ini</h2>
                <p className="card-note">
                  {HARI[todayDow]}, {fmtDate(todayIso)} · {todaySchedules.length} sesi
                </p>
              </div>
              <Link href="/schedules" className="btn btn-secondary btn-sm">
                Semua jadwal <Icon name="chevron" size={13} />
              </Link>
            </div>
            <div className="instr-card-body">
              {todaySchedules.length === 0 ? (
                <div className="empty instr-empty">
                  <Icon name="calendar" size={22} />
                  <p className="empty-title">Tidak ada jadwal hari ini</p>
                  <p className="empty-text">Tidak ada kelas yang perlu Anda ajar hari ini.</p>
                </div>
              ) : (
                <div className="instr-timeline">
                  {todaySchedules.map((s) => {
                    const course = courses.find(
                      (c) =>
                        (s.course?.id && c.id === s.course.id) ||
                        c.kode === (s.course?.kode || s.mataKuliah),
                    );
                    const sesi = course
                      ? sessions.find(
                          (x) => x.mataKuliahId === course.id && x.tanggal === todayIso,
                        )
                      : undefined;
                    const pct = sesi?.total ? Math.round((sesi.hadir / sesi.total) * 100) : 0;
                    return (
                      <div className="instr-timeline-row" key={s.id}>
                        <div className="instr-timeline-time">
                          {s.jamMulai}
                          <small>{s.jamSelesai}</small>
                        </div>
                        <span className="instr-timeline-track" aria-hidden="true">
                          <span className="instr-timeline-dot" />
                        </span>
                        <div className="instr-timeline-body">
                          <div className="instr-timeline-title">{s.mataKuliah}</div>
                          <div className="instr-timeline-meta">
                            {s.kelas || "-"} · {s.lab?.kode || "Lab belum ditentukan"} ·{" "}
                            {s.pengampu?.nama || "Belum ada pengampu"}
                          </div>
                        </div>
                        <div className="instr-timeline-act">
                          {sesi ? (
                            <span className={`badge ${attendanceBadge(sesi.total, pct)}`}>
                              {sesi.hadir}/{sesi.total} hadir
                            </span>
                          ) : (
                            <span className="badge badge-plain">Belum ada sesi</span>
                          )}
                          <Link href="/attendance" className="btn btn-secondary btn-sm">
                            <Icon name="qr" size={13} /> Absensi
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="card card-flush instr-card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Aksi cepat</h2>
                <p className="card-note">Pintasan kerja yang paling sering Anda pakai.</p>
              </div>
            </div>
            <div className="instr-card-body">
              <div className="instr-actions">
                {QUICK_ACTIONS.map((item) => (
                  <Link key={item.href} href={item.href} className="instr-action">
                    <span className="instr-action-icon">
                      <Icon name={item.icon} size={16} />
                    </span>
                    <span className="instr-action-body">
                      <span className="instr-action-title">{item.label}</span>
                      <span className="instr-action-desc">{item.desc}</span>
                    </span>
                    <Icon name="chevron" size={14} />
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Mata kuliah yang Anda ampu</h2>
                <p className="card-note">Kelas, peran, dan capaian kehadiran terbaru.</p>
              </div>
              <Link href="/instruktur/matakuliah" className="btn btn-secondary btn-sm">
                Detail <Icon name="chevron" size={13} />
              </Link>
            </div>
            <div className="table-wrap" style={{ border: "none" }}>
              {courses.length === 0 ? (
                <div className="empty" style={{ padding: 24 }}>
                  <Icon name="book" size={22} />
                  <p className="empty-title">Belum ada mata kuliah</p>
                  <p className="empty-text">
                    Anda belum tercatat sebagai instruktur atau asisten dosen pada mata kuliah aktif.
                  </p>
                </div>
              ) : (
                <table className="table" style={{ minWidth: 520 }}>
                  <thead>
                    <tr>
                      <th>Mata kuliah</th>
                      <th>Peran</th>
                      <th>Kelas</th>
                      <th>Kehadiran</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courses.map((c) => {
                      const stats = courseStats.get(c.id);
                      const pct = stats?.total ? Math.round((stats.hadir / stats.total) * 100) : 0;
                      const peran = c.instrukturId === me?.id ? "INSTRUKTUR" : "ASISTEN_DOSEN";
                      return (
                        <tr key={c.id}>
                          <td>
                            <Link href="/instruktur/matakuliah">
                              {c.kode} · {c.nama}
                            </Link>
                            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2 }}>
                              {c.jadwalHariIni.length
                                ? `${c.jadwalHariIni.length} jadwal hari ini`
                                : "Tidak ada jadwal hari ini"}
                            </div>
                          </td>
                          <td><RoleBadge peran={peran} /></td>
                          <td className="num">{c.kelas.length}</td>
                          <td>
                            <span className={`badge ${attendanceBadge(stats?.total || 0, pct)}`}>
                              {stats?.total ? `${pct}% hadir` : "Belum ada sesi"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="card card-flush instr-card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Riwayat sesi absensi</h2>
                <p className="card-note">Pertemuan terakhir yang Anda catat.</p>
              </div>
              <Link href="/attendance" className="btn btn-secondary btn-sm">
                Kelola <Icon name="chevron" size={13} />
              </Link>
            </div>
            <div className="table-wrap">
              {sessions.length === 0 ? (
                <div className="empty" style={{ padding: 24 }}>
                  <Icon name="attendance" size={22} />
                  <p className="empty-title">Belum ada sesi absensi</p>
                  <p className="empty-text">Buat sesi QR pertama Anda untuk mulai mencatat kehadiran.</p>
                  <Link href="/attendance" className="btn btn-sm" style={{ marginTop: 10 }}>
                    <Icon name="qr" size={14} /> Buat sesi
                  </Link>
                </div>
              ) : (
                <table className="table" style={{ minWidth: 520 }}>
                  <thead>
                    <tr>
                      <th>Pertemuan</th>
                      <th>Hadir</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.slice(0, 6).map((s) => {
                      const pct = s.total ? Math.round((s.hadir / s.total) * 100) : 0;
                      const canEdit = s.canEdit ?? s.validated === 0;
                      const editHref = `/attendance?editSesi=${encodeURIComponent(s.sesiId)}&editTanggal=${encodeURIComponent(
                        s.tanggal || "",
                      )}&editPertemuan=${s.pertemuanKe ?? ""}`;
                      const qrHref = `/attendance?qrSesi=${encodeURIComponent(s.sesiId)}&qrTanggal=${encodeURIComponent(
                        s.tanggal || "",
                      )}&qrPertemuan=${s.pertemuanKe ?? ""}`;
                      return (
                        <tr key={s.key}>
                          <td>
                            <div style={{ fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                              {s.mataKuliah} · {s.kelas}
                            </div>
                            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2 }}>
                              {fmtDate(s.tanggal)} · P{s.pertemuanKe} · {s.labKode || "Lab"} ·{" "}
                              {s.jamMulai}–{s.jamSelesai}
                            </div>
                          </td>
                          <td className="num">
                            {s.hadir}/{s.total}
                          </td>
                          <td>
                            <span className={`badge ${attendanceBadge(s.total, pct)}`}>{pct}%</span>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6 }}>
                              {canEdit ? (
                                <>
                                  <Link href={editHref} className="btn btn-secondary btn-sm">
                                    Edit
                                  </Link>
                                  <Link href={qrHref} className="btn btn-ghost btn-sm">
                                    <Icon name="qr" size={13} /> QR
                                  </Link>
                                </>
                              ) : (
                                <span className="badge badge-muted">Hanya lihat</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Peta lab hari ini</h2>
                <p className="card-note">Posisi kelas Anda pada denah waktu laboratorium.</p>
              </div>
              <Link href="/schedules" className="btn btn-secondary btn-sm">
                Semua jadwal <Icon name="chevron" size={13} />
              </Link>
            </div>
            <div className="table-wrap">
              <ScheduleGrid
                schedules={todaySchedules}
                labs={gridLabs}
                emptyLabel="Tidak ada jadwal mengajar hari ini"
              />
            </div>
          </div>
        </>
      )}
    </>
  );
}
