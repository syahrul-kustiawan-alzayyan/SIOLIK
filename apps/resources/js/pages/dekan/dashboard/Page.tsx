"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const STATUS_BOOKING: Record<string, string> = {
  DIAJUKAN: "Diajukan",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
  SELESAI: "Selesai",
};

function formatTanggal(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

type LabStat = { total: number; baik: number; perawatan: number; rusak: number };

/** Halaman Dasbor Dekan: ringkasan operasi laboratorium (jadwal, peminjaman, kendala, inventaris). */
export default function DekanDashboardPage() {
  const [loaded, setLoaded] = useState(false);
  const [stats, setStats] = useState({
    totalLabs: 0,
    totalSchedules: 0,
    pendingBookings: 0,
    openIssues: 0,
  });
  const [schedules, setSchedules] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const per = withPeriode({});
      const perQuery = new URLSearchParams(per as Record<string, string>).toString();
      const suffix = perQuery ? `&${perQuery}` : "";

      const [labList, allSchedules, pendingBookings, openIssues, inventoryList] = await Promise.all([
        api<any[]>("/labs").catch(() => []),
        api<any[]>(`/schedules?limit=500${suffix}`).catch(() => []),
        api<any[]>(`/bookings?status=DIAJUKAN&limit=500${suffix}`).catch(() => []),
        api<any[]>(`/issues?status=BARU&limit=500${suffix}`).catch(() => []),
        api<any[]>("/inventory").catch(() => []),
      ]);

      const safeLabs = Array.isArray(labList) ? labList : [];
      const safeSchedules = Array.isArray(allSchedules) ? allSchedules : [];
      const safeBookings = Array.isArray(pendingBookings) ? pendingBookings : [];
      const safeIssues = Array.isArray(openIssues) ? openIssues : [];
      const safeInventory = Array.isArray(inventoryList) ? inventoryList : [];

      setLabs(safeLabs);
      setInventory(safeInventory);
      setSchedules(safeSchedules.slice(0, 5));
      setBookings(safeBookings.slice(0, 5));
      setIssues(safeIssues.slice(0, 5));
      setStats({
        totalLabs: safeLabs.length,
        totalSchedules: safeSchedules.length,
        pendingBookings: safeBookings.length,
        openIssues: safeIssues.length,
      });
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat data dasbor.");
    } finally {
      setLoaded(true);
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

  const inventoryByLab: Record<string, LabStat> = {};
  for (const item of inventory) {
    const key = item.labId || "no-lab";
    if (!inventoryByLab[key]) {
      inventoryByLab[key] = { total: 0, baik: 0, perawatan: 0, rusak: 0 };
    }
    const row = inventoryByLab[key];
    row.total += 1;
    if (item.kondisi === "BAIK") row.baik += 1;
    else if (item.kondisi === "PERLU_PERAWATAN") row.perawatan += 1;
    else if (item.kondisi === "RUSAK") row.rusak += 1;
  }

  if (!loaded) {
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
            <div className="stat-value">{stats.totalLabs}</div>
            <div className="stat-label">Laboratorium</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.totalSchedules}</div>
            <div className="stat-label">Jadwal Aktif</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.pendingBookings}</div>
            <div className="stat-label">Peminjaman Menunggu</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.openIssues}</div>
            <div className="stat-label">Kendala Baru</div>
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
                      <td className="cell-primary">{s.course?.nama || s.mataKuliah || "-"}</td>
                      <td className="num">{s.kelas || "-"}</td>
                      <td>{s.lab?.nama || s.lab?.kode || "-"}</td>
                      <td className="num">{HARI[s.hari] ?? "-"}</td>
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
                      <td className="cell-primary">{b.peminjam?.nama || b.namaPeminjam || "-"}</td>
                      <td>{b.lab?.kode || b.lab?.nama || "-"}</td>
                      <td className="num">{formatTanggal(b.tanggal)}</td>
                      <td className="num">{b.jamMulai} - {b.jamSelesai}</td>
                      <td>{b.keperluan}</td>
                      <td>
                        <span className="rate-badge rate-warn">
                          {STATUS_BOOKING[b.status] || b.status}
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

      {/* Kendala & Inventaris */}
      <section className="dashboard-grid">
        <div className="card-section">
          <header className="card-head">
            <div>
              <h2 className="card-title">Kendala Terbaru</h2>
              <p className="card-desc">Tiket kendala laboratorium yang belum diverifikasi.</p>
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
                        <p className="empty-title">Tidak ada kendala baru</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  issues.map((i: any) => (
                    <tr key={i.id}>
                      <td className="cell-primary">{i.nomorTiket}</td>
                      <td>{i.lab?.kode || i.lab?.nama || "-"}</td>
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
                        <p className="empty-title">Tidak ada data laboratorium</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  labs.map((l: any) => {
                    const stat = inventoryByLab[l.id] || { total: 0, baik: 0, perawatan: 0, rusak: 0 };
                    return (
                      <tr key={l.id}>
                        <td className="cell-primary">{l.nama || l.kode}</td>
                        <td className="num">{stat.total}</td>
                        <td className="num">{stat.baik}</td>
                        <td className="num">{stat.perawatan}</td>
                        <td className="num">{stat.rusak}</td>
                        <td>
                          <span className={`rate-badge ${l.status === "AKTIF" ? "rate-good" : "rate-muted"}`}>
                            {l.status || "-"}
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
      </section>
    </>
  );
}
