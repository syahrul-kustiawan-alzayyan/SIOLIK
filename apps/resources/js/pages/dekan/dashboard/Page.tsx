"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { MultiLineChart } from "@/components/charts/MultiLineChart";
import { StackedBar } from "@/components/charts/StackedBar";
import {
  ISSUE_STATUS_LABEL,
  URGENSI_LABEL,
  bookingSegments,
  inventoryRows,
  inventorySegments,
  issueStatusBars,
  monthlyActivity,
  scheduleByDayBars,
  scheduleByLabBars,
} from "@/lib/dekan-dashboard";

function formatTanggal(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function urgencyBadge(urgensi: string) {
  if (urgensi === "TINGGI") return "rate-poor";
  if (urgensi === "SEDANG") return "rate-warn";
  return "rate-good";
}

function issueStatusBadge(status: string) {
  if (status === "BARU") return "rate-poor";
  if (status === "DIVERIFIKASI" || status === "DALAM_PENANGANAN") return "rate-warn";
  if (status === "SELESAI") return "rate-good";
  return "rate-muted";
}

/** Halaman Dasbor Dekan: ringkasan operasional laboratorium dengan visualisasi data. */
export default function DekanDashboardPage() {
  const [loaded, setLoaded] = useState(false);
  const [labs, setLabs] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [updatedAt, setUpdatedAt] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const per = withPeriode({});
      const perQuery = new URLSearchParams(per as Record<string, string>).toString();
      const suffix = perQuery ? `&${perQuery}` : "";

      const [labList, scheduleList, bookingList, issueList, inventoryList] = await Promise.all([
        api<any[]>("/labs"),
        api<any[]>(`/schedules?limit=500${suffix}`),
        api<any[]>(`/bookings?limit=500${suffix}`),
        api<any[]>(`/issues?limit=500${suffix}`),
        api<any[]>("/inventory"),
      ]);

      setLabs(Array.isArray(labList) ? labList : []);
      setSchedules(Array.isArray(scheduleList) ? scheduleList : []);
      setBookings(Array.isArray(bookingList) ? bookingList : []);
      setIssues(Array.isArray(issueList) ? issueList : []);
      setInventory(Array.isArray(inventoryList) ? inventoryList : []);
      setUpdatedAt(
        new Date().toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        }),
      );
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

  const activeLabs = labs.filter((lab) => lab.status === "AKTIF").length;
  const pendingBookings = bookings.filter((booking) => booking.status === "DIAJUKAN");
  const approvedBookings = bookings.filter((booking) => booking.status === "DISETUJUI").length;
  const newIssues = issues.filter((issue) => issue.status === "BARU");
  const openIssues = issues.filter((issue) => !["SELESAI", "DITOLAK"].includes(issue.status));
  const highUrgencyIssues = openIssues.filter((issue) => issue.urgensi === "TINGGI").length;
  const goodInventory = inventory.filter((item) => item.kondisi === "BAIK").length;
  const goodRate = inventory.length ? Math.round((goodInventory / inventory.length) * 100) : 0;
  const usedLabs = new Set(
    schedules.map((schedule) => schedule.labId || schedule.lab?.id).filter(Boolean),
  ).size;

  const inventorySegs = inventorySegments(inventory);
  const bookingSegs = bookingSegments(bookings);
  const issueBars = issueStatusBars(issues);
  const scheduleDayBars = scheduleByDayBars(schedules);
  const scheduleLabBars = scheduleByLabBars(schedules);
  const assetRows = inventoryRows(labs, inventory);
  const activity = monthlyActivity(bookings, issues);
  const recentBookings = pendingBookings.slice(0, 5);
  const recentIssues = [...issues]
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, 5);

  const inventoryLegend = inventorySegs.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));
  const bookingLegend = bookingSegs.map((segment) => ({
    label: segment.label,
    value: segment.value,
    color: segment.color,
  }));

  if (!loaded) {
    return (
      <>
        <header className="page-header">
          <div>
            <p className="hero-eyebrow">Ringkasan Operasional</p>
            <h1 className="page-title">Dasbor Dekan</h1>
          </div>
        </header>
        <div className="dekan-kpi-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((item) => (
            <div className="dekan-kpi" key={item}>
              <div className="skeleton" style={{ width: "45%", height: 14 }} />
              <div className="skeleton" style={{ width: "35%", height: 30, marginTop: 18 }} />
              <div className="skeleton" style={{ width: "65%", height: 12, marginTop: 12 }} />
            </div>
          ))}
        </div>
        <div className="dekan-chart-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((item) => (
            <section className="chart-card" key={item}>
              <div className="skeleton" style={{ width: "45%", height: 18 }} />
              <div className="skeleton" style={{ width: "75%", height: 130, margin: "18px 0" }} />
              <div className="skeleton" style={{ width: "60%", height: 12 }} />
            </section>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <header className="dekan-hero">
        <div className="dekan-hero-copy">
          <p className="dekan-hero-eyebrow">Ringkasan Operasional</p>
          <h1 className="dekan-hero-title">Dasbor Dekan</h1>
          <p className="dekan-hero-desc">
            Pantau jadwal praktikum, peminjaman, kendala, dan kondisi inventaris laboratorium
            dalam satu tampilan.
          </p>
          <ul className="dekan-hero-meta">
            <li>
              <Icon name="lab" size={14} /> {labs.length} laboratorium terdaftar
            </li>
            <li>
              <Icon name="calendar" size={14} /> {schedules.length} jadwal aktif
            </li>
            {updatedAt && (
              <li>
                <Icon name="clock" size={14} /> Diperbarui {updatedAt} WIB
              </li>
            )}
          </ul>
        </div>
        <div className="dekan-hero-actions">
          <Link href="/schedules" className="btn">
            <Icon name="calendar" size={16} /> Lihat Jadwal
          </Link>
          <Link href="/bookings" className="btn">
            <Icon name="booking" size={16} /> Lihat Peminjaman
          </Link>
          <Link href="/inventory" className="btn">
            <Icon name="inventory" size={16} /> Inventaris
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

      <section className="dekan-kpi-grid" aria-label="Indikator utama">
        <Link href="/labs" className="dekan-kpi">
          <div className="dekan-kpi-top">
            <span className="dekan-kpi-icon" aria-hidden="true">
              <Icon name="lab" size={18} />
            </span>
            <span className="dekan-kpi-tag">Lab</span>
          </div>
          <strong className="dekan-kpi-value">{labs.length}</strong>
          <span className="dekan-kpi-label">Laboratorium</span>
          <span className="dekan-kpi-note">{activeLabs} berstatus aktif</span>
        </Link>

        <Link href="/schedules" className="dekan-kpi">
          <div className="dekan-kpi-top">
            <span className="dekan-kpi-icon" aria-hidden="true">
              <Icon name="calendar" size={18} />
            </span>
            <span className="dekan-kpi-tag">Jadwal</span>
          </div>
          <strong className="dekan-kpi-value">{schedules.length}</strong>
          <span className="dekan-kpi-label">Jadwal Praktikum</span>
          <span className="dekan-kpi-note">Tersebar di {usedLabs} laboratorium</span>
        </Link>

        <Link
          href="/bookings?status=DIAJUKAN"
          className={`dekan-kpi ${pendingBookings.length > 0 ? "is-warn" : ""}`}
        >
          <div className="dekan-kpi-top">
            <span className="dekan-kpi-icon" aria-hidden="true">
              <Icon name="booking" size={18} />
            </span>
            <span className="dekan-kpi-tag">Peminjaman</span>
          </div>
          <strong className="dekan-kpi-value">{pendingBookings.length}</strong>
          <span className="dekan-kpi-label">Menunggu Persetujuan</span>
          <span className="dekan-kpi-note">{approvedBookings} peminjaman disetujui</span>
        </Link>

        <Link href="/issues" className={`dekan-kpi ${newIssues.length > 0 ? "is-danger" : ""}`}>
          <div className="dekan-kpi-top">
            <span className="dekan-kpi-icon" aria-hidden="true">
              <Icon name="issue" size={18} />
            </span>
            <span className="dekan-kpi-tag">Kendala</span>
          </div>
          <strong className="dekan-kpi-value">{newIssues.length}</strong>
          <span className="dekan-kpi-label">Tiket Baru</span>
          <span className="dekan-kpi-note">
            {openIssues.length} tiket terbuka, {highUrgencyIssues} urgensi tinggi
          </span>
        </Link>
      </section>

      <section className="dekan-section" aria-labelledby="dekan-chart-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Visualisasi Data</p>
            <h2 id="dekan-chart-title" className="dekan-section-title">
              Peta Operasional Laboratorium
            </h2>
          </div>
          <span className="dekan-section-note">
            Ringkasan kondisi aset, peminjaman, kendala, dan sebaran jadwal.
          </span>
        </div>

        <div className="dekan-chart-grid">
          <ChartCard
            title="Kondisi Inventaris"
            note="Komposisi kondisi seluruh aset laboratorium."
            legend={inventoryLegend}
          >
            <DonutGauge
              segments={inventorySegs}
              label="Kondisi inventaris"
              centerValue={String(inventory.length)}
              centerLabel="aset"
            />
          </ChartCard>

          <ChartCard
            title="Status Peminjaman"
            note="Sebaran status pengajuan peminjaman lab."
            legend={bookingLegend}
          >
            <DonutGauge
              segments={bookingSegs}
              label="Status peminjaman"
              centerValue={String(bookings.length)}
              centerLabel="total"
            />
          </ChartCard>

          <ChartCard title="Jadwal per Hari" note="Jumlah jadwal praktikum aktif setiap hari.">
            <BarChart items={scheduleDayBars} label="Jadwal praktikum per hari" />
          </ChartCard>

          <ChartCard title="Kendala per Status" note="Distribusi tiket kendala laboratorium.">
            <BarChart items={issueBars} label="Kendala per status" />
          </ChartCard>
        </div>

        <div className="dekan-chart-split">
          <ChartCard
            title="Kondisi Aset per Lab"
            note="Komposisi kondisi inventaris pada tiap laboratorium."
            legend={[
              { label: "Baik", color: "var(--ok)" },
              { label: "Perlu perawatan", color: "var(--signal)" },
              { label: "Rusak", color: "var(--danger)" },
              { label: "Dihapuskan", color: "var(--chart-muted)" },
            ]}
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
      </section>

      <section className="dekan-section" aria-labelledby="dekan-followup-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Tindak Lanjut</p>
            <h2 id="dekan-followup-title" className="dekan-section-title">
              Antrian Perlu Perhatian
            </h2>
          </div>
          <span className="dekan-section-note">Data terbaru yang menunggu proses lanjutan.</span>
        </div>

        <div className="dekan-table-grid">
          <article className="dekan-table-card">
            <header className="card-head">
              <div>
                <h3 className="card-title">Peminjaman Menunggu</h3>
                <p className="card-desc">Pengajuan peminjaman yang belum diputuskan.</p>
              </div>
              <Link href="/bookings?status=DIAJUKAN" className="btn btn-sm btn-secondary">
                Lihat Semua <Icon name="chevron" size={13} />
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
                  {recentBookings.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <div className="empty" style={{ padding: 22 }}>
                          <Icon name="booking" size={24} />
                          <p className="empty-title">Tidak ada peminjaman menunggu</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    recentBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td className="cell-primary">{booking.peminjam?.nama || "-"}</td>
                        <td>{booking.lab?.kode || booking.lab?.nama || "-"}</td>
                        <td className="num">
                          {formatTanggal(booking.tanggal)}
                          <br />
                          {booking.jamMulai} - {booking.jamSelesai}
                        </td>
                        <td className="dekan-col-clip" title={booking.keperluan || ""}>
                          {booking.keperluan || "-"}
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
                <h3 className="card-title">Kendala Terbaru</h3>
                <p className="card-desc">Tiket kendala terbaru dari seluruh laboratorium.</p>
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
                    <th scope="col">Urgensi</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentIssues.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <div className="empty" style={{ padding: 22 }}>
                          <Icon name="issue" size={24} />
                          <p className="empty-title">Belum ada tiket kendala</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    recentIssues.map((issue) => (
                      <tr key={issue.id}>
                        <td className="cell-primary">
                          {issue.nomorTiket}
                          <br />
                          <span className="dekan-row-sub">
                            {issue.kategori} · {formatTanggal(issue.createdAt)}
                          </span>
                        </td>
                        <td>{issue.lab?.kode || issue.lab?.nama || "-"}</td>
                        <td>
                          <span className={`rate-badge ${urgencyBadge(issue.urgensi)}`}>
                            {URGENSI_LABEL[issue.urgensi] || issue.urgensi}
                          </span>
                        </td>
                        <td>
                          <span className={`rate-badge ${issueStatusBadge(issue.status)}`}>
                            {ISSUE_STATUS_LABEL[issue.status] || issue.status}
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

      <section className="dekan-section" aria-labelledby="dekan-inventory-title">
        <div className="dekan-section-head">
          <div>
            <p className="dekan-section-kicker">Aset Laboratorium</p>
            <h2 id="dekan-inventory-title" className="dekan-section-title">
              Ringkasan Inventaris
            </h2>
          </div>
          <span className="dekan-section-note">
            {inventory.length} aset tercatat, {goodRate}% dalam kondisi baik.
          </span>
        </div>

        <div className="dekan-inventory-summary">
          <div className="dekan-inventory-stat">
            <span className="dekan-inventory-icon is-ok" aria-hidden="true">
              <Icon name="check" size={18} />
            </span>
            <div>
              <strong>{goodInventory}</strong>
              <span>Aset kondisi baik</span>
            </div>
          </div>
          <div className="dekan-inventory-stat">
            <span className="dekan-inventory-icon is-warn" aria-hidden="true">
              <Icon name="alert" size={18} />
            </span>
            <div>
              <strong>
                {inventory.filter((item) => item.kondisi === "PERLU_PERAWATAN").length}
              </strong>
              <span>Perlu perawatan</span>
            </div>
          </div>
          <div className="dekan-inventory-stat">
            <span className="dekan-inventory-icon is-danger" aria-hidden="true">
              <Icon name="issue" size={18} />
            </span>
            <div>
              <strong>{inventory.filter((item) => item.kondisi === "RUSAK").length}</strong>
              <span>Aset rusak</span>
            </div>
          </div>
          <Link href="/inventory" className="btn btn-secondary dekan-inventory-link">
            <Icon name="inventory" size={16} /> Buka Inventaris
          </Link>
        </div>

        <div className="dekan-table-card" style={{ marginTop: 16 }}>
          <div className="table-wrap">
            <table className="data-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">Laboratorium</th>
                  <th scope="col" className="num">Total Aset</th>
                  <th scope="col" className="num">Baik</th>
                  <th scope="col" className="num">Perlu Perawatan</th>
                  <th scope="col" className="num">Rusak</th>
                  <th scope="col" className="num">Dihapuskan</th>
                </tr>
              </thead>
              <tbody>
                {labs.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="inventory" size={24} />
                        <p className="empty-title">Belum ada data laboratorium</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  labs.map((lab) => {
                    const items = inventory.filter((item) => item.labId === lab.id);
                    const count = (kondisi: string) =>
                      items.filter((item) => item.kondisi === kondisi).length;
                    return (
                      <tr key={lab.id}>
                        <td className="cell-primary">
                          {lab.kode} · {lab.nama}
                          <span className={`rate-badge ${lab.status === "AKTIF" ? "rate-good" : "rate-muted"}`} style={{ marginLeft: 8 }}>
                            {lab.status || "-"}
                          </span>
                        </td>
                        <td className="num">{items.length}</td>
                        <td className="num">{count("BAIK")}</td>
                        <td className="num">{count("PERLU_PERAWATAN")}</td>
                        <td className="num">{count("RUSAK")}</td>
                        <td className="num">{count("DIHAPUSKAN")}</td>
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
