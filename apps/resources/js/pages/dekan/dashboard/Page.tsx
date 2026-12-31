"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import { loadDekanRecap, type DekanRecapData, hadirRate } from "@/lib/dekan-recap";

export default function DekanDashboardPage() {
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
      setMsg(e?.message || "Tidak dapat memuat data.");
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
            <h1 className="page-title">Rekap Kehadiran</h1>
            <p className="page-subtitle">Sedang memuat ringkasan kehadiran...</p>
          </div>
        </header>
      </>
    );
  }

  const sc = recap.summary;
  const gt = sc.total || 0;
  const gh = sc.hadir || 0;
  const gr = gt ? Math.round((gh / gt) * 100) : 0;
  const gn = gt - gh;

  const tp = recap.prodis.reduce(
    (sum, p) => sum + p.courses.reduce((s2, c) => s2 + (c.instruktur ? 1 : 0) + c.asisten.length, 0),
    0
  );

  const prodiBarItems = recap.prodis.map((p) => {
    const rate = hadirRate(p.summary.total, p.summary.hadir);
    return {
      key: p.id,
      label: p.nama,
      value: rate,
      valueLabel: rate + "%",
      color: rate >= 80 ? "var(--ok)" : rate >= 50 ? "var(--signal)" : "var(--danger)",
    };
  });

  const lowCourseItems = recap.prodis
    .flatMap((p) => p.courses)
    .filter((c) => c.total > 0)
    .sort((a, b) => hadirRate(a.total, a.hadir) - hadirRate(b.total, b.hadir))
    .slice(0, 6)
    .map((c) => ({
      key: c.id,
      label: c.kode,
      value: hadirRate(c.total, c.hadir),
      valueLabel: hadirRate(c.total, c.hadir) + "%",
      color: "var(--danger)",
    }));

  const byPengajar = new Map<string, { nama: string; total: number; hadir: number }>();
  for (const p of recap.prodis) {
    for (const c of p.courses) {
      if (c.instruktur) {
        const m = byPengajar.get(c.instruktur.id) || { nama: c.instruktur.nama, total: 0, hadir: 0 };
        m.total += c.total;
        m.hadir += c.hadir;
        byPengajar.set(c.instruktur.id, m);
      }
      for (const a of c.asisten) {
        const m = byPengajar.get(a.nama) || { nama: a.nama, total: 0, hadir: 0 };
        m.total += c.total;
        m.hadir += c.hadir;
        byPengajar.set(a.nama, m);
      }
    }
  }

  const topPengajarItems = [...byPengajar.values()]
    .map((m) => {
      const rate = m.total ? Math.round((m.hadir / m.total) * 100) : 0;
      return {
        key: m.nama,
        label: m.nama,
        value: rate,
        valueLabel: rate + "%",
        color: rate >= 80 ? "var(--ok)" : "var(--signal)",
      };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Rekap Kehadiran</h1>
          <p className="page-subtitle">
            Seluruh prodi: {recap.prodis.length} prodi · {gr}% tingkat kehadiran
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

      <section className="stats-strip" aria-label="Statistik ringkas">
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{recap.prodis.length}</div>
            <div className="stat-label">Prodi</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{tp}</div>
            <div className="stat-label">Pengajar</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{gr}%</div>
            <div className="stat-label">Kehadiran</div>
            <div className="stat-detail">{gh} dari {gt}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{sc.pertemuan ?? 0}</div>
            <div className="stat-label">Pertemuan</div>
          </div>
        </div>
      </section>

      <section className="chart-grid" aria-label="Ringkasan visual kehadiran">
        <ChartCard title="Hadir vs Tidak Hadir" note="Persentase kehadiran keseluruhan semua prodi.">
          <DonutGauge segments={[
            { key: "HADIR", label: "Hadir", value: gh, color: "var(--ok)" },
            { key: "TIDAK_HADIR", label: "Tidak hadir", value: gn, color: "var(--danger)" },
          ]} label="Tingkat kehadiran" centerValue={String(gr)} centerLabel="hadir" />
        </ChartCard>
        <ChartCard title="Kehadiran per Prodi" note="Perbandingan tingkat kehadiran antar prodi.">
          <BarChart items={prodiBarItems} label="Kehadiran per prodi" max={100} />
        </ChartCard>
        <ChartCard title="Mata Kuliah Perlu Perhatian" note="Mata kuliah dengan tingkat kehadiran terendah.">
          <BarChart items={lowCourseItems} label="Kehadiran mata kuliah" max={100} />
        </ChartCard>
      </section>

      <section className="chart-grid" style={{ marginTop: 24 }}>
        <ChartCard className="chart-full" title="Pengajar Terbaik" note="Instruktur & asisten dengan kehadiran tertinggi.">
          <BarChart items={topPengajarItems} label="Kehadiran pengajar" max={100} />
        </ChartCard>
      </section>

      <section className="prodi-section" aria-labelledby="prodi-table-title">
        <header className="section-head">
          <h2 id="prodi-table-title" className="section-head-title">Rekap per Prodi</h2>
          <p className="section-head-desc">Ringkasan kehadiran dikelompokkan per program studi.</p>
        </header>
        <div className="prodi-table-wrapper">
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
                const rc = rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor";
                return (
                  <tr key={p.id}>
                    <td className="cell-primary">{p.nama}</td>
                    <td className="num">{p.summary.mataKuliah}</td>
                    <td className="num">{p.summary.kelas}</td>
                    <td className="num">{p.summary.pertemuan}</td>
                    <td className="num">{p.summary.total}</td>
                    <td className="num">{p.summary.hadir}</td>
                    <td>
                      <span className={`rate-badge ${rc}`}>{rate}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="prodi-section" aria-labelledby="pengajar-table-title">
        <header className="section-head">
          <h2 id="pengajar-table-title" className="section-head-title">Rekap per Pengajar</h2>
          <p className="section-head-desc">Instruktur dan asisten dosen dikelompokkan per program studi dan mata kuliah.</p>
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
                  const rc = rate >= 80 ? "rate-good" : rate >= 50 ? "rate-warn" : "rate-poor";
                  return (
                    <section key={c.id} className="course-block">
                      <header className="course-header">
                        <h4 className="course-header-title">{c.kode} <span className="course-name">{c.nama}</span></h4>
                        <span className={`course-rate-badge ${rc}`}>{rate}%</span>
                      </header>
                      <div className="course-table-wrapper">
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
                            {(c.instruktur ? [{ nama: c.instruktur.nama, peran: "Instruktur" }] : []).concat(
                              c.asisten.map((a) => ({ nama: a.nama, peran: "Asisten dosen" }))
                            ).map((pg) => {
                              const pr = c.total ? Math.round((c.hadir / c.total) * 100) : 0;
                              const prc = pr >= 80 ? "rate-good" : pr >= 50 ? "rate-warn" : "rate-poor";
                              return (
                                <tr key={`${pg.nama}-${pg.peran}`}>
                                  <td className="cell-primary">{pg.nama}</td>
                                  <td>
                                    <span className={`role-badge role-${pg.peran === "Instruktur" ? "instruktur" : "asisten"}`}>
                                      {pg.peran}
                                    </span>
                                  </td>
                                  <td className="num">{c.total}</td>
                                  <td className="num">{c.hadir}</td>
                                  <td className="num">{c.total - c.hadir}</td>
                                  <td>
                                    <span className={`rate-badge ${prc}`}>{pr}%</span>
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