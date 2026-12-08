"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { useConfirm } from "@/components/Modal";

const SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const SEVERITY_LABEL: Record<string, string> = {
  LOW: "Rendah",
  MEDIUM: "Sedang",
  HIGH: "Tinggi",
  CRITICAL: "Kritis",
};
const SEVERITY_BADGE: Record<string, string> = {
  LOW: "badge-muted",
  MEDIUM: "badge-info",
  HIGH: "badge-warning",
  CRITICAL: "badge-danger",
};
const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open",
  IN_PROGRESS: "Diproses",
  RESOLVED: "Selesai",
  CLOSED: "Ditutup",
};
const STATUS_BADGE: Record<string, string> = {
  OPEN: "badge-warning",
  IN_PROGRESS: "badge-info",
  RESOLVED: "badge-success",
  CLOSED: "badge-muted",
};

const EMPTY_REPORT = { title: "", description: "", severity: "MEDIUM", page: "", errorMessage: "", stackTrace: "" };

function fmtDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export default function BugsPage() {
  const [bugs, setBugs] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(EMPTY_REPORT);
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isAdmin = me?.role === "ADMIN_SYSTEM";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, s, m] = await Promise.all([
        api<any[]>("/system-bugs"),
        api<any>("/system-bugs/stats"),
        api<{ user: any }>("/auth/me"),
      ]);
      setBugs(b);
      setStats(s);
      setMe(m.user);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bugs.filter((b) => {
      if (filterStatus && b.status !== filterStatus) return false;
      if (filterSeverity && b.severity !== filterSeverity) return false;
      if (!q) return true;
      return (
        b.title?.toLowerCase().includes(q) ||
        b.description?.toLowerCase().includes(q) ||
        b.errorMessage?.toLowerCase().includes(q) ||
        b.page?.toLowerCase().includes(q) ||
        b.reporter?.nama?.toLowerCase().includes(q)
      );
    });
  }, [bugs, search, filterStatus, filterSeverity]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of bugs) map[b.status] = (map[b.status] || 0) + 1;
    return map;
  }, [bugs]);

  const criticalCount = bugs.filter((b) => b.severity === "CRITICAL" && b.status !== "RESOLVED" && b.status !== "CLOSED").length;
  const openCount = bugs.filter((b) => b.status === "OPEN").length;

  async function reportBug(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);
    try {
      await api("/system-bugs", { method: "POST", body: form });
      setMsg({ type: "success", text: "Laporan bug telah dikirim." });
      setForm(EMPTY_REPORT);
      setShowForm(false);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function updateBugStatus(id: string, status: string) {
    setUpdatingId(id);
    try {
      await api(`/system-bugs/${id}/status`, { method: "PATCH", body: { status } });
      setMsg({ type: "success", text: `Status bug diubah menjadi ${STATUS_LABEL[status] || status}.` });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setUpdatingId(null);
    }
  }

  async function resolveBug(id: string, note: string) {
    setUpdatingId(id);
    try {
      await api(`/system-bugs/${id}/resolve`, { method: "PATCH", body: { note } });
      setMsg({ type: "success", text: "Bug ditandai selesai." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setUpdatingId(null);
    }
  }

  async function deleteBug(id: string) {
    const ok = await confirm({
      title: "Hapus laporan bug",
      message: "Hapus laporan bug ini? Tindakan tidak dapat dibatalkan.",
      confirmLabel: "Hapus laporan",
    });
    if (!ok) return;
    try {
      await api(`/system-bugs/${id}`, { method: "DELETE" });
      setMsg({ type: "success", text: "Laporan bug dihapus." });
      if (openId === id) setOpenId(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pantau Bug Sistem</h1>
          <p className="page-subtitle">
            Catatan laporan error dan gangguan sistem. Hanya admin sistem yang dapat mengelola status bug.
          </p>
        </div>
        <div className="page-actions">
          {isAdmin && (
            <button className="btn btn-secondary" onClick={load}>
              <Icon name="refresh" size={16} /> Muat ulang
            </button>
          )}
          <button className="btn" onClick={() => setShowForm((v) => !v)}>
            <Icon name={showForm ? "close" : "plus"} size={16} /> {showForm ? "Tutup laporan" : "Laporkan bug"}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="ops-strip reveal">
        <div className={`ops-stat ${openCount > 0 ? "is-alert" : ""}`}>
          <span className="ops-stat-label"><Icon name="alert" size={14} /> Bug terbuka</span>
          <span className="ops-stat-value">{openCount}</span>
          <span className="ops-stat-note">belum ditangani</span>
        </div>
        <div className={`ops-stat ${criticalCount > 0 ? "is-danger" : ""}`}>
          <span className="ops-stat-label"><Icon name="shield" size={14} /> Kritis terbuka</span>
          <span className="ops-stat-value">{criticalCount}</span>
          <span className="ops-stat-note">perlu penanganan segera</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="clock" size={14} /> Diproses</span>
          <span className="ops-stat-value">{counts.IN_PROGRESS || 0}</span>
          <span className="ops-stat-note">sedang ditangani</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label"><Icon name="check" size={14} /> Selesai</span>
          <span className="ops-stat-value">{counts.RESOLVED || 0}</span>
          <span className="ops-stat-note">telah diperbaiki</span>
        </div>
      </div>

      {showForm && (
        <div className="card reveal" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Laporkan bug baru</h2>
              <p className="card-note">Jelaskan gangguan atau error yang Anda alami agar tim pengembang dapat memperbaikinya.</p>
            </div>
          </div>
          <form onSubmit={reportBug} className="form-grid">
            <div className="form-row">
              <div className="field">
                <label htmlFor="b-title">Judul singkat</label>
                <input
                  id="b-title" className="input"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Contoh: Halaman jadwal tidak dapat dimuat"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="b-severity">Tingkat keparahan</label>
                <select
                  id="b-severity" className="input"
                  value={form.severity}
                  onChange={(e) => setForm({ ...form, severity: e.target.value })}
                >
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="b-page">Halaman / fitur tempat bug terjadi</label>
              <input
                id="b-page" className="input"
                value={form.page}
                onChange={(e) => setForm({ ...form, page: e.target.value })}
                placeholder="Contoh: /bookings, /issues, /dashboard"
              />
            </div>
            <div className="field">
              <label htmlFor="b-deskripsi">Deskripsi bug</label>
              <textarea
                id="b-deskripsi" rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Apa yang Anda lakukan, apa yang terjadi, dan apa yang Anda harapkan."
                required
              />
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="b-error">Pesan error (opsional)</label>
                <input
                  id="b-error" className="input"
                  value={form.errorMessage}
                  onChange={(e) => setForm({ ...form, errorMessage: e.target.value })}
                  placeholder="Pesan error dari konsol browser"
                />
              </div>
              <div className="field">
                <label htmlFor="b-nama">Nama Anda (opsional)</label>
                <input
                  id="b-nama" className="input"
                  value={form.reportedByName}
                  onChange={(e) => setForm({ ...form, reportedByName: e.target.value })}
                  placeholder="Nama untuk kontak follow-up"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="b-stack">Stack trace (opsional)</label>
              <textarea
                id="b-stack" rows={3}
                value={form.stackTrace}
                onChange={(e) => setForm({ ...form, stackTrace: e.target.value })}
                placeholder="Salin stack trace dari error console bila ada"
              />
            </div>
            <div>
              <button className="btn" type="submit" disabled={submitting}>
                <Icon name="report" size={15} /> {submitting ? "Mengirim…" : "Kirim laporan"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card" style={{ padding: "14px 16px", marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "1 1 260px", minWidth: 200 }}>
            <label htmlFor="b-search">Cari</label>
            <div style={{ position: "relative" }}>
              <input id="b-search" className="input" placeholder="Judul, deskripsi, pesan error…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32 }} />
              <span style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-soft)" }}><Icon name="search" size={15} /></span>
            </div>
          </div>
          <div className="field" style={{ minWidth: 170 }}>
            <label htmlFor="b-filter-status">Status</label>
            <select id="b-filter-status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Semua status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: 170 }}>
            <label htmlFor="b-filter-severity">Keparahan</label>
            <select id="b-filter-severity" value={filterSeverity} onChange={(e) => setFilterSeverity(e.target.value)}>
              <option value="">Semua tingkat</option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <span className="badge badge-plain" style={{ marginBottom: 8 }}>{visible.length} laporan</span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Judul</th>
              <th>Keparahan</th>
              <th>Status</th>
              <th>Halaman</th>
              <th>Pelapor</th>
              <th>Waktu</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7}><div className="skeleton" style={{ height: 32 }} /></td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={7}><div className="empty"><Icon name="shield" size={24} /><p className="empty-title">Belum ada laporan bug</p><p className="empty-text">Laporkan bug pertama kali melalui formulir di atas.</p></div></td></tr>
            ) : (
              visible.map((b) => {
                const open = openId === b.id;
                return (
                  <Fragment key={b.id}>
                    <tr>
                      <td style={{ fontWeight: 500, maxWidth: 260 }}>{b.title}</td>
                      <td><span className={`badge ${SEVERITY_BADGE[b.severity] || "badge-muted"}`}>{SEVERITY_LABEL[b.severity]}</span></td>
                      <td><span className={`badge ${STATUS_BADGE[b.status] || "badge-muted"}`}>{STATUS_LABEL[b.status]}</span></td>
                      <td className="num" style={{ fontSize: 13.5 }}>{b.page || "-"}</td>
                      <td style={{ fontSize: 14 }}>{b.reportedByName || b.reporter?.nama || "Anonim"}</td>
                      <td className="num" style={{ fontSize: 13.5 }}>{fmtDateTime(b.createdAt)}</td>
                      <td>
                        <div className="table-actions">
                          <button className="btn btn-ghost btn-sm" onClick={() => setOpenId(open ? null : b.id)} aria-expanded={open}>
                            {open ? "Tutup" : "Detail"}
                          </button>
                          {isAdmin && (
                            <>
                              <button className="btn btn-secondary btn-sm" onClick={() => updateBugStatus(b.id, "IN_PROGRESS")} disabled={b.status !== "OPEN" || updatingId === b.id}>Mulai proses</button>
                              <button className="btn btn-secondary btn-sm" onClick={() => updateBugStatus(b.id, "RESOLVED")} disabled={b.status === "RESOLVED" || b.status === "CLOSED" || updatingId === b.id}>Tandai selesai</button>
                              <button className="btn btn-danger btn-sm" onClick={() => deleteBug(b.id)} disabled={updatingId === b.id}>Hapus</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr key={`${b.id}-detail`}><td colSpan={7} style={{ background: "var(--surface-2)" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                          <div>
                            <div className="stat-label">Deskripsi</div>
                            <pre style={{ margin: 0, fontSize: 13.5, background: "var(--surface-2)", padding: 8, borderRadius: 5, maxHeight: 160, overflow: "auto" }}>{b.description}</pre>
                          </div>
                          <div>
                            <div className="stat-label">Pesan error</div>
                            <pre style={{ margin: 0, fontSize: 13.5, background: "var(--surface-2)", padding: 8, borderRadius: 5, maxHeight: 160, overflow: "auto" }}>{b.errorMessage || "-"}</pre>
                          </div>
                          <div>
                            <div className="stat-label">Stack trace</div>
                            <pre style={{ margin: 0, fontSize: 12.5, background: "var(--surface-2)", padding: 8, borderRadius: 5, maxHeight: 220, overflow: "auto" }}>{b.stackTrace || "-"}</pre>
                          </div>
                          <div>
                            <div className="stat-label">Pelapor</div>
                            <div style={{ fontSize: 14 }}>{b.reportedByName || b.reporter?.nama || "Anonim"}</div>
                            <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>{b.reporter?.email || "-"} · {b.reporter?.role || "-"}</div>
                          </div>
                          {isAdmin && b.resolutionNote && (
                            <div>
                              <div className="stat-label">Catatan resolusi</div>
                              <pre style={{ margin: 0, fontSize: 13.5, background: "var(--surface-2)", padding: 8, borderRadius: 5, maxHeight: 160, overflow: "auto" }}>{b.resolutionNote}</pre>
                              <div style={{ marginTop: 8, fontSize: 13, color: "var(--ink-soft)" }}>
                                Diselesaikan oleh {b.resolver?.nama || "-"} pada {fmtDateTime(b.resolvedAt)}
                              </div>
                            </div>
                          )}
                          {isAdmin && b.status === "OPEN" && (
                            <div style={{ paddingTop: 10 }}>
                              <div className="stat-label">Tindakan cepat</div>
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                <button className="btn btn-sm" onClick={() => updateBugStatus(b.id, "IN_PROGRESS")}>Mulai proses</button>
                                <button className="btn btn-secondary btn-sm" onClick={() => setOpenId(null)}>Tutup detail</button>
                              </div>
                            </div>
                          )}
                          {isAdmin && (b.status === "IN_PROGRESS" || b.status === "OPEN") && (
                            <div style={{ paddingTop: 10, borderTop: "1px solid var(--surface-2)", marginTop: 8 }}>
                              <div className="stat-label">Tandai selesai</div>
                              <textarea className="input" rows={2} placeholder="Catatan tentang perbaikan yang dilakukan" />
                              <button className="btn btn-sm" style={{ marginTop: 6 }}>Simpan resolusi</button>
                            </div>
                          )}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {confirmDialog}
    </>
  );
}
