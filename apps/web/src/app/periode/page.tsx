"use client";

import { useCallback, useEffect, useState } from "react";
import { api, periodeStorageKey } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { useConfirm } from "@/components/Modal";
import { fmtDate } from "@/lib/format";

type PeriodeForm = {
  id?: string;
  nama: string;
  kode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  status: "AKTIF" | "NONAKTIF";
  isCurrent: boolean;
};

const EMPTY: PeriodeForm = {
  nama: "",
  kode: "",
  tanggalMulai: "",
  tanggalSelesai: "",
  status: "AKTIF",
  isCurrent: false,
};

function inputDate(value?: string | null) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

/** Halaman manajemen periode akademik: CRUD periode dan pengaturan periode aktif. */
export default function PeriodePage() {
  const [periode, setPeriode] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [form, setForm] = useState<PeriodeForm | null>(null);
  const [saving, setSaving] = useState(false);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPeriode(await api<any[]>("/periode"));
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setMsg(null);
    setForm({ ...EMPTY });
  }

  function openEdit(item: any) {
    setMsg(null);
    setForm({
      id: item.id,
      nama: item.nama ?? "",
      kode: item.kode ?? "",
      tanggalMulai: inputDate(item.tanggalMulai),
      tanggalSelesai: inputDate(item.tanggalSelesai),
      status: item.status === "NONAKTIF" ? "NONAKTIF" : "AKTIF",
      isCurrent: !!item.isCurrent,
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    try {
      const body = {
        nama: form.nama.trim(),
        tanggalMulai: form.tanggalMulai,
        tanggalSelesai: form.tanggalSelesai,
        status: form.status,
        isCurrent: form.isCurrent,
        ...(form.id ? {} : { kode: form.kode.trim() }),
      };
      if (form.id) {
        await api(`/periode/${form.id}`, { method: "PUT", body });
        setMsg({ type: "success", text: `Periode ${form.nama} diperbarui.` });
      } else {
        await api("/periode", { method: "POST", body });
        setMsg({ type: "success", text: `Periode ${form.nama} ditambahkan.` });
      }
      setForm(null);
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function setCurrent(item: any) {
    const ok = await confirm({
      title: "Jadikan periode aktif",
      message: `Jadikan ${item.nama} sebagai periode aktif? Pilihan periode di sidebar akan mengikuti.`,
      confirmLabel: "Jadikan aktif",
    });
    if (!ok) return;
    try {
      await api(`/periode/${item.id}/current`, { method: "POST" });
      try {
        localStorage.setItem(
          periodeStorageKey(localStorage.getItem("labops.userRole") || undefined),
          item.id,
        );
      } catch {
        /* localStorage tidak tersedia */
      }
      // Beri tahu semua halaman untuk memuat ulang data sesuai periode baru
      try {
        window.dispatchEvent(
          new CustomEvent("labops:periode-changed", { detail: { periodeId: item.id } }),
        );
      } catch {
        /* abaikan */
      }
      setMsg({ type: "success", text: `${item.nama} kini menjadi periode aktif.` });
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function remove(item: any) {
    const ok = await confirm({
      title: "Hapus periode",
      message: `Hapus ${item.nama}? Periode yang masih memiliki jadwal, mata kuliah, atau absensi tidak dapat dihapus.`,
      confirmLabel: "Hapus",
    });
    if (!ok) return;
    try {
      await api(`/periode/${item.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `Periode ${item.nama} dihapus.` });
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const aktif = periode.filter((p) => p.isCurrent).length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Periode</h1>
          <p className="page-subtitle">
            Kelola periode akademik. Periode aktif menjadi acuan jadwal, mata kuliah, dan absensi.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={openCreate}>
            <Icon name="plus" size={16} /> Tambah periode
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Total periode
          </span>
          <span className="ops-stat-value">{periode.length}</span>
          <span className="ops-stat-note">periode tersimpan</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="check" size={14} /> Periode aktif
          </span>
          <span className="ops-stat-value">{aktif}</span>
          <span className="ops-stat-note">acuan data saat ini</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Mata kuliah
          </span>
          <span className="ops-stat-value">
            {periode.reduce((sum, p) => sum + (p._count?.mataKuliah ?? 0), 0)}
          </span>
          <span className="ops-stat-note">tertaut ke periode</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="attendance" size={14} /> Absensi
          </span>
          <span className="ops-stat-value">
            {periode.reduce((sum, p) => sum + (p._count?.attendance ?? 0), 0)}
          </span>
          <span className="ops-stat-note">catatan kehadiran</span>
        </div>
      </div>

      {form && (
        <div className="card reveal" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div>
              <h2 className="card-title">{form.id ? "Ubah periode" : "Periode baru"}</h2>
              <p className="card-note">
                {form.id
                  ? "Kode periode tidak dapat diubah agar riwayat tetap konsisten."
                  : "Gunakan kode unik, misalnya 202627-GANJIL."}
              </p>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setForm(null)} type="button">
              <Icon name="close" size={14} /> Tutup
            </button>
          </div>
          <form onSubmit={save}>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Nama periode</span>
                <input
                  className="input"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  placeholder="2026/2027 Ganjil"
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Kode</span>
                <input
                  className="input mono"
                  value={form.kode}
                  onChange={(e) => setForm({ ...form, kode: e.target.value })}
                  placeholder="202627-GANJIL"
                  required
                  disabled={!!form.id}
                />
              </label>
              <label className="field">
                <span className="field-label">Tanggal mulai</span>
                <input
                  type="date"
                  className="input"
                  value={form.tanggalMulai}
                  onChange={(e) => setForm({ ...form, tanggalMulai: e.target.value })}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Tanggal selesai</span>
                <input
                  type="date"
                  className="input"
                  value={form.tanggalSelesai}
                  onChange={(e) => setForm({ ...form, tanggalSelesai: e.target.value })}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Status</span>
                <select
                  className="input"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as "AKTIF" | "NONAKTIF" })}
                >
                  <option value="AKTIF">Aktif</option>
                  <option value="NONAKTIF">Nonaktif</option>
                </select>
              </label>
              <label className="field" style={{ justifyContent: "flex-end" }}>
                <span className="field-label">Periode aktif</span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 38 }}>
                  <input
                    type="checkbox"
                    checked={form.isCurrent}
                    onChange={(e) => setForm({ ...form, isCurrent: e.target.checked })}
                  />
                  <span className="card-note" style={{ margin: 0 }}>
                    Jadikan acuan data saat ini
                  </span>
                </span>
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <button className="btn" type="submit" disabled={saving}>
                {saving ? "Menyimpan…" : form.id ? "Simpan perubahan" : "Tambah periode"}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setForm(null)}>
                Batal
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card card-flush reveal reveal-2">
        <div className="card-head">
          <div>
            <h2 className="card-title">Daftar periode</h2>
            <p className="card-note">Hanya satu periode yang dapat menjadi acuan aktif.</p>
          </div>
          <span className="badge badge-muted">{periode.length} periode</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Kode</th>
                <th>Mulai</th>
                <th>Selesai</th>
                <th>Status</th>
                <th>Data terkait</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty" style={{ padding: 24 }}>
                      <p className="empty-text">Memuat periode…</p>
                    </div>
                  </td>
                </tr>
              ) : periode.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty" style={{ padding: 24 }}>
                      <p className="empty-title">Belum ada periode</p>
                      <p className="empty-text">Tambahkan periode untuk mulai mengelola data akademik.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                periode.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="num" style={{ fontWeight: 600 }}>
                        {item.nama}
                      </div>
                      {item.isCurrent && (
                        <span className="badge badge-success" style={{ marginTop: 4 }}>
                          Aktif
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-muted mono">{item.kode}</span>
                    </td>
                    <td className="num">{fmtDate(item.tanggalMulai)}</td>
                    <td className="num">{fmtDate(item.tanggalSelesai)}</td>
                    <td>
                      <span className={`badge ${item.status === "AKTIF" ? "badge-success" : "badge-muted"}`}>
                        {item.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="num">
                      {item._count?.schedules ?? 0} jadwal · {item._count?.mataKuliah ?? 0} MK ·{" "}
                      {item._count?.attendance ?? 0} absensi
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {!item.isCurrent && (
                          <button className="btn btn-secondary btn-sm" onClick={() => setCurrent(item)}>
                            <Icon name="check" size={13} /> Aktifkan
                          </button>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(item)}>
                          <Icon name="edit" size={13} /> Ubah
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => remove(item)}>
                          <Icon name="trash" size={13} /> Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {dialog}
    </>
  );
}
