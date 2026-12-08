"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { downloadCsv } from "@/lib/export";
import { roleLabel } from "@/lib/roles";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";

type ProdiRef = { id: string; kode: string; nama: string };

type CourseRef = {
  id: string;
  kode: string;
  nama: string;
  sks: number;
  semester: number;
  status: string;
  prodiId: string | null;
  prodi: ProdiRef | null;
  periode: { id: string; nama: string } | null;
};

type DosenRow = {
  id: string;
  nama: string;
  email: string;
  nim: string | null;
  role: string;
  subRoles: string[];
  status: string;
  prodiId: string | null;
  prodi: ProdiRef | null;
  prodiList: ProdiRef[];
  mataKuliahDosen: CourseRef[];
};

type DosenResponse = {
  items: DosenRow[];
  scope: { prodi: ProdiRef | null };
};

const ROLE_BADGE: Record<string, string> = {
  KAPRODI: "badge-info",
  DEKAN: "badge-info",
  LEADER: "badge-success",
  ADMIN_SYSTEM: "badge-danger",
  COORDINATOR: "badge-info",
};

function initials(name?: string) {
  if (!name) return "?";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/**
 * Satu dosen hanya menampilkan satu prodi. Bila dosen mengampu lebih dari
 * satu prodi, prodi yang sedang aktif (filter admin atau lingkup kaprodi)
 * diprioritaskan agar konteks daftar tetap konsisten.
 */
function pickProdi(d: DosenRow, preferredId?: string | null) {
  if (d.prodiList.length === 0) return null;
  if (preferredId) {
    const match = d.prodiList.find((p) => p.id === preferredId);
    if (match) return match;
  }
  return d.prodiList[0];
}

export default function DosenPage() {
  const [dosen, setDosen] = useState<DosenRow[]>([]);
  const [scopeProdi, setScopeProdi] = useState<ProdiRef | null>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filterProdi, setFilterProdi] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [detail, setDetail] = useState<DosenRow | null>(null);

  const isKaprodi = me?.role === "KAPRODI";
  const isDekan = me?.role === "DEKAN";
  const preferredProdiId = isKaprodi ? scopeProdi?.id : filterProdi || null;

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const [meRes, data] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<DosenResponse>("/users/dosen"),
      ]);
      setMe(meRes.user);
      setDosen(Array.isArray(data?.items) ? data.items : []);
      setScopeProdi(data?.scope?.prodi || null);
    } catch (e: any) {
      setMsg({ type: "danger", text: e?.message || "Tidak dapat memuat data dosen." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const prodiOptions = useMemo(() => {
    const map = new Map<string, ProdiRef>();
    for (const d of dosen) {
      for (const p of d.prodiList) map.set(p.id, p);
    }
    return [...map.values()].sort((a, b) => a.nama.localeCompare(b.nama));
  }, [dosen]);

  const stats = useMemo(() => {
    const prodiSet = new Set<string>();
    const courseSet = new Set<string>();
    for (const d of dosen) {
      for (const p of d.prodiList) prodiSet.add(p.id);
      for (const c of d.mataKuliahDosen) courseSet.add(c.id);
    }
    return {
      total: dosen.length,
      aktif: dosen.filter((d) => d.status === "ACTIVE").length,
      prodi: prodiSet.size,
      mataKuliah: courseSet.size,
    };
  }, [dosen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dosen.filter((d) => {
      if (filterStatus && d.status !== filterStatus) return false;
      if (filterProdi && !d.prodiList.some((p) => p.id === filterProdi)) return false;
      if (!q) return true;
      const haystack = [
        d.nama,
        d.email,
        ...d.prodiList.map((p) => `${p.kode} ${p.nama}`),
        ...d.mataKuliahDosen.flatMap((c) => [c.kode, c.nama]),
      ];
      return haystack.some((value) => String(value || "").toLowerCase().includes(q));
    });
  }, [dosen, search, filterProdi, filterStatus]);

  function exportData() {
    if (filtered.length === 0) return;
    const rows: Record<string, any>[] = [];
    for (const d of filtered) {
      const base = {
        Nama: d.nama,
        Email: d.email,
        Peran: roleLabel(d.role),
        Prodi: d.prodiList.map((p) => p.nama).join("; "),
        Status: d.status === "ACTIVE" ? "Aktif" : "Nonaktif",
      };
      if (d.mataKuliahDosen.length === 0) {
        rows.push({ ...base, "Mata Kuliah": "", "Kode MK": "", SKS: "", Semester: "" });
        continue;
      }
      for (const c of d.mataKuliahDosen) {
        rows.push({
          ...base,
          "Mata Kuliah": c.nama,
          "Kode MK": c.kode,
          SKS: c.sks,
          Semester: c.semester,
        });
      }
    }
    downloadCsv("dosen-lab.csv", rows);
    setMsg({ type: "success", text: `${filtered.length} dosen diekspor ke CSV.` });
  }

  const detailProdi = detail ? pickProdi(detail, preferredProdiId) : null;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Manajemen data · Sumber daya manusia
          </p>
          <h1 className="page-title">Dosen</h1>
          <p className="page-subtitle">
            {isDekan
              ? "Pantau daftar dosen dan beban mengajar di seluruh program studi (baca-saja)."
              : "Daftar dosen beserta prodi dan mata kuliah yang diampu, lengkap dengan status akun."}
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportData}
            disabled={filtered.length === 0}
          >
            <Icon name="report" size={16} /> Export CSV
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      {isKaprodi && (
        <div className="alert alert-info" role="note">
          Lingkup prodi: <strong>{scopeProdi?.nama || "prodi Anda"}</strong>. Daftar hanya mencakup
          dosen yang terkait dengan prodi ini.
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Total dosen
          </span>
          <span className="ops-stat-value">{stats.total}</span>
          <span className="ops-stat-note">akun dosen, tanpa kaprodi</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="check" size={14} /> Akun aktif
          </span>
          <span className="ops-stat-value">{stats.aktif}</span>
          <span className="ops-stat-note">{stats.total - stats.aktif} nonaktif</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="prodi" size={14} /> Prodi
          </span>
          <span className="ops-stat-value">{stats.prodi}</span>
          <span className="ops-stat-note">prodi yang terwakili</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="book" size={14} /> Mata kuliah
          </span>
          <span className="ops-stat-value">{stats.mataKuliah}</span>
          <span className="ops-stat-note">diampu seluruh dosen</span>
        </div>
      </div>

      {isDekan && (
        <div className="chart-grid" style={{ marginBottom: 20 }}>
          <ChartCard title="Dosen per status" note="Distribusi dosen menurut status akun.">
            <DonutGauge
              label="Status dosen"
              segments={[
                { key: "AKTIF", label: "Aktif", value: stats.aktif, color: "var(--ok)" },
                { key: "INACTIVE", label: "Nonaktif", value: stats.total - stats.aktif, color: "var(--muted)" },
              ]}
              centerValue={String(stats.total)}
              centerLabel="dosen"
            />
          </ChartCard>
        </div>
      )}

      <section className="card reveal reveal-2" aria-labelledby="dosen-list-title">
        <div className="staff-section-head">
          <div>
            <h2 className="staff-section-title" id="dosen-list-title">
              Daftar dosen
            </h2>
            <p className="staff-section-note">
              Cari berdasarkan nama, email, prodi, atau mata kuliah. Buka Detail untuk melihat
              seluruh mata kuliah yang diampu.
            </p>
          </div>
        </div>

        <div className="staff-filter-row">
          <div className="staff-filter-field staff-filter-grow">
            <label className="staff-filter-label" htmlFor="dosen-search">
              Cari
            </label>
            <div className="staff-search-wrap">
              <Icon name="search" size={15} />
              <input
                id="dosen-search"
                className="input staff-search-input"
                placeholder="Nama, email, prodi, atau mata kuliah…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          {!isKaprodi && (
            <div className="staff-filter-field">
              <label className="staff-filter-label" htmlFor="dosen-filter-prodi">
                Prodi
              </label>
              <select
                id="dosen-filter-prodi"
                value={filterProdi}
                onChange={(e) => setFilterProdi(e.target.value)}
              >
                <option value="">Semua prodi</option>
                {prodiOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="staff-filter-field">
            <label className="staff-filter-label" htmlFor="dosen-filter-status">
              Status
            </label>
            <select
              id="dosen-filter-status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">Semua status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </select>
          </div>
          <span className="staff-result-count" aria-live="polite">
            {filtered.length} dosen
          </span>
        </div>

        {loading ? (
          <div className="skeleton" style={{ height: 220 }} />
        ) : filtered.length === 0 ? (
          <div className="empty">
            <Icon name="users" size={24} />
            <p className="empty-title">Tidak ada dosen pada filter ini</p>
            <p className="empty-text">
              {dosen.length === 0
                ? "Belum ada akun dengan sub-peran dosen pada lingkup Anda."
                : "Ubah kata kunci atau filter prodi/status."}
            </p>
          </div>
        ) : (
          <div className="table-wrap dosen-table-wrap">
            <table className="table dosen-table">
              <thead>
                <tr>
                  <th>Dosen</th>
                  <th>Program studi</th>
                  <th>Mata kuliah diampu</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => {
                  const prodi = pickProdi(d, preferredProdiId);
                  return (
                    <tr key={d.id}>
                      <td data-label="Dosen">
                        <div className="dosen-person">
                          <span className="dosen-avatar" aria-hidden="true">
                            {initials(d.nama)}
                          </span>
                          <div className="dosen-person-body">
                            <span className="dosen-name">
                              {d.nama}
                              {d.role !== "USER" && (
                                <span className={`badge ${ROLE_BADGE[d.role] || "badge-plain"} dosen-role-badge`}>
                                  {roleLabel(d.role)}
                                </span>
                              )}
                            </span>
                            <span className="dosen-mail">{d.email}</span>
                          </div>
                        </div>
                      </td>
                      <td data-label="Program studi">
                        {prodi ? (
                          <span className="badge badge-plain dosen-prodi">{prodi.nama}</span>
                        ) : (
                          <span className="dosen-muted">Belum terhubung</span>
                        )}
                      </td>
                      <td data-label="Mata kuliah diampu">
                        {d.mataKuliahDosen.length === 0 ? (
                          <span className="dosen-muted">Belum ada mata kuliah</span>
                        ) : (
                          <div className="dosen-course-list">
                            {d.mataKuliahDosen.map((c) => (
                              <div key={c.id} className="dosen-course">
                                <span className="dosen-course-name">{c.nama}</span>
                                <span className="dosen-course-meta">
                                  <span className="dosen-course-code">{c.kode}</span>
                                  <span>{c.sks} SKS</span>
                                  <span>Semester {c.semester}</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td data-label="Status">
                        <span className={`dosen-status${d.status === "ACTIVE" ? "" : " is-inactive"}`}>
                          {d.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td data-label="Aksi" className="dosen-action-cell">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm dosen-detail-btn"
                          onClick={() => setDetail(d)}
                          aria-label={`Lihat detail dosen ${d.nama}`}
                        >
                          Detail <Icon name="chevron" size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detail && (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={detail.nama}
          eyebrow="Profil dosen"
          subtitle={detail.email}
          size="lg"
          footer={
            <button type="button" className="btn" onClick={() => setDetail(null)}>
              Tutup
            </button>
          }
        >
          <div className="dosen-detail-grid">
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Peran</span>
              <span className="dosen-detail-value">{roleLabel(detail.role)}</span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Prodi</span>
              <span className="dosen-detail-value">
                {detailProdi?.nama || "Belum terhubung"}
              </span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Status akun</span>
              <span className={`dosen-status${detail.status === "ACTIVE" ? "" : " is-inactive"}`}>
                {detail.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
              </span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Beban mengajar</span>
              <span className="dosen-detail-value">
                {detail.mataKuliahDosen.length} mata kuliah ·{" "}
                {detail.mataKuliahDosen.reduce((total, c) => total + (c.sks || 0), 0)} SKS
              </span>
            </div>
          </div>

          <div className="ui-modal-section">
            <div className="dosen-detail-section-head">
              <span className="ui-modal-section-title">Mata kuliah yang diampu</span>
              {detail.mataKuliahDosen.length > 0 && (
                <span className="dosen-detail-section-note">
                  {detail.mataKuliahDosen.length} mata kuliah
                </span>
              )}
            </div>
            {detail.mataKuliahDosen.length === 0 ? (
              <p className="dosen-muted">Belum ada mata kuliah yang tercatat untuk dosen ini.</p>
            ) : (
              <div className="dosen-detail-courses">
                {detail.mataKuliahDosen.map((c, index) => (
                  <div key={c.id} className="dosen-detail-course">
                    <span className="dosen-detail-course-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="dosen-detail-course-main">
                      <span className="dosen-detail-course-title">{c.nama}</span>
                      <span className="dosen-detail-course-meta">
                        <span className="dosen-course-code">{c.kode}</span>
                        <span>{c.sks} SKS</span>
                        <span>Semester {c.semester}</span>
                        {c.prodi && <span>{c.prodi.nama}</span>}
                        {c.periode && <span>{c.periode.nama}</span>}
                      </span>
                    </div>
                    <span className={`badge ${c.status === "AKTIF" ? "badge-success" : "badge-muted"}`}>
                      {c.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
