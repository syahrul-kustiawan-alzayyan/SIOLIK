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

type SimpleDosen = {
  id: string;
  nama: string;
  kode: string | null;
  createdAt: string;
  updatedAt: string | null;
  deletedAt: string | null;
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
  const [simpleDosen, setSimpleDosen] = useState<SimpleDosen[]>([]);
  const [scopeProdi, setScopeProdi] = useState<ProdiRef | null>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filterProdi, setFilterProdi] = useState("");
  const [detail, setDetail] = useState<DosenRow | null>(null);
  const [showAddDosen, setShowAddDosen] = useState(false);
  const [addDosenNama, setAddDosenNama] = useState("");
  const [addDosenJenis, setAddDosenJenis] = useState("PENGAMPU");
  const [savingAdd, setSavingAdd] = useState(false);

  const isKaprodi = me?.role === "KAPRODI";
  const preferredProdiId = isKaprodi ? scopeProdi?.id : filterProdi || null;

  const canManage = me && ["ADMIN_SYSTEM", "COORDINATOR"].includes(me.role);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const qs = new URLSearchParams(
        withPeriode({}) as Record<string, string>,
      ).toString();
      const [meRes, data, simple] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<DosenResponse>("/users/dosen" + (qs ? `?${qs}` : "")),
        api<SimpleDosen[]>("/dosen?jenis=PENGAMPU").catch(() => []),
      ]);
      setMe(meRes.user);
      setDosen(Array.isArray(data?.items) ? data.items : []);
      setSimpleDosen(Array.isArray(simple) ? simple : []);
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
    const namaDosen = new Set<string>();
    let totalSks = 0;
    for (const d of dosen) {
      namaDosen.add(String(d.nama || "").trim().toLowerCase());
      for (const p of d.prodiList) prodiSet.add(p.id);
      for (const c of d.mataKuliah) {
        if (courseSet.has(c.id)) continue;
        courseSet.add(c.id);
        totalSks += c.sks || 0;
      }
    }
    // Hanya hitung simpleDosen untuk non-KAPRODI (konsisten dengan allDosen)
    if (!isKaprodi) {
      for (const s of simpleDosen) {
        namaDosen.add(String(s.nama || "").trim().toLowerCase());
      }
    }
    return {
      total: namaDosen.size,
      prodi: prodiSet.size,
      mataKuliah: courseSet.size,
      totalSks,
    };
  }, [dosen, simpleDosen, isKaprodi]);

  // Gabungkan dosen dari MataKuliah (dengan course) dan dosen sederhana (nama saja).
  // Untuk KAPRODI, hanya tampilkan dosen yang mengampu mata kuliah prodi mereka
  // (simpleDosen tidak ditampilkan karena tidak teraitkan dengan prodi manapun).
  const allDosen = useMemo(() => {
    const items: Array<{ id: string; nama: string; source: "course" | "simple"; prodiList: ProdiRef[]; mataKuliahCount: number }> = [];
    const seen = new Set<string>();
    for (const d of dosen) {
      const key = String(d.nama || "").trim().toLowerCase();
      seen.add(key);
      items.push({
        id: d.id,
        nama: d.nama,
        source: "course",
        prodiList: d.prodiList,
        mataKuliahCount: d.mataKuliah.length,
      });
    }
    // Hanya tambahkan simpleDosen untuk non-KAPRODI (admin/koordinator)
    if (!isKaprodi) {
      for (const s of simpleDosen) {
        const key = String(s.nama || "").trim().toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          id: s.id,
          nama: s.nama,
          source: "simple",
          prodiList: [],
          mataKuliahCount: 0,
        });
      }
    }
    return items.sort((a, b) => a.nama.localeCompare(b.nama));
  }, [dosen, simpleDosen, isKaprodi]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDosen.filter((d) => {
      if (filterProdi && d.source === "course" && !d.prodiList.some((p) => p.id === filterProdi)) return false;
      if (!q) return true;
      return d.nama.toLowerCase().includes(q);
    });
  }, [allDosen, search, filterProdi]);

  function exportData() {
    if (filtered.length === 0) return;
    const rows: Record<string, any>[] = [];
    for (const d of filtered) {
      if (d.source === "simple") {
        rows.push({
          Nama: d.nama,
          Prodi: "-",
          "Mata Kuliah": "-",
          "Kode MK": "-",
          SKS: "-",
          Semester: "-",
          Asisten: "-",
        });
        continue;
      }
      const dosenRow = dosen.find((x) => x.id === d.id);
      if (!dosenRow) continue;
      const base = {
        Nama: dosenRow.nama,
        Prodi: dosenRow.prodiList.map((p) => p.nama).join("; "),
      };
      if (dosenRow.mataKuliah.length === 0) {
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
      for (const c of dosenRow.mataKuliah) {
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

  const handleAddDosen = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdd(true);
    setMsg(null);
    try {
      await api("/dosen", {
        method: "POST",
        body: { nama: addDosenNama.trim(), jenis: addDosenJenis },
      });
      setMsg({ type: "success", text: `Dosen "${addDosenNama}" berhasil ditambahkan.` });
      setAddDosenNama("");
      setAddDosenJenis("PENGAMPU");
      setShowAddDosen(false);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSavingAdd(false);
    }
  };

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
          {canManage && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAddDosenNama("");
                setMsg(null);
                setShowAddDosen(true);
              }}
            >
              <Icon name="plus" size={14} /> Tambah Dosen
            </button>
          )}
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
              Cari berdasarkan nama dosen. Untuk dosen yang mengampu mata kuliah, buka Detail untuk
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
                placeholder="Nama dosen..."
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
              {dosen.length === 0 && simpleDosen.length === 0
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
                  const dosenRow = d.source === "course" ? dosen.find((x) => x.id === d.id) : null;
                  const prodi = d.source === "course" && dosenRow ? pickProdi(dosenRow, preferredProdiId) : null;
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
                              {d.source === "simple" && (
                                <span className="badge badge-muted" style={{ marginLeft: 6, fontSize: 11 }}>
                                  Nama saja
                                </span>
                              )}
                            </span>
                            {d.source === "course" && dosenRow ? (
                              <span className="dosen-mail">
                                {dosenRow.mataKuliah.length} mata kuliah · {dosenRow.totalSks} SKS
                              </span>
                            ) : (
                              <span className="dosen-mail">Belum ada mata kuliah</span>
                            )}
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
                        {d.source === "simple" ? (
                          <span className="dosen-muted">Belum ada mata kuliah</span>
                        ) : (
                          dosenRow && dosenRow.mataKuliah.length === 0 ? (
                            <span className="dosen-muted">Belum ada mata kuliah</span>
                          ) : (
                            <div className="dosen-course-list">
                              {dosenRow!.mataKuliah.map((c) => (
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
                          )
                        )}
                      </td>
                      <td data-label="Asisten dosen">
                        {d.source === "simple" ? (
                          <span className="dosen-muted">Belum ada</span>
                        ) : (
                          dosenRow && dosenRow.asistenList.length === 0 ? (
                            <span className="dosen-muted">Belum ada</span>
                          ) : (
                            <span className="dosen-status">{dosenRow!.asistenList.length} asisten</span>
                          )
                        )}
                      </td>
                      <td data-label="Aksi" className="dosen-action-cell">
                        {d.source === "course" && dosenRow ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm dosen-detail-btn"
                            onClick={() => setDetail(dosenRow)}
                            aria-label={`Lihat detail dosen ${d.nama}`}
                          >
                            Detail <Icon name="chevron" size={13} />
                          </button>
                        ) : null}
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

      {canManage && (
        <Modal
          open={showAddDosen}
          onClose={() => setShowAddDosen(false)}
          title="Tambah Dosen"
          eyebrow="Masukkan nama dosen saja"
          size="md"
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowAddDosen(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn"
                onClick={handleAddDosen}
                disabled={savingAdd || !addDosenNama.trim()}
                data-autofocus
              >
                {savingAdd ? "Menyimpan..." : "Simpan"}
              </button>
            </>
          }
        >
          <div className="ui-modal-grid">
            <div className="ui-modal-field">
              <label className="ui-modal-label">Nama Dosen <span style={{ color: "var(--n)" }}>*</span></label>
              <input
                className="ui-modal-input"
                value={addDosenNama}
                onChange={(e) => setAddDosenNama(e.target.value)}
                placeholder="Contoh: Dewi Tresnawati, S.Pt., M.T"
                required
                autoFocus
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label">Jenis Dosen <span style={{ color: "var(--n)" }}>*</span></label>
              <select
                className="ui-modal-input"
                value={addDosenJenis}
                onChange={(e) => setAddDosenJenis(e.target.value)}
              >
                <option value="PENGAMPU">Dosen Pengampu</option>
                <option value="ASISTEN">Asisten Dosen</option>
              </select>
            </div>
          </div>
          {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
        </Modal>
      )}
    </>
  );
}
