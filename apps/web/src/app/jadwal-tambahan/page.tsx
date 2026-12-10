"use client";

import { useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";

const STATUS: string[] = ["DIAJUKAN", "DISETUJUI", "DITOLAK"];
const STATUS_LABEL: Record<string, string> = {
  DIAJUKAN: "Menunggu",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
};
const STATUS_BADGE: Record<string, string> = {
  DIAJUKAN: "badge-warning",
  DISETUJUI: "badge-success",
  DITOLAK: "badge-danger",
};

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const EMPTY = {
  mataKuliah: "",
  kelas: "",
  labId: "",
  hari: "",
  jamMulai: "08:00",
  jamSelesai: "10:00",
  tanggal: "",
  pertemuanKe: "",
  keterangan: "",
};

export default function JadwalTambahanPage() {
  const [items, setItems] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [form, setForm] = useState<any>(EMPTY);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [alasan, setAlasan] = useState("");
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isCoord = me && ["COORDINATOR", "ADMIN_SYSTEM"].includes(me.role);
  const isInstruktur =
    me && ["INSTRUKTUR", "ASISTEN_DOSEN"].includes(me.role);

  const canCreate = isInstruktur && !loading;

  async function load() {
    setLoading(true);
    try {
      const params = withPeriode({});
      if (filterStatus) params.status = filterStatus;
      if (!isCoord) params.instrukturId = me?.id;
      const [i, l, m] = await Promise.all([
        api<any[]>(
          `/jadwal-tambahan?${new URLSearchParams(
            params as Record<string, string>,
          ).toString()}`
        ),
        api<any[]>("/labs"),
        api<{ user: any }>("/auth/me"),
      ]);
      setItems(i);
      setLabs(l);
      setMe(m.user);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [filterStatus, isCoord, me?.id]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const body: any = { ...form };
      body.hari = Number(body.hari);
      if (body.pertemuanKe) body.pertemuanKe = Number(body.pertemuanKe);
      else delete body.pertemuanKe;
      if (!body.tanggal) delete body.tanggal;
      await api("/jadwal-tambahan", { method: "POST", body });
      setMsg({ type: "success", text: "Ajukan jadwal tambahan terkirim. Tunggu persetujuan koordinator." });
      setForm({ ...EMPTY, jamMulai: "08:00", jamSelesai: "10:00" });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function setujui(id: string) {
    const ok = await confirm({
      title: "Setujui jadwal tambahan",
      message: "Setujui ajukan jadwal tambahan ini?",
      confirmLabel: "Setujui",
      tone: "default",
    });
    if (!ok) return;
    try {
      await api(`/jadwal-tambahan/${id}/setujui`, { method: "PATCH" });
      setMsg({ type: "success", text: "Jadwal tambahan disetujui." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function tolak(id: string) {
    if (!alasan.trim()) {
      setMsg({ type: "danger", text: "Alasan penolakan wajib diisi." });
      return;
    }
    try {
      await api(`/jadwal-tambahan/${id}/tolak`, { method: "PATCH", body: { alasan } });
      setRejectId(null);
      setAlasan("");
      setMsg({ type: "success", text: "Ajukan jadwal tambahan ditolak." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleItems = useMemo(
    () => items.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [items, currentPage, pageSize],
  );

  useEffect(() => {
    setPage(1);
  }, [filterStatus]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of STATUS) map[s] = 0;
    for (const it of items) map[it.status] = (map[it.status] || 0) + 1;
    return map;
  }, [items]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Jadwal Tambahan</h1>
          <p className="page-subtitle">
            {isCoord
              ? "Tinjau ajukan jadwal praktikum tambahan dari instruktur dan berikan keputusan."
              : "Ajukan jadwal praktikum tambahan di luar jadwal rutin dan pantau statusnya."}
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      {canCreate && (
        <div className="split">
          <div className="card card-flush">
            <div className="card-head">
              <div>
                <h2 className="card-title">Ajukan jadwal tambahan</h2>
                <p className="card-note">
                  Isi detail jadwal yang diinginkan. Koordinator akan meninjau dan memberikan keputusan.
                </p>
              </div>
            </div>
            <form onSubmit={create} className="form-grid" style={{ padding: "0 20px 20px" }}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="jt-matakuliah">Mata Kuliah</label>
                  <input
                    id="jt-matakuliah"
                    className="input"
                    value={form.mataKuliah}
                    onChange={(e) => setForm({ ...form, mataKuliah: e.target.value })}
                    placeholder="Contoh: Praktikum Dasar Pemrograman"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-kelas">Kelas</label>
                  <input
                    id="jt-kelas"
                    className="input"
                    value={form.kelas}
                    onChange={(e) => setForm({ ...form, kelas: e.target.value })}
                    placeholder="Contoh: A"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-lab">Lab</label>
                  <select
                    id="jt-lab"
                    value={form.labId}
                    onChange={(e) => setForm({ ...form, labId: e.target.value })}
                    required
                  >
                    <option value="">Pilih lab</option>
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.kode} - {l.nama}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="jt-hari">Hari</label>
                  <select
                    id="jt-hari"
                    value={form.hari}
                    onChange={(e) => setForm({ ...form, hari: e.target.value })}
                    required
                  >
                    <option value="">Pilih hari</option>
                    {HARI.map((h, i) => (
                      <option key={i} value={String(i)}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="jt-mulai">Jam Mulai</label>
                  <input
                    id="jt-mulai"
                    className="input"
                    type="time"
                    value={form.jamMulai}
                    onChange={(e) => setForm({ ...form, jamMulai: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-selesai">Jam Selesai</label>
                  <input
                    id="jt-selesai"
                    className="input"
                    type="time"
                    value={form.jamSelesai}
                    onChange={(e) => setForm({ ...form, jamSelesai: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="jt-tanggal">Tanggal (opsional)</label>
                  <input
                    id="jt-tanggal"
                    className="input"
                    type="date"
                    value={form.tanggal}
                    onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-pertemuan">Pertemuan Ke (opsional)</label>
                  <input
                    id="jt-pertemuan"
                    className="input"
                    type="number"
                    min={1}
                    value={form.pertemuanKe}
                    onChange={(e) => setForm({ ...form, pertemuanKe: e.target.value })}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="jt-keterangan">Keterangan / Alasan</label>
                <textarea
                  id="jt-keterangan"
                  className="input"
                  rows={3}
                  value={form.keterangan}
                  onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                  placeholder="Jelaskan mengapa membutuhkan jadwal tambahan ini"
                  required
                />
              </div>
              <button className="btn" type="submit">
                <Icon name="calendar" size={15} /> Kirim Ajukan
              </button>
            </form>
          </div>
          <div className="card">
            <h2 className="card-title">Ajukan Saya</h2>
            <p className="card-note" style={{ marginBottom: 14 }}>
              {items.length} ajukan jadwal tambahan pada tampilan ini.
            </p>
            <div style={{ display: "grid", gap: 9 }}>
              {STATUS.map((s) => (
                <div key={s} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className={`badge ${STATUS_BADGE[s]}`}>{STATUS_LABEL[s]}</span>
                  <span className="num" style={{ fontFamily: "var(--font-mono)", fontSize: 15.5 }}>
                    {counts[s] || 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="chip-row" style={{ margin: "20px 0 12px" }}>
        <button className={`chip ${filterStatus === "" ? "is-active" : ""}`} onClick={() => setFilterStatus("")} type="button">
          Semua
        </button>
        {STATUS.map((s) => (
          <button key={s} className={`chip ${filterStatus === s ? "is-active" : ""}`} onClick={() => setFilterStatus(s)} type="button">
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Mata Kuliah</th>
              <th>Kelas</th>
              <th>Lab</th>
              <th>Hari &amp; Jam</th>
              <th>Tanggal</th>
              <th>Pengajuan</th>
              <th>Status</th>
              {isCoord && <th>Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8}>
                  <div className="skeleton" style={{ height: 30 }} />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <div className="empty">
                    <Icon name="calendar" size={24} />
                    <p className="empty-title">Belum ada ajukan jadwal tambahan</p>
                    <p className="empty-text">
                      {isCoord
                        ? "Tidak ada ajukan jadwal tambahan yang menunggu."
                        : "Ajukan baru akan muncul di sini."}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              visibleItems.map((it) => (
                <tr key={it.id}>
                  <td>{it.mataKuliah}</td>
                  <td className="num">{it.kelas}</td>
                  <td className="num">{it.lab?.kode}</td>
                  <td className="num">
                    {HARI[it.hari] ?? "-"} · {it.jamMulai}–{it.jamSelesai}
                  </td>
                  <td>{it.tanggal ? new Date(it.tanggal).toLocaleDateString("id-ID", { day: "2-digit", month: "short" }) : "-"}, {it.pertemuanKe ?? "-"}</td>
                  <td>
                    {it.instruktur?.nama || "-"}
                  </td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[it.status]}`}>{STATUS_LABEL[it.status]}</span>
                  </td>
                  {isCoord && (
                    <td>
                      <div className="table-actions">
                        {it.status === "DIAJUKAN" && (
                          <>
                            <button className="btn btn-sm" onClick={() => setujui(it.id)}>
                              Setujui
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => setRejectId(it.id)}>
                              Tolak
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && items.length > pageSize && (
        <Pagination
          total={items.length}
          page={currentPage}
          pageSize={pageSize}
          onChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
        />
      )}

      {rejectId && (
        <Modal
          open
          onClose={() => { setRejectId(null); setAlasan(""); }}
          title="Alasan penolakan"
          eyebrow="Keputusan ajukan jadwal tambahan"
          subtitle="Jelaskan alasan agar instruktur dapat menyesuaikan."
          size="sm"
          tone="danger"
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setRejectId(null); setAlasan(""); }}
              >
                Batal
              </button>
              <button type="button" className="btn btn-danger" onClick={() => tolak(rejectId)}>
                Kirim penolakan
              </button>
            </>
          }
        >
          <div className="ui-modal-field">
            <label className="ui-modal-label" htmlFor="reject-alasan">Alasan penolakan</label>
            <textarea
              id="reject-alasan"
              data-autofocus
              className="ui-modal-input"
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              rows={3}
              placeholder="Jelaskan alasan agar instruktur dapat menyesuaikan."
            />
          </div>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}
