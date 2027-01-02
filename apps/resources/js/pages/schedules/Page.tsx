"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { useConfirm } from "@/components/Modal";
import { ScheduleGrid, hourRangeFor } from "@/components/ScheduleGrid";
import { ScheduleDetailModal } from "@/components/ScheduleDetailModal";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
// Urutan tampilan hari: Senin sampai Sabtu, Minggu di akhir.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const EMPTY_FORM = {
  labId: "",
  mataKuliahId: "",
  mataKuliah: "",
  kelas: "",
  hari: 1,
  jamMulai: "08:00",
  jamSelesai: "10:50",
  tanggalMulai: "2026-09-01",
  tanggalSelesai: "2027-01-31",
  semester: "2026/2027 Ganjil",
  jenis: "PRAKTIKUM_RUTIN",
};

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [filterLab, setFilterLab] = useState("");
  const [myOnly, setMyOnly] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [isInstruktur, setIsInstruktur] = useState(false);
  const [day, setDay] = useState<number>(() => {
    const now = new Date().getDay();
    return now === 0 || now === 6 ? 1 : now;
  });
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [form, setForm] = useState<any>(EMPTY_FORM);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const canManage = me && ["ADMIN_SYSTEM", "COORDINATOR"].includes(me.role);
  const showMineToggle = Boolean(canManage || isInstruktur);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      setMe(meRes.user);
      if (!isInstruktur && meRes.user?.role === "INSTRUKTUR") {
        setIsInstruktur(true);
        setMyOnly(true);
      }
      const params = new URLSearchParams(withPeriode({}));
      if (filterLab) params.set("labId", filterLab);
      const [sched, labList] = await Promise.all([
        myOnly ? api<any[]>(`/schedules/mine?${params.toString()}`) : api<any[]>(`/schedules?${params.toString()}`),
        api<any[]>("/labs"),
      ]);
      setSchedules(sched.filter((s) => (myOnly && filterLab ? s.labId === filterLab : true)));
      setLabs(labList);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [filterLab, myOnly, isInstruktur]);

  useEffect(() => {
    api<{ user: any }>("/auth/me").then((d) => setMe(d.user)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api("/schedules", {
        method: "POST",
        body: { ...form, hari: Number(form.hari), periodeId: getSelectedPeriodeId() || undefined },
      });
      setMsg({ type: "success", text: "Jadwal berhasil dibuat." });
      setForm({ ...EMPTY_FORM, labId: form.labId, semester: form.semester });
      setShowForm(false);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function remove(id: string) {
    const ok = await confirm({
      title: "Hapus jadwal",
      message: "Batalkan dan hapus jadwal ini?",
      confirmLabel: "Hapus jadwal",
    });
    if (!ok) return;
    try {
      await api(`/schedules/${id}`, { method: "DELETE" });
      setMsg({ type: "success", text: "Jadwal dihapus." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort(
        (a, b) =>
          a.jamMulai.localeCompare(b.jamMulai) ||
          String(a.lab?.kode || "").localeCompare(String(b.lab?.kode || "")),
      ),
    [schedules],
  );

  const grouped: Record<number, any[]> = {};
  for (const s of sortedSchedules) {
    if (!grouped[s.hari]) grouped[s.hari] = [];
    grouped[s.hari].push(s);
  }

  const daySessions = grouped[day] || [];
  const dayLabCount = new Set(daySessions.map((s) => s.labId)).size;
  const hourRange = hourRangeFor(daySessions);

  const hasFilter = Boolean(filterLab || myOnly);
  const emptyTitle = myOnly
    ? "Belum ada jadwal untuk akun ini"
    : filterLab
      ? "Tidak ada jadwal di lab ini"
      : "Belum ada jadwal";
  const emptyText = myOnly
    ? "Sesi yang Anda ampu akan tampil di sini."
    : filterLab
      ? "Coba pilih lab lain atau tampilkan semua lab."
      : "Tambahkan jadwal praktikum untuk mulai memetakan penggunaan lab.";

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Operasi laboratorium</p>
          <h1 className="page-title">Jadwal Lab</h1>
          <p className="page-subtitle">
            Peta penggunaan lab per jam, praktikum rutin, dan kegiatan khusus.
          </p>
        </div>
        <div className="page-actions">
          {canManage && (
            <button
              className={`btn ${showForm ? "btn-secondary" : ""}`}
              type="button"
              onClick={() => setShowForm((v) => !v)}
            >
              <Icon name={showForm ? "close" : "plus"} size={15} /> {showForm ? "Tutup form" : "Tambah jadwal"}
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type} alert-retry schedule-alert`} role="status">
          <span>{msg.text}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>
            Tutup
          </button>
        </div>
      )}

      {showForm && canManage && (
        <div className="card reveal adm-jadwal-form">
          <div className="card-head">
            <div>
              <h2 className="card-title">Tambah jadwal baru</h2>
              <p className="card-note">
                Isi sesi praktikum atau kegiatan khusus untuk semester aktif.
              </p>
            </div>
            <span className="badge badge-plain">semester aktif</span>
          </div>
          <form onSubmit={create} className="adm-jadwal-form-body">
            <div className="adm-jadwal-form-grid">
              <div className="field">
                <label htmlFor="s-lab">Lab</label>
                <select id="s-lab" value={form.labId} onChange={(e) => setForm({ ...form, labId: e.target.value })} required>
                  <option value="">Pilih lab</option>
                  {labs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.kode} - {l.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-mk">Mata kuliah</label>
                <input id="s-mk" className="input" value={form.mataKuliah} onChange={(e) => setForm({ ...form, mataKuliah: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-kelas">Kelas</label>
                <input id="s-kelas" className="input" value={form.kelas} onChange={(e) => setForm({ ...form, kelas: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-hari">Hari</label>
                <select id="s-hari" value={form.hari} onChange={(e) => setForm({ ...form, hari: Number(e.target.value) })}>
                  {DAY_ORDER.map((i) => (
                    <option key={i} value={i}>
                      {HARI[i]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-jenis">Jenis</label>
                <select id="s-jenis" value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value })}>
                  <option value="PRAKTIKUM_RUTIN">Praktikum rutin</option>
                  <option value="KEGIATAN_KHUSUS">Kegiatan khusus</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-mulai">Jam mulai</label>
                <input id="s-mulai" className="input" type="time" value={form.jamMulai} onChange={(e) => setForm({ ...form, jamMulai: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-selesai">Jam selesai</label>
                <input id="s-selesai" className="input" type="time" value={form.jamSelesai} onChange={(e) => setForm({ ...form, jamSelesai: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-dari">Mulai semester</label>
                <input id="s-dari" className="input" type="date" value={form.tanggalMulai} onChange={(e) => setForm({ ...form, tanggalMulai: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-sampai">Akhir semester</label>
                <input id="s-sampai" className="input" type="date" value={form.tanggalSelesai} onChange={(e) => setForm({ ...form, tanggalSelesai: e.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="s-semester">Semester</label>
                <input id="s-semester" className="input" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} required />
              </div>
            </div>
            <div className="adm-jadwal-form-actions">
              <p className="field-hint">
                Sistem menolak jadwal yang bentrok pada lab, hari, jam, dan rentang tanggal yang sama.
              </p>
              <div className="adm-jadwal-form-btns">
                <button className="btn btn-secondary" type="button" onClick={() => setShowForm(false)}>
                  Batal
                </button>
                <button className="btn btn-primary" type="submit">
                  Simpan jadwal
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <div className="schedule-toolbar">
        <div className="schedule-filter">
          <label htmlFor="admin-filter-lab">Filter lab</label>
          <select id="admin-filter-lab" value={filterLab} onChange={(e) => setFilterLab(e.target.value)}>
            <option value="">Semua lab</option>
            {labs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.kode} - {l.nama}
              </option>
            ))}
          </select>
        </div>
        <div className="schedule-toolbar-right">
          {showMineToggle && (
            <label className="schedule-mine-toggle">
              <input type="checkbox" checked={myOnly} onChange={(e) => setMyOnly(e.target.checked)} />
              Jadwal saya
            </label>
          )}
          <div className="schedule-view-toggle" role="group" aria-label="Tampilan jadwal">
            <button
              type="button"
              className={`schedule-view-btn ${view === "grid" ? "is-active" : ""}`}
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
            >
              <Icon name="calendar" size={14} /> Peta
            </button>
            <button
              type="button"
              className={`schedule-view-btn ${view === "list" ? "is-active" : ""}`}
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              <Icon name="report" size={14} /> Daftar
            </button>
          </div>
        </div>
      </div>

      {!loading && schedules.length > 0 && view === "grid" && (
        <div className="day-tabs schedule-day-tabs" aria-label="Pilih hari">
          {DAY_ORDER.map((i) => {
            const count = (grouped[i] || []).length;
            return (
              <button
                key={i}
                type="button"
                className={`day-tab ${day === i ? "is-active" : ""}`}
                aria-pressed={day === i}
                onClick={() => setDay(i)}
              >
                <span className="day-tab-name">{HARI[i]}</span>
                <span className="day-tab-count">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="card">
          {[0, 1, 2].map((i) => (
            <div className="skeleton" key={i} style={{ height: 40, marginBottom: 8 }} />
          ))}
        </div>
      ) : schedules.length === 0 ? (
        <div className="card">
          <div className="empty" style={{ padding: 40, textAlign: "center" }}>
            <Icon name="calendar" size={26} />
            <p className="empty-title">{emptyTitle}</p>
            <p className="empty-text">{emptyText}</p>
            {canManage && !hasFilter && (
              <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => setShowForm(true)}>
                <Icon name="plus" size={15} /> Tambah jadwal
              </button>
            )}
          </div>
        </div>
      ) : view === "grid" ? (
        <div className="card card-flush schedule-board reveal" style={{ marginBottom: 20 }}>
          <div className="schedule-board-head">
            <div>
              <h2 className="schedule-board-title">{HARI[day]}</h2>
              <p className="schedule-board-note">
                {daySessions.length} sesi · {dayLabCount} lab terpakai
              </p>
            </div>
            <span className="schedule-board-range">
              {String(hourRange.start).padStart(2, "0")}:00–
              {String(hourRange.end).padStart(2, "0")}:00
            </span>
          </div>
          <ScheduleGrid
            schedules={daySessions}
            labs={labs}
            hourRange={hourRange}
            emptyLabel={`Tidak ada sesi pada hari ${HARI[day]}`}
            onScheduleClick={setDetail}
          />
        </div>
      ) : (
        <div className="schedule-list">
          {DAY_ORDER.map((i) => {
            const items = grouped[i] || [];
            if (items.length === 0) return null;
            return (
              <section key={i} className="card card-flush schedule-list-card">
                <div className="schedule-list-head">
                  <h2 className="schedule-list-head-title">{HARI[i]}</h2>
                  <span className="badge badge-plain">{items.length} sesi</span>
                </div>
                <div className="table-wrap schedule-list-scroll">
                  <table className="schedule-table">
                    <thead>
                      <tr>
                        <th>Lab</th>
                        <th>Mata kuliah</th>
                        <th>Waktu</th>
                        <th>Pengampu</th>
                        <th>Jenis</th>
                        {canManage && <th aria-label="Aksi" />}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((s) => {
                        const isSpecial = s.jenis === "KEGIATAN_KHUSUS";
                        const pengampu = s.pengampuNama || s.course?.instruktur?.nama || "-";
                        const hasMeta = Boolean(s.kelas || (isSpecial && s.tanggalMulai) || s.course?.kode);
                        return (
                          <tr key={s.id} className="schedule-row">
                            <td>
                              <span className="schedule-lab-chip">{s.lab?.kode || "-"}</span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="schedule-course schedule-course-btn"
                                onClick={() => setDetail(s)}
                              >
                                {s.mataKuliah}
                              </button>
                              {hasMeta && (
                                <div className="schedule-list-meta">
                                  {s.kelas && <span>Kelas {s.kelas}</span>}
                                  {isSpecial && s.tanggalMulai && (
                                    <span>Sekali pakai {fmtDate(s.tanggalMulai)}</span>
                                  )}
                                  {s.course?.kode && <span className="mono">{s.course.kode}</span>}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className="schedule-time-chip">
                                {s.jamMulai}–{s.jamSelesai}
                              </span>
                            </td>
                            <td className="schedule-list-person">{pengampu}</td>
                            <td>
                              <span className={`badge ${isSpecial ? "badge-info" : "badge-success"}`}>
                                {isSpecial ? "Kegiatan" : "Praktikum"}
                              </span>
                            </td>
                            {canManage && (
                              <td className="schedule-list-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost-danger btn-sm btn-icon"
                                  onClick={() => remove(s.id)}
                                  title="Hapus jadwal"
                                  aria-label={`Hapus jadwal ${s.mataKuliah}`}
                                >
                                  <Icon name="trash" size={15} />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="info-card schedule-cta">
        <span className="info-icon">
          <Icon name="booking" size={20} />
        </span>
        <div className="schedule-cta-copy">
          <h3>Butuh lab di luar jadwal?</h3>
          <p className="section-note">
            Ajukan peminjaman melalui halaman pengajuan. Anda akan diminta masuk dengan akun kampus.
          </p>
        </div>
        <Link href="/informasi/peminjaman" className="btn">
          <Icon name="booking" size={15} /> Informasi peminjaman
        </Link>
      </div>

      <ScheduleDetailModal
        schedule={detail}
        onClose={() => setDetail(null)}
        canManage={Boolean(canManage)}
        onDelete={() => {
          const id = detail?.id;
          setDetail(null);
          if (id) remove(id);
        }}
      />
      {confirmDialog}
    </>
  );
}
