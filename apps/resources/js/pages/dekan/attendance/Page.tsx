"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import {
  loadDekanRecap,
  type DekanRecapData,
  hadirRate,
} from "@/lib/dekan-recap";
import {
  attendanceSegments,
  prodiBars,
  lowAttendanceCourses,
  topPengajarBars,
  prodiTrendSeries,
} from "@/lib/dekan-charts";

/** Halaman kehadiran Dekan: ringkasan visual kehadiran instruktur & asisten dari seluruh prodi. */
export default function DekanAttendancePage() {
  const [recap, setRecap] = useState<DekanRecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const per = withPeriode({});
      const data = await loadDekanRecap(per.periodeId).catch(() => null);
      setRecap(data);
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat data kehadiran.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  if (!recap) {
    return (
      <>
        <header className="page-header">
          <div>
            <p className="hero-eyebrow">Kehadiran Dekan</p>
            <h1 className="page-title">Rekap Kehadiran</h1>
          </div>
        </header>
        {msg && (
          <div className="alert alert-danger alert-retry" role="alert">
            <span>{msg}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
              <Icon name="refresh" size={14} /> Coba lagi
            </button>
          </div>
        )}
        {!loading && (
          <section className="empty-section" aria-label="Kosong">
            <Icon name="attendance" size={40} />
            <h2 className="empty-title">Belum ada data kehadiran</h2>
            <p className="empty-desc">Data kehadiran instruktur dan asisten dosen akan muncul di sini setelah ada catatan absensi.</p>
          </section>
        )}
      </>
    );
  }

  const s = recap.summary;
  const grandTotal = s.total || 0;
  const grandHadir = s.hadir || 0;
  const grandRate = grandTotal ? Math.round((grandHadir / grandTotal) * 100) : 0;
  const grandTidakHadir = grandTotal - grandHadir;

  // Grafik
  const donutSegments = attendanceSegments({ hadir: grandHadir, tidakHadir: grandTidakHadir });
  const prodiBarItems = prodiBars(recap.prodis);
  const lowCourseItems = lowAttendanceCourses(recap, 6);
  const topPengajarItems = topPengajarBars(recap, 8);
  const trendSeries = prodiTrendSeries(recap);

  // Statistik pengajar
  const totalPengajar = useMemo(() =>
    recap.prodis.reduce(
      (sum, p) => sum + p.courses.reduce((s2, c) => s2 + (c.instruktur ? 1 : 0) + c.asisten.length, 0),
      0
    ),
    [recap]
  );

  return (
    <>
      <header className="page-header">
        <div>
          <p className="hero-eyebrow">Kehadiran Dekan</p>
          <h1 className="page-title">Rekap Kehadiran Tim Pengajar</h1>
          <p className="page-subtitle">
            Seluruh prodi: {recap.prodis.length} prodi · {grandRate}% tingkat kehadiran
          </p>
        </div>
        <div className="page-actions">
          <Link href="/schedules" className="btn btn-secondary">
            <Icon name="calendar" size={16} /> Jadwal
          </Link>
          <Link href="/courses" className="btn btn-secondary">
            <Icon name="code" size={16} /> Mata Kuliah
          </Link>
        </div>
      </header>

      {msg && (
        <div className="alert alert-danger alert-retry" role="alert">
          <span>{msg}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
            <Icon name="refresh" size={14} /> Coba lagi
          </button>
        </div>
      )}

      {/* Statistik cepat */}
      <section className="stats-strip" aria-label="Statistik ringkas">
        <div className="stat-card">
          <span className="stat-icon" aria-hidden="true"><Icon name="book" size={16} /></span>
          <div className="stat-content">
            <span className="stat-value">{recap.prodis.length}</span>
            <span className="stat-label">Prodi</span>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon" aria-hidden="true"><Icon name="users" size={16} /></span>
          <div className="stat-content">
            <span className="stat-value">{totalPengajar}</span>
            <span className="stat-label">Pengajar</span>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon" aria-hidden="true"><Icon name="attendance" size={16} /></span>
          <div className="stat-content">
            <span className="stat-value">{grandRate}%</span>
            <span className="stat-label">Tingkat kehadiran</span>
            <span className="stat-detail">{grandHadir} dari {grandTotal}</span>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon" aria-hidden="true"><Icon name="check" size={16} /></span>
          <div className="stat-content">
            <span className="stat-value">{s.pertemuan ?? 0}</span>
            <span className="stat-label">Total pertemuan</span>
          </div>
        </div>
      </section>

      {/* Grafik baris atas: 4 kartu */}
      <section className="chart-grid" aria-label="Ringkasan visual kehadiran">
        <ChartCard title="Hadir vs Tidak Hadir" note="Persentase kehadiran keseluruhan semua prodi.">
          <DonutGauge segments={donutSegments} label="Tingkat kehadiran" centerValue={`${grandRate}%`} centerLabel="hadir" />
        </ChartCard>
        <ChartCard title="Kehadiran per Prodi" note="Perbandingan tingkat kehadiran antar prodi.">
          <BarChart items={prodiBarItems} label="Kehadiran per prodi" max={100} />
        </ChartCard>
        <ChartCard title="MK Perlu Perhatian" note="Mata kuliah dengan tingkat kehadiran terendah.">
          <BarChart items={lowCourseItems} label="Kehadiran mata kuliah" max={100} />
        </ChartCard>
        <ChartCard title="Pengajar Terbaik" note="Instruktur & asisten dengan kehadiran tertinggi.">
          <BarChart items={topPengajarItems} label="Kehadiran pengajar" max={100} />
        </ChartCard>
      </section>

      {/* Grafik baris bawah: tren per pertemuan (full width) */}
      <section className="chart-grid chart-grid--full" aria-label="Tren kehadiran">
        <ChartCard className="chart-full" title="Tren Kehadiran per Pertemuan" note="Perkembangan persentase kehadiran dari waktu ke waktu per prodi.">
          <MultiLineChart series={trendSeries} label="Tren kehadiran" max={100} />
        </ChartCard>
      </section>

      {/* Tabel ringkas per prodi */}
      <section className="card-section" aria-labelledby="prodi-table-title">
        <header className="card-head">
          <div>
            <h2 id="prodi-table-title" className="card-title">Rekap per Prodi</h2>
            <p className="card-desc">Ringkasan kehadiran dikelompokkan per program studi.</p>
          </div>
        </header>
        <div className="table-container">
          <table className="data-table" role="grid">
            <thead>
              <tr>
                <th scope="col">Prodi</th>
                <th scope="col" className="num">MK</th>
                <th scope="col" className="num">Kelas</th>
                <th scope="col" className="num">Pertemuan</th>
                <th scope="col" className="num">Total</th>
                <th scope="col" className="num">Hadir</th>
                <th scope="col">Tingkat</th>
              </tr>
            </thead>
            <tbody>
              {recap.prodis.map((p) => {
                const rate = hadirRate(p.summary.total, p.summary.hadir);
                const rateClass = rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor";
                return (
                  <tr key={p.id}>
                    <td className="cell-primary">{p.nama}</td>
                    <td className="num">{p.summary.mataKuliah}</td>
                    <td className="num">{p.summary.kelas}</td>
                    <td className="num">{p.summary.pertemuan}</td>
                    <td className="num">{p.summary.total}</td>
                    <td className="num">{p.summary.hadir}</td>
                    <td>
                      <span className={`rate-badge ${rateClass}`}>{rate}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel pengajar per prodi per mata kuliah */}
      <section className="card-section" aria-labelledby="pengajar-table-title">
        <header className="card-head">
          <div>
            <h2 id="pengajar-table-title" className="card-title">Rekap per Pengajar</h2>
            <p className="card-desc">Instruktur dan asisten dosen dikelompokkan per program studi dan mata kuliah.</p>
          </div>
        </header>
        <div className="pengajar-sections">
          {recap.prodis.map((p) => (
            <article key={p.id} className="prodi-block">
              <header className="prodi-header">
                <h3 className="prodi-title">{p.nama}</h3>
                <span className="prodi-meta">{p.summary.mataKuliah} mata kuliah</span>
              </header>
              <div className="course-list">
                {p.courses.map((c) => {
                  const rate = hadirRate(c.total, c.hadir);
                  const pengajar: Array<{ nama: string; peran: string }> = [];
                  if (c.instruktur) pengajar.push({ nama: c.instruktur.nama, peran: "Instruktur" });
                  for (const a of c.asisten) pengajar.push({ nama: a.nama, peran: "Asisten dosen" });
                  if (pengajar.length === 0) return null;
                  return (
                    <section key={c.id} className="course-block">
                      <header className="course-header">
                        <h4 className="course-title">{c.kode} <span className="course-name">{c.nama}</span></h4>
                        <span className={`rate-badge ${rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor"}`}>
                          {rate}%
                        </span>
                      </header>
                      <div className="table-container">
                        <table className="data-table" role="grid">
                          <thead>
                            <tr>
                              <th scope="col">Nama</th>
                              <th scope="col">Peran</th>
                              <th scope="col" className="num">Total</th>
                              <th scope="col" className="num">Hadir</th>
                              <th scope="col" className="num">Tidak Hadir</th>
                              <th scope="col">Tingkat</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pengajar.map((pg) => {
                              const pRate = c.total ? Math.round((c.hadir / c.total) * 100) : 0;
                              const pRateClass = pRate >= 80 ? "rate-good" : pRate >= 50 ? "rate-warn" : "rate-poor";
                              return (
                                <tr key={`${pg.nama}-${pg.peran}`}>
                                  <td className="cell-primary">{pg.nama}</td>
                                  <td>
                                    <span className={`role-badge ${pg.peran === "Instruktur" ? "role-instruktur" : "role-asisten"}`}>
                                      {pg.peran}
                                    </span>
                                  </td>
                                  <td className="num">{c.total}</td>
                                  <td className="num">{c.hadir}</td>
                                  <td className="num">{c.total - c.hadir}</td>
                                  <td>
                                    <span className={`rate-badge ${pRateClass}`}>{pRate}%</span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}