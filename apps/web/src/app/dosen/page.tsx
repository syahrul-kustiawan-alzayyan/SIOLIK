"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { downloadExcel } from "@/lib/export";
import { roleLabel } from "@/lib/roles";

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
  mataKuliahInstruktur: CourseRef[];
};

type DosenResponse = {
  items: DosenRow[];
  scope: { prodi: ProdiRef | null };
};

const ROLE_BADGE: Record<string, string> = {
  KAPRODI: "badge-info",
  INSTRUKTUR: "badge-info",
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
      setMsg({ type: "danger", text: e?.message || "Tidak dapat memuat data instruktur." });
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
      for (const c of d.mataKuliahInstruktur) courseSet.add(c.id);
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
        ...d.mataKuliahInstruktur.flatMap((c) => [c.kode, c.nama]),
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
      if (d.mataKuliahInstruktur.length === 0) {
        rows.push({ ...base, "Mata Kuliah": "", "Kode MK": "", SKS: "", Semester: "" });
        continue;
      }
      for (const c of d.mataKuliahInstruktur) {
        rows.push({
          ...base,
          "Mata Kuliah": c.nama,
          "Kode MK": c.kode,
          SKS: c.sks,
          Semester: c.semester,
        });
      }
    }
    void downloadExcel("instruktur-lab.xlsx", rows, {
      title: "Daftar Instruktur dan Mata Kuliah",
      columns: [
        { key: "Nama", header: "Nama", width: 28 },
        { key: "Email", header: "Email", width: 32 },
        { key: "Peran", header: "Peran", width: 16 },
        { key: "Prodi", header: "Program Studi", width: 28 },
        { key: "Status", header: "Status", width: 12 },
        { key: "Mata Kuliah", header: "Mata Kuliah", width: 32 },
        { key: "Kode MK", header: "Kode MK", width: 12 },
        { key: "SKS", header: "SKS", width: 8 },
        { key: "Semester", header: "Semester", width: 12 },
      ],
    });
    setMsg({ type: "success", text: `${filtered.length} instruktur diekspor ke Excel.` });
  }

  const detailProdi = detail ? pickProdi(detail, preferredProdiId) : null;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Manajemen data Â· Sumber daya manusia
          </p>
          <h1 className="page-title">Instruktur</h1>
          <p className="page-subtitle">
            Daftar instruktur beserta prodi dan mata kuliah yang diampu, lengkap dengan status akun. Data dosen dan asisten dosen tersimpan sebagai data mata kuliah.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportData}
            disabled={filtered.length === 0}
          >
            <Icon name="report" size={16} /> Export Excel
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
          instruktur yang mengampu mata kuliah prodi ini.
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Total instruktur
          </span>
          <span className="ops-stat-value">{stats.total}</span>
          <span className="ops-stat-note">akun instruktur</span>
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
          <span className="ops-stat-note">diampu seluruh instruktur</span>
        </div>
      </div>

      <section className="card reveal reveal-2" aria-labelledby="dosen-list-title">
        <div className="staff-section-head">
          <div>
            <h2 className="staff-section-title" id="dosen-list-title">
              Daftar instruktur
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
                placeholder="Nama, email, prodi, atau mata kuliahâ€¦"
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
            {filtered.length} instruktur
          </span>
        </div>

        {loading ? (
          <div className="skeleton" style={{ height: 220 }} />
        ) : filtered.length === 0 ? (
          <div className="empty">
            <Icon name="users" size={24} />
            <p className="empty-title">Tidak ada instruktur pada filter ini</p>
            <p className="empty-text">
              {dosen.length === 0
                ? "Belum ada akun instruktur pada lingkup Anda."
                : "Ubah kata kunci atau filter prodi/status."}
            </p>
          </div>
        ) : (
          <div className="table-wrap dosen-table-wrap">
            <table className="table dosen-table">
              <thead>
                <tr>
                  <th>Instruktur</th>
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
                      <td data-label="Instruktur">
                        <div className="dosen-person">
                          <span className="dosen-avatar" aria-hidden="true">
                            {initials(d.nama)}
                          </span>
                          <div className="dosen-person-body">
                            <span className="dosen-name">
                              {d.nama}
                              <span className={`badge ${ROLE_BADGE[d.role] || "badge-plain"} dosen-role-badge`}>
                                {roleLabel(d.role)}
                              </span>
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
                        {d.mataKuliahInstruktur.length === 0 ? (
                          <span className="dosen-muted">Belum ada mata kuliah</span>
                        ) : (
                          <div className="dosen-course-list">
                            {d.mataKuliahInstruktur.map((c) => (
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
          eyebrow="Profil instruktur"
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
                {detail.mataKuliahInstruktur.length} mata kuliah Â·{" "}
                {detail.mataKuliahInstruktur.reduce((total, c) => total + (c.sks || 0), 0)} SKS
              </span>
            </div>
          </div>

          <div className="ui-modal-section">
            <div className="dosen-detail-section-head">
              <span className="ui-modal-section-title">Mata kuliah yang diampu</span>
              {detail.mataKuliahInstruktur.length > 0 && (
                <span className="dosen-detail-section-note">
                  {detail.mataKuliahInstruktur.length} mata kuliah
                </span>
              )}
            </div>
            {detail.mataKuliahInstruktur.length === 0 ? (
              <p className="dosen-muted">Belum ada mata kuliah yang tercatat untuk instruktur ini.</p>
            ) : (
              <div className="dosen-detail-courses">
                {detail.mataKuliahInstruktur.map((c, index) => (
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

