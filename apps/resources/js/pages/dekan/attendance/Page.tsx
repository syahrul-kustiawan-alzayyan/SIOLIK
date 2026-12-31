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
      const perQuery = Object.keys(per).length ? "?" + new URLSearchParams(per as Record<string, string>).toString() : "";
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
        <div className="page-header">
          <div>
            <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
              Kehadiran Dekan
            </p>
            <h1 className="page-title">Rekap Kehadiran</h1>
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
        {!loading && <div className="empty" style={{ padding: 32 }}>
          <Icon name="attendance" size={32} />
          <p className="empty-title">Belum ada data kehadiran</p>
        </div>}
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

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Kehadiran Dekan
          </p>
          <h1 className="page-title">Rekap Kehadiran Tim Pengajar</h1>
          <p className="page-subtitle">
            Seluruh prodi · {recap.prodis.length} prodi · {grandRate}% tingkat kehadiran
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
      </div>

      {msg && (
        <div className="alert alert-danger alert-retry" role="alert">
          <span>{msg}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => load()}>
            <Icon name="refresh" size={14} /> Coba lagi
          </button>
        </div>
      )}

      {/* Statistik cepat */}
      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="book" size={14} /> Prodi</span>
          <span className="ops-stat-value">{recap.prodis.length}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="users" size={14} /> Pengajar</span>
          <span className="ops-stat-value">{recap.prodis.reduce((sum, p) => sum + p.courses.reduce((s2, c) => s2 + (c.instruktur ? 1 : 0) + c.asisten.length, 0), 0)}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="attendance" size={14} /> Kehadiran</span>
          <span className="ops-stat-value">{grandRate}%</span>
          <span className="ops-stat-note">{grandHadir} dari {grandTotal}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="check" size={14} /> Pertemuan</span>
          <span className="ops-stat-value">{s.pertemuan ?? 0}</span>
        </div>
      </div>

      {/* Grafik baris atas: 4 kartu */}
      <div className="chart-grid" aria-label="Ringkasan visual kehadiran">
        <ChartCard title="Hadir vs Tidak Hadir" note="Persentase kehadiran keseluruhan semua prodi.">
          <DonutGauge segments={donutSegments} label="Tingkat kehadiran" centerValue={`${grandRate}%`} centerLabel="hadir" />
        </ChartCard>
        <ChartCard title="Kehadiran per Prodi" note="Perbandingan tingkat kehadiran antar prodi.">
          <BarChart items={prodiBarItems} label="Kehadiran per prodi" max={100} />
        </ChartCard>
        <ChartCard title="MK Perlu Perhatian" note="6 mata kuliah dengan tingkat kehadiran terendah.">
          <BarChart items={lowCourseItems} label="Kehadiran mata kuliah" max={100} />
        </ChartCard>
        <ChartCard title="Pengajar Terbaik" note="8 instruktur & asisten dengan kehadiran tertinggi.">
          <BarChart items={topPengajarItems} label="Kehadiran pengajar" max={100} />
        </ChartCard>
      </div>

      {/* Grafik baris bawah: tren per pertemuan (full width) */}
      <div className="chart-grid" style={{ marginTop: 24 }}>
        <ChartCard className="chart-full" title="Tren Kehadiran per Pertemuan" note="Perkembangan persentase kehadiran dari waktu ke waktu per prodi.">
          <MultiLineChart series={trendSeries} label="Tren kehadiran" max={100} />
        </ChartCard>
      </div>

      {/* Tabel ringkas */}
      <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Rekap per Prodi</h2>
            <p className="card-note">Ringkasan kehadiran grouped per prodi.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table" style={{ minWidth: 700 }}>
            <thead>
              <tr>
                <th>Prodi</th>
                <th>MK</th>
                <th>Kelas</th>
                <th>Pertemuan</th>
                <th>Total</th>
                <th>Hadir</th>
                <th>Tingkat</th>
              </tr>
            </thead>
            <tbody>
              {recap.prodis.map((p) => {
                const rate = hadirRate(p.summary.total, p.summary.hadir);
                return (
                  <tr key={p.id}>
                    <td className="num" style={{ fontWeight: 600 }}>{p.nama}</td>
                    <td className="num">{p.summary.mataKuliah}</td>
                    <td className="num">{p.summary.kelas}</td>
                    <td className="num">{p.summary.pertemuan}</td>
                    <td className="num">{p.summary.total}</td>
                    <td className="num">{p.summary.hadir}</td>
                    <td>
                      <span className={`badge ${rate >= 80 ? "badge-success" : rate >= 50 ? "badge-warning" : "badge-danger"}`}>
                        {rate}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabel pengajar per prodi per mata kuliah */}
      <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Rekap per Pengajar</h2>
            <p className="card-note">Instruktur dan asisten dosen grouped per prodi dan mata kuliah.</p>
          </div>
        </div>
        <div className="table-wrap">
          {recap.prodis.map((p) => (
            <div key={p.id} style={{ marginBottom: 24 }}>
              <h3 className="card-subtitle" style={{ marginBottom: 10 }}>
                {p.nama} · {p.summary.mataKuliah} mata kuliah
              </h3>
              {p.courses.map((c) => {
                const rate = hadirRate(c.total, c.hadir);
                const pengajar: Array<{ nama: string; peran: string }> = [];
                if (c.instruktur) pengajar.push({ nama: c.instruktur.nama, peran: "Instruktur" });
                for (const a of c.asisten) pengajar.push({ nama: a.nama, peran: "Asisten dosen" });
                if (pengajar.length === 0) return null;
                return (
                  <div key={c.id} style={{ marginBottom: 16 }}>
                    <h4 className="card-subtitle" style={{ marginBottom: 6, fontSize: 14, fontWeight: 600 }}>
                      {c.kode} — {c.nama}
                    </h4>
                    <div className="table-wrap">
                      <table className="table" style={{ minWidth: 600 }}>
                        <thead>
                          <tr>
                            <th>Nama</th>
                            <th>Peran</th>
                            <th>Total</th>
                            <th>Hadir</th>
                            <th>Tidak Hadir</th>
                            <th>Tingkat</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pengajar.map((pg) => {
                            const pRate = c.total ? Math.round((c.hadir / c.total) * 100) : 0;
                            return (
                              <tr key={`${pg.nama}-${pg.peran}`}>
                                <td className="num" style={{ fontWeight: 600 }}>{pg.nama}</td>
                                <td>
                                  <span className={`badge ${pg.peran === "Instruktur" ? "badge-info" : "badge-muted"}`}>
                                    {pg.peran}
                                  </span>
                                </td>
                                <td className="num">{c.total}</td>
                                <td className="num">{c.hadir}</td>
                                <td className="num">{c.total - c.hadir}</td>
                                <td>
                                  <span className={`badge ${pRate >= 80 ? "badge-success" : pRate >= 50 ? "badge-warning" : "badge-danger"}`}>
                                    {pRate}%
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
