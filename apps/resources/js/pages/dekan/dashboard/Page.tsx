"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";

/** Halaman Dasbor Dekan: ringkasan operasi laboratorium (jadwal, peminjaman, kendala, inventaris). */
export default function DekanDashboardPage() {
  const [stats, setStats] = useState<any>(null);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const [st, sc, bk, is, la] = await Promise.all([
        api<any>("/dashboard/stats").catch(() => null),
        api<any[]>("/schedules?status=AKTIF&limit=5").catch(() => []),
        api<any[]>("/bookings?status=DIAJUKAN&limit=5").catch(() => []),
        api<any[]>("/issues?status=BARU&limit=5").catch(() => []),
        api<any[]>("/labs").catch(() => []),
      ]);
      setStats(st);
      setSchedules(sc || []);
      setBookings(bk || []);
      setIssues(is || []);
      setLabs(la || []);
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat data dasbor.");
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

  if (!stats) {
    return (
      <>
        <header className="page-header">
          <div>
            <h1 className="page-title">Dasbor Dekan</h1>
            <p className="page-subtitle">Memuat ringkasan operasi laboratorium...</p>
          </div>
        </header>
      </>
    );
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Dasbor Dekan</h1>
          <p className="page-subtitle">
            Ringkasan operasional laboratorium: jadwal, peminjaman, kendala, dan inventaris.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/schedules" className="btn btn-secondary">
            <Icon name="calendar" size={16} /> Lihat Jadwal
          </Link>
          <Link href="/bookings" className="btn btn-secondary">
            <Icon name="booking" size={16} /> Lihat Peminjaman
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
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{stats.totalLabs ?? 0}</div>
            <div className="stat-label">Laboratorium</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.totalSchedules ?? 0}</div>
            <div className="stat-label">Jadwal Aktif</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.pendingBookings ?? 0}</div>
            <div className="stat-label">Peminjaman Menunggu</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.openIssues ?? 0}</div>
            <div className="stat-label">Kendala Terbuka</div>
          </div>
        </div>
      </section>

      {/* Ringkasan jadwal & peminjaman */}
      <section className="dashboard-grid">
        <div className="card-section">
          <header className="card-head">
            <div>
              <h2 className="card-title">Jadwal Aktif</h2>
              <p className="card-desc">Jadwal praktikum yang sedang berjalan.</p>
            </div>
            <Link href="/schedules" className="btn btn-sm btn-secondary">
              Lihat Semua <Icon name="chevron" size={13} />
            </Link>
          </header>
          <div className="table-wrap">
            <table className="data-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">Mata Kuliah</th>
                  <th scope="col">Kelas</th>
                  <th scope="col">Lab</th>
                  <th scope="col">Hari</th>
                  <th scope="col">Jam</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {schedules.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="calendar" size={24} />
                        <p className="empty-title">Tidak ada jadwal aktif</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  schedules.map((s: any) => (
                    <tr key={s.id}>
                      <td className="cell-primary">{s.mataKuliah}</td>
                      <td className="num">{s.kelas}</td>
                      <td>{s.labNama}</td>
                      <td className="num">{s.hari}</td>
                      <td className="num">{s.jamMulai} - {s.jamSelesai}</td>
                      <td>
                        <span className={`rate-badge ${s.status === "AKTIF" ? "rate-good" : "rate-muted"}`}>
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-section">
          <header className="card-head">
            <div>
              <h2 className="card-title">Peminjaman Menunggu</h2>
              <p className="card-desc">Permintaan peminjaman lab yang belum disetujui.</p>
            </div>
            <Link href="/bookings" className="btn btn-sm btn-secondary">
              Lihat Semua <Icon name="chevron" size={13} />
            </Link>
          </header>
          <div className="table-wrap">
            <table className="data-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">Peminjam</th>
                  <th scope="col">Lab</th>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Jam</th>
                  <th scope="col">Keperluan</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="booking" size={24} />
                        <p className="empty-title">Tidak ada peminjaman menunggu</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  bookings.map((b: any) => (
                    <tr key={b.id}>
                      <td className="cell-primary">{b.namaPeminjam}</td>
                      <td>{b.labNama}</td>
                      <td className="num">{b.tanggal}</td>
                      <td className="num">{b.jamMulai} - {b.jamSelesai}</td>
                      <td>{b.keperluan}</td>
                      <td>
                        <span className={`rate-badge rate-warn`}>{b.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Kendala & Inventaris */}
      <section className="dashboard-grid">
        <div className="card-section">
          <header className="card-head">
            <div>
              <h2 className="card-title">Kendala Terbaru</h2>
              <p className="card-desc">Tiket kendala laboratorium yang belum ditangani.</p>
            </div>
            <Link href="/issues" className="btn btn-sm btn-secondary">
              Lihat Semua <Icon name="chevron" size={13} />
            </Link>
          </header>
          <div className="table-wrap">
            <table className="data-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">Tiket</th>
                  <th scope="col">Lab</th>
                  <th scope="col">Kategori</th>
                  <th scope="col">Urgensi</th>
                  <th scope="col">Deskripsi</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {issues.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="issue" size={24} />
                        <p className="empty-title">Tidak ada kendala terbaru</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  issues.map((i: any) => (
                    <tr key={i.id}>
                      <td className="cell-primary">{i.nomorTiket}</td>
                      <td>{i.labNama}</td>
                      <td className="num">{i.kategori}</td>
                      <td>
                        <span className={`rate-badge ${i.urgensi === "TINGGI" ? "rate-poor" : i.urgensi === "SEDANG" ? "rate-warn" : "rate-good"}`}>
                          {i.urgensi}
                        </span>
                      </td>
                      <td>{i.deskripsi}</td>
                      <td>
                        <span className={`rate-badge ${i.status === "BARU" ? "rate-poor" : "rate-muted"}`}>
                          {i.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-section">
          <header className="card-head">
            <div>
              <h2 className="card-title">Inventaris Lab</h2>
              <p className="card-desc">Ringkasan kondisi inventaris per lab.</p>
            </div>
            <Link href="/inventory" className="btn btn-sm btn-secondary">
              Lihat Semua <Icon name="chevron" size={13} />
            </Link>
          </header>
          <div className="table-wrap">
            <table className="data-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">Lab</th>
                  <th scope="col">Total Item</th>
                  <th scope="col">Baik</th>
                  <th scope="col">Perlu Perawatan</th>
                  <th scope="col">Rusak</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {labs.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="inventory" size={24} />
                        <p className="empty-title">Tidak ada data inventaris</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  labs.map((l: any) => (
                    <tr key={l.id}>
                      <td className="cell-primary">{l.nama}</td>
                      <td className="num">{l.totalItems ?? 0}</td>
                      <td className="num">{l.baik ?? 0}</td>
                      <td className="num">{l.perluPerawatan ?? 0}</td>
                      <td className="num">{l.rusak ?? 0}</td>
                      <td>
                        <span className={`rate-badge ${l.rusak > 0 ? "rate-poor" : l.perluPerawatan > 0 ? "rate-warn" : "rate-good"}`}>
                          {l.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}