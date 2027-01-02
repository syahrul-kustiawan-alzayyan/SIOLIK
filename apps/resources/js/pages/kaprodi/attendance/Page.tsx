"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { Icon } from "@/components/Icon";
import { BarChart, type BarItem } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import { loadKaprodiRecap, type RecapData } from "@/lib/kaprodi-recap";
import type { DekanRecapData } from "@/lib/dekan-recap";
import {
  attendanceSegments,
  prodiTrendSeries,
  topPengajarBars,
} from "@/lib/dekan-charts";
import { CHART } from "@/lib/dashboard-charts";

function rateColor(rate: number) {
  return rate >= 80 ? CHART.ok : rate >= 50 ? CHART.signal : CHART.danger;
}

/** Halaman kehadiran Kaprodi: ringkasan visual tim pengajar khusus prodi yang dipimpin. */
export default function KaprodiAttendancePage() {
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const data = await loadKaprodiRecap();
      setRecap(data);
    } catch (e: any) {
      setRecap(null);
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
            <p className="hero-eyebrow">Kehadiran Kaprodi</p>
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
            <p className="empty-desc">
              Data kehadiran instruktur dan asisten dosen akan muncul di sini setelah ada catatan absensi.
            </p>
          </section>
        )}
      </>
    );
  }

  const s = recap.summary;
  const courses = recap.courses;
  const prodiNama = recap.prodi?.nama ?? "Prodi";
  const prodiId = recap.prodi?.id ?? "";
  const grandTotal = s.total || 0;
  const grandHadir = s.hadir || 0;
  const grandRate = grandTotal ? Math.round((grandHadir / grandTotal) * 100) : 0;
  const grandTidakHadir = grandTotal - grandHadir;

  // Bentuk ulang rekap prodi menjadi struktur yang dipakai helper diagram Dekan.
  const scopedRecap: DekanRecapData = {
    prodis: [
      {
        id: prodiId,
        nama: prodiNama,
        summary: s,
        courses: courses.map((c) => ({ ...c, prodiId, prodiNama })),
      },
    ],
    summary: s,
  };

  const donutSegments = attendanceSegments({ hadir: grandHadir, tidakHadir: grandTidakHadir });
  const courseBars: BarItem[] = [...courses]
    .filter((c) => c.total > 0)
    .map((c) => {
      const rate = c.hadirRate ?? (c.total ? Math.round((c.hadir / c.total) * 100) : 0);
      return {
        key: c.id,
        label: c.kode || c.nama,
        value: rate,
        valueLabel: `${rate}%`,
        color: rateColor(rate),
      };
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const lowCourseBars: BarItem[] = [...courses]
    .filter((c) => c.total > 0)
    .map((c) => {
      const rate = c.hadirRate ?? (c.total ? Math.round((c.hadir / c.total) * 100) : 0);
      return {
        key: c.id,
        label: c.kode || c.nama,
        value: rate,
        valueLabel: `${rate}%`,
        color: CHART.danger,
      };
    })
    .sort((a, b) => a.value - b.value || a.label.localeCompare(b.label))
    .slice(0, 6);
  const topPengajarItems = topPengajarBars(scopedRecap, 8);
  const trendSeries = prodiTrendSeries(scopedRecap);
  const totalPengajar = courses.reduce(
    (sum, c) => sum + (c.instruktur ? 1 : 0) + c.asisten.length,
    0,
  );

  return (
    <>
      <header className="page-header">
        <div>
          <p className="hero-eyebrow">Kehadiran Kaprodi</p>
          <h1 className="page-title">Rekap Kehadiran Tim Pengajar</h1>
          <p className="page-subtitle">
            Prodi {prodiNama}: {courses.length} mata kuliah · {grandRate}% tingkat kehadiran
          </p>
        </div>
        <div className="page-actions">
          <Link href="/attendance" className="btn btn-secondary">
            <Icon name="check" size={16} /> Validasi Absensi
          </Link>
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
            <span className="stat-value">{s.mataKuliah ?? courses.length}</span>
            <span className="stat-label">Mata kuliah</span>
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
        <ChartCard title="Hadir vs Tidak Hadir" note={`Persentase kehadiran keseluruhan prodi ${prodiNama}.`}>
          <DonutGauge segments={donutSegments} label="Tingkat kehadiran" centerValue={`${grandRate}%`} centerLabel="hadir" />
        </ChartCard>
        <ChartCard title="Kehadiran per Mata Kuliah" note="Perbandingan tingkat kehadiran antar mata kuliah prodi.">
          <BarChart items={courseBars} label="Kehadiran per mata kuliah" max={100} />
        </ChartCard>
        <ChartCard title="MK Perlu Perhatian" note="Mata kuliah dengan tingkat kehadiran terendah.">
          <BarChart items={lowCourseBars} label="Kehadiran mata kuliah" max={100} />
        </ChartCard>
        <ChartCard title="Pengajar Terbaik" note="Instruktur & asisten dengan kehadiran tertinggi.">
          <BarChart items={topPengajarItems} label="Kehadiran pengajar" max={100} />
        </ChartCard>
      </section>

      {/* Grafik baris bawah: tren per pertemuan (full width) */}
      <section className="chart-grid chart-grid--full" aria-label="Tren kehadiran">
        <ChartCard
          className="chart-full"
          title="Tren Kehadiran per Pertemuan"
          note={`Perkembangan persentase kehadiran dari waktu ke waktu untuk prodi ${prodiNama}.`}
        >
          <MultiLineChart series={trendSeries} label="Tren kehadiran" max={100} />
        </ChartCard>
      </section>

      {/* Tabel ringkas per mata kuliah */}
      <section className="card-section" aria-labelledby="kaprodi-mk-table-title">
        <header className="card-head">
          <div>
            <h2 id="kaprodi-mk-table-title" className="card-title">Rekap per Mata Kuliah</h2>
            <p className="card-desc">Ringkasan kehadiran dikelompokkan per mata kuliah prodi {prodiNama}.</p>
          </div>
        </header>
        <div className="table-container">
          <table className="data-table" role="grid">
            <thead>
              <tr>
                <th scope="col">Mata Kuliah</th>
                <th scope="col" className="num">Kelas</th>
                <th scope="col" className="num">Pertemuan</th>
                <th scope="col" className="num">Total</th>
                <th scope="col" className="num">Hadir</th>
                <th scope="col">Tingkat</th>
              </tr>
            </thead>
            <tbody>
              {courses.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <div className="empty" style={{ padding: 22 }}>
                      <Icon name="book" size={24} />
                      <p className="empty-title">Belum ada mata kuliah</p>
                      <p className="empty-text">
                        Data kehadiran akan muncul setelah mata kuliah dan catatan absensi tersedia.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                courses.map((c) => {
                  const rate = c.hadirRate ?? (c.total ? Math.round((c.hadir / c.total) * 100) : 0);
                  const rateClass = rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor";
                  return (
                    <tr key={c.id}>
                      <td className="cell-primary">
                        <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{c.kode}</span>{" "}
                        {c.nama}
                      </td>
                      <td className="num">{c.kelasCount ?? c.classes?.length ?? 0}</td>
                      <td className="num">{c.pertemuanCount ?? 0}</td>
                      <td className="num">{c.total}</td>
                      <td className="num">{c.hadir}</td>
                      <td>
                        <span className={`rate-badge ${rateClass}`}>{rate}%</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel pengajar per mata kuliah */}
      <section className="card-section" aria-labelledby="kaprodi-pengajar-table-title">
        <header className="card-head">
          <div>
            <h2 id="kaprodi-pengajar-table-title" className="card-title">Rekap per Pengajar</h2>
            <p className="card-desc">
              Instruktur dan asisten dosen dikelompokkan per mata kuliah di prodi {prodiNama}.
            </p>
          </div>
        </header>
        <div className="pengajar-sections">
          <article className="prodi-block">
            <header className="prodi-header">
              <h3 className="prodi-title">{prodiNama}</h3>
              <span className="prodi-meta">{courses.length} mata kuliah</span>
            </header>
            <div className="course-list">
              {courses.length === 0 ? (
                <div className="empty" style={{ padding: 22 }}>
                  <Icon name="users" size={24} />
                  <p className="empty-title">Belum ada pengajar</p>
                  <p className="empty-text">
                    Data instruktur dan asisten dosen akan muncul di sini.
                  </p>
                </div>
              ) : (
                courses.map((c) => {
                  const rate = c.total ? Math.round((c.hadir / c.total) * 100) : 0;
                  const pengajar: Array<{ nama: string; peran: string }> = [];
                  if (c.instruktur) pengajar.push({ nama: c.instruktur.nama, peran: "Instruktur" });
                  for (const a of c.asisten) pengajar.push({ nama: a.nama, peran: "Asisten dosen" });
                  if (pengajar.length === 0) return null;
                  return (
                    <section key={c.id} className="course-block">
                      <header className="course-header">
                        <h4 className="course-title">
                          {c.kode} <span className="course-name">{c.nama}</span>
                        </h4>
                        <span
                          className={`rate-badge ${
                            rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor"
                          }`}
                        >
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
                                    <span
                                      className={`role-badge ${
                                        pg.peran === "Instruktur" ? "role-instruktur" : "role-asisten"
                                      }`}
                                    >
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
                })
              )}
            </div>
          </article>
        </div>
      </section>
    </>
  );
}
