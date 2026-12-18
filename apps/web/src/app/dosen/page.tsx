"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getSelectedPeriodeId, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { downloadExcel } from "@/lib/export";

type ProdiRef = { id: string; kode: string; nama: string };

type DosenCourse = {
  id: string;
  kode: string;
  nama: string;
  sks: number;
  semester: number;
  status: string;
  prodiId: string | null;
  prodi: ProdiRef | null;
  periode: { id: string; nama: string } | null;
  asistenNama: string[];
};

type DosenRow = {
  id: string;
  nama: string;
  prodiList: ProdiRef[];
  mataKuliah: DosenCourse[];
  asistenList: string[];
  totalSks: number;
};

type DosenResponse = {
  items: DosenRow[];
  scope: { prodi: ProdiRef | null };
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
  const [detail, setDetail] = useState<DosenRow | null>(null);

  const isKaprodi = me?.role === "KAPRODI";
  const preferredProdiId = isKaprodi ? scopeProdi?.id : filterProdi || null;

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const qs = new URLSearchParams(
        withPeriode({}) as Record<string, string>,
      ).toString();
      const [meRes, data] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<DosenResponse>("/users/dosen" + (qs ? `?${qs}` : "")),
      ]);
      setMe(meRes.user);
      setDosen(Array.isArray(data?.items) ? data.items : []);
      setScopeProdi(data?.scope?.prodi || null);
    } catch (e: any) {
      setMsg({ type: "danger", text: e?.message || "Tidak dapat memuat data dosen." });
    } finally {
      setLoading(false);
    }
  }, [getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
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
    let totalSks = 0;
    for (const d of dosen) {
      for (const p of d.prodiList) prodiSet.add(p.id);
      for (const c of d.mataKuliah) {
        if (courseSet.has(c.id)) continue;
        courseSet.add(c.id);
        totalSks += c.sks || 0;
      }
    }
    return {
      total: dosen.length,
      prodi: prodiSet.size,
      mataKuliah: courseSet.size,
      totalSks,
    };
  }, [dosen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dosen.filter((d) => {
      if (filterProdi && !d.prodiList.some((p) => p.id === filterProdi)) return false;
      if (!q) return true;
      const haystack = [
        d.nama,
        ...d.prodiList.map((p) => `${p.kode} ${p.nama}`),
        ...d.mataKuliah.flatMap((c) => [c.kode, c.nama, ...(c.asistenNama || [])]),
      ];
      return haystack.some((value) => String(value || "").toLowerCase().includes(q));
    });
  }, [dosen, search, filterProdi]);

  function exportData() {
    if (filtered.length === 0) return;
    const rows: Record<string, any>[] = [];
    for (const d of filtered) {
      const base = {
        Nama: d.nama,
        Prodi: d.prodiList.map((p) => p.nama).join("; "),
      };
      if (d.mataKuliah.length === 0) {
        rows.push({
          ...base,
          "Mata Kuliah": "",
          "Kode MK": "",
          SKS: "",
          Semester: "",
          Asisten: "",
        });
        continue;
      }
      for (const c of d.mataKuliah) {
        rows.push({
          ...base,
          "Mata Kuliah": c.nama,
          "Kode MK": c.kode,
          SKS: c.sks,
          Semester: c.semester,
          Asisten: (c.asistenNama || []).join("; "),
        });
      }
    }
    void downloadExcel("dosen-lab.xlsx", rows, {
      title: "Daftar Dosen dan Mata Kuliah",
      columns: [
        { key: "Nama", header: "Nama", width: 28 },
        { key: "Prodi", header: "Program Studi", width: 28 },
        { key: "Mata Kuliah", header: "Mata Kuliah", width: 36 },
        { key: "Kode MK", header: "Kode MK", width: 12 },
        { key: "SKS", header: "SKS", width: 8 },
        { key: "Semester", header: "Semester", width: 12 },
        { key: "Asisten", header: "Asisten Dosen", width: 36 },
      ],
    });
    setMsg({ type: "success", text: `${filtered.length} dosen diekspor ke Excel.` });
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Manajemen data - Sumber daya manusia
          </p>
          <h1 className="page-title">Dosen</h1>
          <p className="page-subtitle">
            Daftar dosen pengampu beserta prodi dan mata kuliah yang diampu. Dosen merupakan data
            teks pada mata kuliah, bukan akun pengguna; data instruktur dan asisten dosen ada pada
            menu Instruktur &amp; Asisten.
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
          dosen yang mengampu mata kuliah prodi ini.
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Total dosen
          </span>
          <span className="ops-stat-value">{stats.total}</span>
          <span className="ops-stat-note">dosen pengampu tercatat</span>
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
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="check" size={14} /> Total SKS
          </span>
          <span className="ops-stat-value">{stats.totalSks}</span>
          <span className="ops-stat-note">beban mata kuliah diampu</span>
        </div>
      </div>

      <section className="card reveal reveal-2" aria-labelledby="dosen-list-title">
        <div className="staff-section-head">
          <div>
            <h2 className="staff-section-title" id="dosen-list-title">
              Daftar dosen
            </h2>
            <p className="staff-section-note">
              Cari berdasarkan nama dosen, prodi, mata kuliah, atau asisten. Buka Detail untuk
              melihat seluruh mata kuliah yang diampu.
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
                placeholder="Nama dosen, prodi, mata kuliah, atau asisten..."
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
                ? "Belum ada data dosen pada lingkup Anda."
                : "Ubah kata kunci atau filter prodi."}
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
                  <th>Asisten dosen</th>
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
                              <span className="badge badge-info dosen-role-badge">Dosen</span>
                            </span>
                            <span className="dosen-mail">
                              {d.mataKuliah.length} mata kuliah · {d.totalSks} SKS
                            </span>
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
                        {d.mataKuliah.length === 0 ? (
                          <span className="dosen-muted">Belum ada mata kuliah</span>
                        ) : (
                          <div className="dosen-course-list">
                            {d.mataKuliah.map((c) => (
                              <div key={c.id} className="dosen-course">
                                <span className="dosen-course-name">{c.nama}</span>
                                <span className="dosen-course-meta">
                                  <span className="dosen-course-code">{c.kode}</span>
                                  <span>{c.sks} SKS</span>
                                  <span>Semester {c.semester}</span>
                                  {c.prodi && <span>{c.prodi.nama}</span>}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td data-label="Asisten dosen">
                        {d.asistenList.length === 0 ? (
                          <span className="dosen-muted">Belum ada</span>
                        ) : (
                          <span className="dosen-status">{d.asistenList.length} asisten</span>
                        )}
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
          subtitle={`${detail.mataKuliah.length} mata kuliah diampu · ${detail.totalSks} SKS`}
          size="lg"
          footer={
            <button type="button" className="btn" onClick={() => setDetail(null)}>
              Tutup
            </button>
          }
        >
          <div className="dosen-detail-grid">
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Program studi</span>
              <span className="dosen-detail-value">
                {detail.prodiList.map((p) => p.nama).join(", ") || "Belum terhubung"}
              </span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Beban mengajar</span>
              <span className="dosen-detail-value">
                {detail.mataKuliah.length} mata kuliah · {detail.totalSks} SKS
              </span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Asisten dosen</span>
              <span className="dosen-detail-value">{detail.asistenList.length} orang</span>
            </div>
            <div className="dosen-detail-item">
              <span className="dosen-detail-label">Mata kuliah aktif</span>
              <span className="dosen-detail-value">
                {detail.mataKuliah.filter((c) => c.status === "AKTIF").length} mata kuliah
              </span>
            </div>
          </div>

          <div className="ui-modal-section">
            <div className="dosen-detail-section-head">
              <span className="ui-modal-section-title">Mata kuliah yang diampu</span>
              {detail.mataKuliah.length > 0 && (
                <span className="dosen-detail-section-note">
                  {detail.mataKuliah.length} mata kuliah
                </span>
              )}
            </div>
            {detail.mataKuliah.length === 0 ? (
              <p className="dosen-muted">Belum ada mata kuliah yang tercatat untuk dosen ini.</p>
            ) : (
              <div className="dosen-detail-courses">
                {detail.mataKuliah.map((c, index) => (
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
                      {c.asistenNama?.length > 0 && (
                        <span className="dosen-detail-course-meta">
                          <span>Asisten: {c.asistenNama.join(", ")}</span>
                        </span>
                      )}
                    </div>
                    <span
                      className={`badge ${c.status === "AKTIF" ? "badge-success" : "badge-muted"}`}
                    >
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
