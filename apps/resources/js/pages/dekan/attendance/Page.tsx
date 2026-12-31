"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import {
  loadDekanRecap,
  type DekanRecapData,
  fmtTanggal,
  hadirRate,
  PERAN_LABEL,
  STATUS_BADGE,
  STATUS_LABEL,
} from "@/lib/dekan-recap";

/** Halaman kehadiran Dekan: menampilkan data kehadiran instruktur dan asisten dosen dari seluruh prodi. */
export default function DekanAttendancePage() {
  const [me, setMe] = useState<any>(null);
  const [recap, setRecap] = useState<DekanRecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      if (!meRes.user) return;
      setMe(meRes.user);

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

  // Muat ulang saat periode berubah dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const summary = recap?.summary;
  const grandTotal = summary?.total || 0;
  const grandHadir = summary?.hadir || 0;
  const grandRate = summary ? hadirRate(summary.total, summary.hadir) : 0;

  // Kumpulkan semua instruktur dan asisten dari semua prodi
  const allPengajar = useMemo(() => {
    const map = new Map<string, { nama: string; peran: string; prodi: string; total: number; hadir: number }>();
    for (const p of recap?.prodis || []) {
      for (const c of p.courses) {
        if (c.instruktur) {
          const key = `instruktur-${c.instruktur.id}`;
          const existing = map.get(key);
          if (existing) {
            existing.total += c.total;
            existing.hadir += c.hadir;
          } else {
            map.set(key, {
              nama: c.instruktur.nama,
              peran: "Instruktur",
              prodi: p.nama,
              total: c.total,
              hadir: c.hadir,
            });
          }
        }
        for (const a of c.asisten) {
          const key = `asisten-${a.id}`;
          const existing = map.get(key);
          if (existing) {
            existing.total += c.total;
            existing.hadir += c.hadir;
          } else {
            map.set(key, {
              nama: a.nama,
              peran: "Asisten dosen",
              prodi: p.nama,
              total: c.total,
              hadir: c.hadir,
            });
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [recap]);

  const totalPengajar = allPengajar.length;
  const totalHadir = allPengajar.reduce((sum, p) => sum + p.hadir, 0);
  const totalRecords = allPengajar.reduce((sum, p) => sum + p.total, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Halaman Kehadiran Dekan
          </p>
          <h1 className="page-title">Rekap Kehadiran Instruktur & Asisten Dosen</h1>
          <p className="page-subtitle">
            Data kehadiran tim pengajar dari seluruh prodi. Periode: {summary ? "semua periode aktif" : "-"}.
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

      {!loading && !recap ? (
        <div className="card reveal reveal-2">
          <div className="empty" style={{ padding: 32 }}>
            <Icon name="attendance" size={32} />
            <p className="empty-title">Belum ada data kehadiran</p>
            <p className="empty-text">Tidak ada catatan absensi instruktur atau asisten dosen pada periode ini.</p>
          </div>
        </div>
      ) : recap ? (
        <>
          <div className="ops-strip reveal">
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="book" size={14} /> Prodi
              </span>
              <span className="ops-stat-value">{recap.prodis.length}</span>
              <span className="ops-stat-note">{recap.prodis.map((p) => p.nama).join(" · ")}</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="users" size={14} /> Tim Pengajar
              </span>
              <span className="ops-stat-value">{totalPengajar}</span>
              <span className="ops-stat-note">Instruktur & asisten dosen</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="attendance" size={14} /> Tingkat Kehadiran
              </span>
              <span className="ops-stat-value">{grandRate}%</span>
              <span className="ops-stat-note">{grandHadir} dari {grandTotal} catatan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="check" size={14} /> Total Pertemuan
              </span>
              <span className="ops-stat-value">{summary?.pertemuan ?? 0}</span>
              <span className="ops-stat-note">
                {summary?.siapInsentif ?? 0} siap insentif
              </span>
            </div>
          </div>

          <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Daftar Tim Pengajar</h2>
                <p className="card-note">
                  Instruktur dan asisten dosen dari seluruh prodi, diurutkan berdasarkan total catatan kehadiran.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 700 }}>
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Peran</th>
                    <th>Prodi</th>
                    <th>Total</th>
                    <th>Hadir</th>
                    <th>Tidak Hadir</th>
                    <th>Tingkat Kehadiran</th>
                  </tr>
                </thead>
                <tbody>
                  {allPengajar.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <div className="empty" style={{ padding: 24 }}>
                          <Icon name="users" size={24} />
                          <p className="empty-title">Belum ada data tim pengajar</p>
                          <p className="empty-text">Data akan muncul setelah ada catatan absensi.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    allPengajar.map((p) => {
                      const rate = hadirRate(p.total, p.hadir);
                      return (
                        <tr key={`${p.peran}-${p.nama}-${p.prodi}`}>
                          <td className="num" style={{ fontWeight: 600 }}>
                            {p.nama}
                          </td>
                          <td>
                            <span className={`badge ${p.peran === "Instruktur" ? "badge-info" : "badge-muted"}`}>
                              {p.peran}
                            </span>
                          </td>
                          <td>{p.prodi}</td>
                          <td className="num">{p.total}</td>
                          <td className="num">{p.hadir}</td>
                          <td className="num">{p.total - p.hadir}</td>
                          <td>
                            <span className={`badge ${rate >= 80 ? "badge-success" : rate >= 50 ? "badge-warning" : "badge-danger"}`}>
                              {rate}%
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Rekap per Prodi</h2>
                <p className="card-note">
                  Ringkasan kehadiran instrktur dan asisten dosen grouped per prodi.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 700 }}>
                <thead>
                  <tr>
                    <th>Prodi</th>
                    <th>Mata Kuliah</th>
                    <th>Kelas</th>
                    <th>Pertemuan</th>
                    <th>Total</th>
                    <th>Hadir</th>
                    <th>Tingkat Kehadiran</th>
                  </tr>
                </thead>
                <tbody>
                  {recap.prodis.map((p) => {
                    const rate = hadirRate(p.summary.total, p.summary.hadir);
                    return (
                      <tr key={p.id}>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {p.nama}
                        </td>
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

          {recap.prodis.length > 0 && (
            <div className="card reveal reveal-2" style={{ marginTop: 16 }}>
              <div className="card-head">
                <div>
                  <h2 className="card-title">Detail Mata Kuliah per Prodi</h2>
                  <p className="card-note">
                    Daftar mata kuliah dan tim pengajar per prodi dengan status kehadiran.
                  </p>
                </div>
              </div>
              {recap.prodis.map((p) => (
                <div key={p.id} style={{ marginBottom: 20 }}>
                  <h3 className="card-subtitle" style={{ marginBottom: 8 }}>
                    {p.nama} · {p.summary.mataKuliah} mata kuliah · {p.summary.kelas} kelas
                  </h3>
                  <div className="table-wrap">
                    <table className="table" style={{ minWidth: 700 }}>
                      <thead>
                        <tr>
                          <th>Kode</th>
                          <th>Nama Mata Kuliah</th>
                          <th>Kelas</th>
                          <th>Instruktur</th>
                          <th>Asisten</th>
                          <th>Pertemuan</th>
                          <th>Tingkat Kehadiran</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.courses.map((c) => (
                          <tr key={c.id}>
                            <td className="num" style={{ fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                              {c.kode}
                            </td>
                            <td>{c.nama}</td>
                            <td className="num">{c.kelasCount}</td>
                            <td>{c.instruktur?.nama || "-"}</td>
                            <td className="num">{c.asisten.length}</td>
                            <td className="num">{c.pertemuanCount}</td>
                            <td>
                              <span className={`badge ${c.hadirRate >= 80 ? "badge-success" : c.hadirRate >= 50 ? "badge-warning" : "badge-danger"}`}>
                                {c.hadirRate}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
