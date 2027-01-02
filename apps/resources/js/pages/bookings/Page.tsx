"use client";

import { useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { downloadExcel } from "@/lib/export";

const STATUS = ["DIAJUKAN", "DISETUJUI", "DITOLAK", "DIBATALKAN", "SELESAI"];
const STATUS_LABEL: Record<string, string> = {
  DIAJUKAN: "Menunggu",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
  SELESAI: "Selesai",
};
const STATUS_BADGE: Record<string, string> = {
  DIAJUKAN: "badge-warning",
  DISETUJUI: "badge-success",
  DITOLAK: "badge-danger",
  DIBATALKAN: "badge-muted",
  SELESAI: "badge-info",
};

const EMPTY = {
  labId: "",
  tanggal: "",
  jamMulai: "08:00",
  jamSelesai: "10:00",
  keperluan: "",
  jumlahPeserta: "",
  kebutuhanKhusus: "",
};

export default function BookingsPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [filterStatus, setFilterStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [me, setMe] = useState<any>(null);
  const [form, setForm] = useState<any>(EMPTY);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [alasan, setAlasan] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [availability, setAvailability] = useState<{ ok: boolean; reason?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isCoord = me && ["COORDINATOR", "ADMIN_SYSTEM"].includes(me.role);
  const isDekan = me?.role === "DEKAN";
  const canCreate = me && ["ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR"].includes(me.role);

  async function load() {
    setLoading(true);
    try {
      const bookingParams = withPeriode({});
      if (filterStatus) bookingParams.status = filterStatus;
      const [b, l, m] = await Promise.all([
        api<any[]>(`/bookings?${new URLSearchParams(bookingParams as Record<string, string>).toString()}`),
        api<any[]>("/labs"),
        api<{ user: any }>("/auth/me"),
      ]);
      setBookings(b);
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
  }, [filterStatus]);

  // Muat ulang data saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load, filterStatus]);

  useEffect(() => {
    if (!canCreate || !form.labId || !form.tanggal) {
      setAvailability(null);
      return;
    }
    let alive = true;
    setChecking(true);
    const id = setTimeout(async () => {
      try {
        const q = new URLSearchParams({
          labId: form.labId,
          tanggal: form.tanggal,
          jamMulai: form.jamMulai,
          jamSelesai: form.jamSelesai,
        });
        const res = await api<{ ok: boolean; reason?: string }>(`/bookings/availability/check?${q}`);
        if (alive) setAvailability(res);
      } catch {
        if (alive) setAvailability(null);
      } finally {
        if (alive) setChecking(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [canCreate, form.labId, form.tanggal, form.jamMulai, form.jamSelesai]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (availability && !availability.ok) {
      setMsg({ type: "danger", text: availability.reason || "Slot tidak tersedia." });
      return;
    }
    try {
      const body: any = { ...form };
      if (body.jumlahPeserta) body.jumlahPeserta = Number(body.jumlahPeserta);
      if (!body.jumlahPeserta) delete body.jumlahPeserta;
      if (!body.kebutuhanKhusus) delete body.kebutuhanKhusus;
      await api("/bookings", { method: "POST", body });
      setMsg({ type: "success", text: "Pengajuan terkirim. Koordinator akan meninjaunya." });
      setForm({ ...EMPTY, labId: form.labId });
      setAvailability(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function approve(id: string) {
    const ok = await confirm({
      title: "Setujui peminjaman",
      message: "Setujui pengajuan ini? Slot akan langsung dikunci.",
      confirmLabel: "Setujui",
      tone: "default",
    });
    if (!ok) return;
    try {
      await api(`/bookings/${id}/approve`, { method: "PATCH" });
      setMsg({ type: "success", text: "Peminjaman disetujui." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function reject(id: string) {
    if (!alasan.trim()) {
      setMsg({ type: "danger", text: "Alasan penolakan wajib diisi." });
      return;
    }
    try {
      await api(`/bookings/${id}/reject`, { method: "PATCH", body: { alasan } });
      setRejectId(null);
      setAlasan("");
      setMsg({ type: "success", text: "Pengajuan ditolak dan peminjam diberi tahu." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function cancel(id: string) {
    const ok = await confirm({
      title: "Batalkan peminjaman",
      message: "Batalkan peminjaman ini?",
      confirmLabel: "Batalkan",
    });
    if (!ok) return;
    try {
      await api(`/bookings/${id}/cancel`, { method: "PATCH" });
      setMsg({ type: "success", text: "Peminjaman dibatalkan." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function complete(id: string) {
    try {
      await api(`/bookings/${id}/complete`, { method: "PATCH" });
      setMsg({ type: "success", text: "Peminjaman ditandai selesai." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of STATUS) map[s] = 0;
    for (const b of bookings) map[b.status] = (map[b.status] || 0) + 1;
    return map;
  }, [bookings]);

  const totalPages = Math.max(1, Math.ceil(bookings.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleBookings = useMemo(
    () => bookings.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [bookings, currentPage, pageSize],
  );

  useEffect(() => {
    setPage(1);
  }, [filterStatus]);

  const exportBookings = () => {
    if (bookings.length === 0) return;
    void downloadExcel(
      "peminjaman-lab.xlsx",
      bookings.map((b) => ({
        peminjam: b.peminjam?.nama || b.namaPeminjam || "",
        lab: b.lab?.kode || "",
        tanggal: new Date(b.tanggal).toLocaleDateString("id-ID"),
        jamMulai: b.jamMulai,
        jamSelesai: b.jamSelesai,
        keperluan: b.keperluan,
        status: STATUS_LABEL[b.status] || b.status,
      })),
      {
        title: "Daftar Peminjaman Laboratorium",
        subtitle: `${bookings.length} pengajuan · diunduh ${new Date().toLocaleDateString("id-ID")}`,
        columns: [
          { key: "peminjam", header: "Peminjam", width: 26 },
          { key: "lab", header: "Lab", width: 10 },
          { key: "tanggal", header: "Tanggal", width: 14 },
          { key: "jamMulai", header: "Mulai", width: 9, align: "center" },
          { key: "jamSelesai", header: "Selesai", width: 9, align: "center" },
          { key: "keperluan", header: "Keperluan", width: 40 },
          { key: "status", header: "Status", width: 13 },
        ],
      },
    );
  };

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Operasi laboratorium</p>
          <h1 className="page-title">Peminjaman Lab</h1>
          <p className="page-subtitle">
            {isCoord
              ? "Tinjau pengajuan, cegah bentrok, dan jaga jejak keputusan."
              : isDekan
                ? "Pantau pengajuan peminjaman lab dan status pemrosesannya."
                : "Ajukan pemakaian lab di luar jadwal praktikum dan pantau statusnya."}
          </p>
        </div>
        <div className="page-actions">
          <button
            className="btn btn-secondary"
            onClick={exportBookings}
            disabled={bookings.length === 0}
          >
            <Icon name="report" size={16} /> Ekspor Excel
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className={canCreate ? "split" : ""}>
        {canCreate && (
        <div className="card card-flush">
            <div className="card-head">
              <div>
                <h2 className="card-title">Ajukan peminjaman</h2>
                <p className="card-note">Slot dicek otomatis terhadap jadwal praktikum dan peminjaman disetujui.</p>
              </div>
            </div>
            <form onSubmit={create} className="form-grid" style={{ padding: "0 20px 20px" }}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="b-lab">Lab</label>
                  <select id="b-lab" value={form.labId} onChange={(e) => setForm({ ...form, labId: e.target.value })} required>
                    <option value="">Pilih lab</option>
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.kode} - {l.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="b-tanggal">Tanggal</label>
                  <input id="b-tanggal" className="input" type="date" value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="b-mulai">Mulai</label>
                  <input id="b-mulai" className="input" type="time" value={form.jamMulai} onChange={(e) => setForm({ ...form, jamMulai: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="b-selesai">Selesai</label>
                  <input id="b-selesai" className="input" type="time" value={form.jamSelesai} onChange={(e) => setForm({ ...form, jamSelesai: e.target.value })} required />
                </div>
              </div>

              {checking && <p className="field-hint">Memeriksa ketersediaan…</p>}
              {!checking && availability && (
                <div className={`alert ${availability.ok ? "alert-success" : "alert-danger"}`} style={{ margin: 0 }}>
                  {availability.ok ? "Slot tersedia." : availability.reason}
                </div>
              )}

              <div className="field">
                <label htmlFor="b-keperluan">Keperluan</label>
                <input id="b-keperluan" className="input" value={form.keperluan} onChange={(e) => setForm({ ...form, keperluan: e.target.value })} required />
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="b-peserta">Jumlah peserta</label>
                  <input id="b-peserta" className="input" type="number" min={1} value={form.jumlahPeserta} onChange={(e) => setForm({ ...form, jumlahPeserta: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="b-khusus">Kebutuhan khusus</label>
                  <input id="b-khusus" className="input" value={form.kebutuhanKhusus} onChange={(e) => setForm({ ...form, kebutuhanKhusus: e.target.value })} />
                </div>
              </div>
              <button className="btn" type="submit" disabled={availability?.ok === false || checking}>
                <Icon name="booking" size={15} /> Kirim pengajuan
              </button>
            </form>
          </div>
        )}
        <div className="card">
          <h2 className="card-title">Ringkasan</h2>
          <p className="card-note" style={{ marginBottom: 14 }}>
            {bookings.length} pengajuan pada tampilan ini.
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
          <hr className="divider" />
          <p className="field-hint" style={{ margin: 0 }}>
            Peminjaman hanya dapat disetujui bila tidak bentrok dengan jadwal praktikum pada lab, hari, dan jam yang sama.
          </p>
        </div>
      </div>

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
              <th>Peminjam</th>
              <th>Lab</th>
              <th>Tanggal</th>
              <th>Jam</th>
              <th>Keperluan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7}>
                  <div className="skeleton" style={{ height: 30 }} />
                </td>
              </tr>
            ) : bookings.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="empty">
                    <Icon name="booking" size={24} />
                    <p className="empty-title">Belum ada peminjaman</p>
                    <p className="empty-text">Pengajuan baru akan muncul di sini.</p>
                  </div>
                </td>
              </tr>
            ) : (
              visibleBookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    {b.peminjam?.nama || b.namaPeminjam || "-"}
                    {!b.peminjam && b.namaPeminjam && (
                      <span className="badge badge-muted" style={{ marginLeft: 6 }}>Publik</span>
                    )}
                  </td>
                  <td className="num">{b.lab?.kode}</td>
                  <td>{new Date(b.tanggal).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}</td>
                  <td className="num">
                    {b.jamMulai}–{b.jamSelesai}
                  </td>
                  <td>
                    <button className="btn btn-ghost btn-sm" onClick={() => setDetail(b)} style={{ paddingLeft: 0 }}>
                      {b.keperluan}
                    </button>
                  </td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[b.status]}`}>{STATUS_LABEL[b.status]}</span>
                  </td>
                  <td>
                    <div className="table-actions">
                      {isCoord && b.status === "DIAJUKAN" && (
                        <>
                          <button className="btn btn-sm" onClick={() => approve(b.id)}>
                            Setujui
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => setRejectId(b.id)}>
                            Tolak
                          </button>
                        </>
                      )}
                      {isCoord && b.status === "DISETUJUI" && (
                        <button className="btn btn-secondary btn-sm" onClick={() => complete(b.id)}>
                          Selesai
                        </button>
                      )}
                      {(b.peminjam?.email === me?.email || isCoord) && ["DIAJUKAN", "DISETUJUI"].includes(b.status) && (
                        <button className="btn btn-ghost btn-sm" onClick={() => cancel(b.id)}>
                          Batalkan
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && bookings.length > pageSize && (
        <Pagination
          total={bookings.length}
          page={currentPage}
          pageSize={pageSize}
          onChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
        />
      )}

      {detail && (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={detail.keperluan}
          eyebrow="Detail peminjaman"
          subtitle={`${detail.lab?.kode || "Lab"} · ${new Date(detail.tanggal).toLocaleDateString("id-ID")} · ${detail.jamMulai}–${detail.jamSelesai}`}
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>
              Tutup
            </button>
          }
        >
          <div style={{ display: "grid", gap: 8, fontSize: 14 }}>
            <div>
              <strong>Peminjam:</strong>{" "}
              {detail.peminjam
                ? `${detail.peminjam.nama} (${detail.peminjam.email})`
                : `${detail.namaPeminjam || "-"}${detail.emailPeminjam ? ` (${detail.emailPeminjam})` : ""}`}
              {!detail.peminjam && detail.namaPeminjam && (
                <span className="badge badge-muted" style={{ marginLeft: 6 }}>Publik</span>
              )}
            </div>
            {!detail.peminjam && (detail.noWhatsapp || detail.nim) && (
              <div>
                <strong>Kontak:</strong> {detail.noWhatsapp || "-"} · NIM {detail.nim || "-"}
              </div>
            )}
            {detail.kodePengajuan && (
              <div>
                <strong>Kode pengajuan:</strong> <code>{detail.kodePengajuan}</code>
              </div>
            )}
            <div>
              <strong>Peserta:</strong> {detail.jumlahPeserta || "-"}
            </div>
            <div>
              <strong>Kebutuhan khusus:</strong> {detail.kebutuhanKhusus || "-"}
            </div>
            <div>
              <strong>Diproses oleh:</strong> {detail.pemroses?.nama || "belum diproses"}
            </div>
            {detail.alasanKeputusan && (
              <div>
                <strong>Alasan keputusan:</strong> {detail.alasanKeputusan}
              </div>
            )}
          </div>
        </Modal>
      )}

      {rejectId && (
        <Modal
          open
          onClose={() => { setRejectId(null); setAlasan(""); }}
          title="Alasan penolakan"
          eyebrow="Keputusan peminjaman"
          subtitle="Jelaskan alasan agar peminjam dapat menyesuaikan."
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
              <button type="button" className="btn btn-danger" onClick={() => reject(rejectId)}>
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
              placeholder="Jelaskan alasan agar peminjam dapat menyesuaikan."
            />
          </div>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}
