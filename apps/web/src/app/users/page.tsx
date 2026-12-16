"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { downloadExcel } from "@/lib/export";
import { initials } from "@/lib/format";
import { subRoleLabel, isPerPeriodeRole, SCOPE_LABEL } from "@/lib/roles";

const ROLE_PERMANEN = [
  { value: "ADMIN_SYSTEM", label: "Admin sistem" },
  { value: "COORDINATOR", label: "Koordinator lab" },
  { value: "KAPRODI", label: "Kepala Prodi" },
  { value: "LEADER", label: "Pimpinan" },
  { value: "USER", label: "Pengguna umum (dosen/mahasiswa)" },
];
const ROLE_PERIODE = [
  { value: "INSTRUKTUR", label: "Instruktur" },
  { value: "ASISTEN_DOSEN", label: "Asisten dosen" },
];
const ROLES = [...ROLE_PERMANEN, ...ROLE_PERIODE];
const SUB_ROLES = [
  { value: "DOSEN", label: "Dosen" },
  { value: "MAHASISWA", label: "Mahasiswa" },
];
const ROLE_BADGE: Record<string, string> = {
  ADMIN_SYSTEM: "badge-danger",
  COORDINATOR: "badge-info",
  LEADER: "badge-success",
  USER: "badge-muted",
  INSTRUKTUR: "badge-info",
  ASISTEN_DOSEN: "badge-warning",
  KAPRODI: "badge-success",
};
const SCOPE_BADGE: Record<string, string> = {
  TETAP: "badge-plain",
  PER_PERIODE: "badge-warning",
};

const EMPTY = {
  nama: "",
  email: "",
  password: "",
  role: "USER",
  periodeId: "",
  subRoles: ["MAHASISWA"] as string[],
};

/** Halaman manajemen pengguna: daftar, CRUD, dan reset sandi akun. */
export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPeriode, setFilterPeriode] = useState("");
  const [kelompok, setKelompok] = useState<"PER_PERIODE" | "TETAP">("PER_PERIODE");
  const [periodes, setPeriodes] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(EMPTY);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [resetUser, setResetUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({ pageSize: "100", scope: kelompok });
      const params = new URLSearchParams(per as Record<string, string>);
      if (filterRole) params.set("role", filterRole);
      if (filterStatus) params.set("status", filterStatus);
      if (filterPeriode) params.set("periodeId", filterPeriode);
      setUsers(await api<any[]>(`/users?${params.toString()}`));
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [filterRole, filterStatus, filterPeriode, kelompok, getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api<any[]>("/periode")
      .then((rows) => setPeriodes(rows || []))
      .catch(() => setPeriodes([]));
  }, []);

  // Muat ulang pengguna saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.nama?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q));
  }, [users, search]);

  const jumlahPeriode = useMemo(
    () => users.filter((u) => u.scope === "PER_PERIODE").length,
    [users],
  );
  const jumlahPeriodeNonaktif = useMemo(
    () => users.filter((u) => u.scope === "PER_PERIODE" && u.status === "INACTIVE").length,
    [users],
  );
  const jumlahTanpaPeriode = useMemo(
    () => users.filter((u) => u.scope === "PER_PERIODE" && !u.periodeId).length,
    [users],
  );
  const periodeSelesaiHariIni = useMemo(
    () =>
      users.filter((u) => {
        if (!u.periode?.tanggalSelesai) return false;
        return new Date(u.periode.tanggalSelesai).getTime() < Date.now();
      }).length,
    [users],
  );

  const hasFilter = Boolean(search || filterRole || filterStatus || filterPeriode);

  function exportUsers() {
    if (visible.length === 0) return;
    void downloadExcel(
      "pengguna-lab.xlsx",
      visible.map((u) => ({
        nama: u.nama,
        email: u.email,
        kelompok: SCOPE_LABEL[u.scope as keyof typeof SCOPE_LABEL] || u.scope,
        role: ROLES.find((r) => r.value === u.role)?.label || u.role,
        subRoles: (u.subRoles || [])
          .map((s: string) => subRoleLabel(s))
          .join(", "),
        periode: u.periode?.nama || "-",
        statusPeriode: u.periode?.status || "-",
        status: u.status === "ACTIVE" ? "Aktif" : "Nonaktif",
      })),
      {
        title: "Daftar Pengguna Lab",
        columns: [
          { key: "nama", header: "Nama", width: 26 },
          { key: "email", header: "Email", width: 32 },
          { key: "kelompok", header: "Kelompok", width: 16 },
          { key: "role", header: "Peran", width: 16 },
          { key: "subRoles", header: "Sub-peran", width: 18 },
          { key: "periode", header: "Periode", width: 20 },
          { key: "statusPeriode", header: "Status periode", width: 14 },
          { key: "status", header: "Status", width: 10 },
        ],
      },
    );
  }

  function clearFilters() {
    setSearch("");
    setFilterRole("");
    setFilterStatus("");
    setFilterPeriode("");
  }

  function openForm() {
    setForm(EMPTY);
    setShowForm(true);
  }

  function closeForm() {
    setForm(EMPTY);
    setShowForm(false);
  }

  function toggleSubRole(value: string) {
    setForm((prev: any) => ({
      ...prev,
      subRoles: prev.subRoles.includes(value) ? prev.subRoles.filter((s: string) => s !== value) : [...prev.subRoles, value],
    }));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      // Jika role adalah INSTRUKTUR/ASISTEN_DOSEN, subRoles dikosongkan (role langsung)
      const body = { ...form };
      if (body.role === "INSTRUKTUR" || body.role === "ASISTEN_DOSEN") {
        body.subRoles = [];
        if (!body.periodeId) {
          setMsg({ type: "danger", text: "Pilih periode untuk akun instruktur/asisten dosen." });
          return;
        }
      } else {
        body.periodeId = "";
      }
      await api("/users", { method: "POST", body });
      setMsg({ type: "success", text: `Akun ${form.email} dibuat.` });
      closeForm();
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function runSync() {
    setSyncing(true);
    setMsg(null);
    try {
      const hasil = await api<{ nonaktif: number; aktif: number }>("/users/periode-sync", { method: "POST", body: {} });
      setMsg({
        type: "success",
        text: `Sinkronisasi selesai: ${hasil.aktif} akun diaktifkan kembali, ${hasil.nonaktif} akun dinonaktifkan karena periode berakhir.`,
      });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSyncing(false);
    }
  }

  async function activate(user: any) {
    try {
      await api(`/users/${user.id}/activate`, {
        method: "PATCH",
        body: user.periodeId ? { periodeId: user.periodeId } : {},
      });
      setMsg({ type: "success", text: `Akun ${user.nama} diaktifkan kembali.` });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function resetPassword() {
    if (!resetUser) return;
    if (newPassword.length < 6) {
      setMsg({ type: "danger", text: "Kata sandi minimal 6 karakter." });
      return;
    }
    try {
      await api(`/users/${resetUser.id}/reset-password`, { method: "PATCH", body: { password: newPassword } });
      setMsg({ type: "success", text: `Kata sandi ${resetUser.nama} berhasil diubah.` });
      setResetUser(null);
      setNewPassword("");
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function deactivate(user: any) {
    const ok = await confirm({
      title: "Nonaktifkan akun",
      message: `Nonaktifkan akun ${user.nama}? Pengguna langsung kehilangan akses.`,
      confirmLabel: "Nonaktifkan",
    });
    if (!ok) return;
    try {
      await api(`/users/${user.id}/deactivate`, { method: "PATCH" });
      setMsg({ type: "success", text: `Akun ${user.nama} dinonaktifkan.` });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengguna</h1>
          <p className="page-subtitle">Akun, peran, dan sub-peran. Perubahan peran berlaku pada permintaan berikutnya.</p>
        </div>
        <div className="page-actions">
          <button
            className="btn btn-secondary"
            onClick={exportUsers}
            disabled={visible.length === 0}
          >
            <Icon name="report" size={16} /> Ekspor Excel
          </button>
          <button className="btn" onClick={openForm}>
            <Icon name="plus" size={16} /> Tambah pengguna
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
            <span className="ops-stat-icon"><Icon name="users" size={14} /></span> Total akun
          </span>
          <span className="ops-stat-value">{users.length}</span>
          <span className="ops-stat-note">sesuai filter periode terpilih</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="shield" size={14} /></span> Pengguna tetap
          </span>
          <span className="ops-stat-value">
            {users.length - jumlahPeriode}
          </span>
          <span className="ops-stat-note">admin, koordinator, kaprodi, pimpinan, dosen & mahasiswa</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="staff" size={14} /></span> Pengguna periode
          </span>
          <span className="ops-stat-value">{jumlahPeriode}</span>
          <span className="ops-stat-note">instruktur & asisten dosen terikat periode</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="prodi" size={14} /></span> Nonaktif otomatis
          </span>
          <span className="ops-stat-value">{jumlahPeriodeNonaktif}</span>
          <span className="ops-stat-note">
            {periodeSelesaiHariIni > 0
              ? `${periodeSelesaiHariIni} akun memiliki periode yang sudah berakhir`
              : "semua periode masih berjalan"}
          </span>
        </div>
      </div>

      <div className="adm-toolbar reveal" style={{ gap: 8, flexWrap: "wrap" }}>
        <div className="segmented" role="tablist" aria-label="Kelompok pengguna">
          <button
            type="button"
            role="tab"
            aria-selected={kelompok === "PER_PERIODE"}
            className={`segmented-item ${kelompok === "PER_PERIODE" ? "is-active" : ""}`}
            onClick={() => {
              setKelompok("PER_PERIODE");
              setFilterRole("");
              setFilterPeriode("");
            }}
          >
            <Icon name="calendar" size={14} /> Pengguna periode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kelompok === "TETAP"}
            className={`segmented-item ${kelompok === "TETAP" ? "is-active" : ""}`}
            onClick={() => {
              setKelompok("TETAP");
              setFilterRole("");
              setFilterPeriode("");
            }}
          >
            <Icon name="shield" size={14} /> Pengguna tetap
          </button>
        </div>
        <button
          className="btn btn-secondary btn-sm"
          onClick={runSync}
          disabled={syncing}
          title="Periksa semua periode dan sesuaikan status akun per-periode sekarang"
        >
          <Icon name="refresh" size={14} /> {syncing ? "Menyinkronkan" : "Segarkan status periode"}
        </button>
      </div>

      {kelompok === "PER_PERIODE" ? (
        <div className="alert alert-info">
          Pengguna periode (instruktur & asisten dosen) terikat pada satu periode. Akunnya
          <strong> dinonaktifkan otomatis</strong> ketika periodenya berakhir atau ditandai nonaktif, dan aktif
          kembali bila periode diperpanjang atau dijadikan periode aktif. Pengguna tetap tidak terpengaruh.
        </div>
      ) : (
        <div className="alert alert-info">
          Pengguna tetap (admin sistem, koordinator, kaprodi, pimpinan, dosen & mahasiswa) tidak terikat
          periode dan tidak pernah dinonaktifkan otomatis.
        </div>
      )}
      {kelompok === "PER_PERIODE" && jumlahTanpaPeriode > 0 && (
        <div className="alert alert-warning">
          {jumlahTanpaPeriode} akun per-periode belum memiliki periode. Hubungkan akun ke periode saat membuat
          akun baru; akun lama tanpa periode tidak dinonaktifkan otomatis sampai terhubung.
        </div>
      )}

      <div className="adm-toolbar reveal">
        <div className="adm-search">
          <span className="adm-search-icon"><Icon name="search" size={15} /></span>
          <input
            id="u-search"
            className="input"
            placeholder="Cari nama atau email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari pengguna"
          />
        </div>
        <div className="adm-toolbar-group">
          <select
            id="u-filter-role"
            aria-label="Filter peran"
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
          >
            <option value="">Semua peran</option>
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          {kelompok === "PER_PERIODE" && (
            <select
              id="u-filter-periode"
              aria-label="Filter periode"
              value={filterPeriode}
              onChange={(e) => setFilterPeriode(e.target.value)}
            >
              <option value="">Semua periode</option>
              {periodes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama} {p.isCurrent ? "(periode aktif)" : p.status === "NONAKTIF" ? "(nonaktif)" : ""}
                </option>
              ))}
            </select>
          )}
          <select
            id="u-filter-status"
            aria-label="Filter status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </select>
          {hasFilter && (
            <button className="btn btn-ghost btn-sm" onClick={clearFilters}>
              <Icon name="close" size={13} /> Reset
            </button>
          )}
        </div>
        <span className="adm-count">
          {visible.length} dari {users.length} akun
        </span>
      </div>

      <div className="table-wrap">
        <table className="table adm-user-table">
          <thead>
            <tr>
              <th>Pengguna</th>
              <th>Kelompok</th>
              <th>Peran</th>
              <th>Sub-peran</th>
              <th>Periode</th>
              <th>Status</th>
              <th>Dibuat</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8}>
                  <div className="skeleton" style={{ height: 32 }} />
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <div className="empty">
                    <Icon name="users" size={24} />
                    <p className="empty-title">Tidak ada akun pada filter ini</p>
                    <p className="empty-text">Ubah kata kunci atau filter peran.</p>
                  </div>
                </td>
              </tr>
            ) : (
              visible.map((u) => (
                <tr key={u.id}>
                  <td data-label="Pengguna">
                    <div className="adm-user-cell">
                      <span className="adm-user-avatar" aria-hidden="true">
                        {initials(u.nama || "")}
                      </span>
                      <span className="adm-user-meta">
                        <span className="adm-user-name">{u.nama}</span>
                        <span className="adm-user-email" title={u.email}>
                          {u.email}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td data-label="Kelompok">
                    <span className={`badge ${SCOPE_BADGE[u.scope] || "badge-muted"}`}>
                      {SCOPE_LABEL[u.scope as keyof typeof SCOPE_LABEL] || u.scope || "Pengguna tetap"}
                    </span>
                  </td>
                  <td data-label="Peran">
                    <span className={`badge ${ROLE_BADGE[u.role] || "badge-muted"}`}>
                      {ROLES.find((r) => r.value === u.role)?.label || u.role}
                    </span>
                  </td>
                  <td data-label="Sub-peran">
                    <div className="adm-user-tags">
                      {(u.subRoles || []).length === 0 ? (
                        <span style={{ color: "var(--ink-soft)", fontSize: 14.5 }}>—</span>
                      ) : (
                        u.subRoles.map((s: string) => (
                          <span key={s} className="badge badge-plain">
                            {subRoleLabel(s)}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td data-label="Periode">
                    {u.periode && u.scope === "PER_PERIODE" ? (
                      <div className="adm-user-tags">
                        <span className="badge badge-plain" title={`${u.periode.kode} · selesai ${new Date(u.periode.tanggalSelesai).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}`}>
                          {u.periode.nama}
                        </span>
                        {u.periode.status === "NONAKTIF" && <span className="badge badge-danger">periode nonaktif</span>}
                        {u.periode.status !== "NONAKTIF" && u.periode.tanggalSelesai && new Date(u.periode.tanggalSelesai).getTime() < Date.now() && (
                          <span className="badge badge-danger">periode berakhir</span>
                        )}
                      </div>
                    ) : (
                      <span style={{ color: "var(--ink-soft)", fontSize: 14.5 }}>
                        {u.scope === "TETAP" ? "tidak terikat periode" : "—"}
                      </span>
                    )}
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${u.status === "ACTIVE" ? "badge-success" : "badge-muted"}`}>
                      {u.status === "ACTIVE"
                        ? "aktif"
                        : u.periodeNonaktifAt
                          ? "nonaktif · periode berakhir"
                          : "nonaktif"}
                    </span>
                  </td>
                  <td data-label="Dibuat" className="num">
                    <span className="adm-user-created">
                      {new Date(u.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                    </span>
                  </td>
                  <td data-label="Aksi">
                    <div className="table-actions adm-user-actions">
                      <button className="btn btn-secondary btn-sm" onClick={() => setResetUser(u)} aria-label={`Reset sandi ${u.nama}`}>
                        Reset sandi
                      </button>
                      {u.status !== "ACTIVE" && (
                        <button className="btn btn-secondary btn-sm" onClick={() => activate(u)} aria-label={`Aktifkan kembali ${u.nama}`}>
                          Aktifkan
                        </button>
                      )}
                      {u.status === "ACTIVE" && (
                        <button className="btn btn-danger btn-sm" onClick={() => deactivate(u)} aria-label={`Nonaktifkan ${u.nama}`}>
                          Nonaktifkan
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

      <Modal
        open={showForm}
        onClose={closeForm}
        title="Tambah pengguna"
        eyebrow="Akun baru"
        size="lg"
        subtitle="Gunakan email institusi. Sub-peran menentukan tampilan fungsional dosen atau mahasiswa."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={closeForm}>
              Batal
            </button>
            <button type="submit" form="user-create-form" className="btn">
              <Icon name="check" size={16} /> Simpan akun
            </button>
          </>
        }
      >
        <form id="user-create-form" onSubmit={create} className="form-grid">
          <div className="form-row">
            <label className="field">
              <span className="field-label">Nama lengkap</span>
              <input
                id="u-nama"
                data-autofocus
                className="input"
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Email</span>
              <input
                id="u-email"
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Kata sandi awal</span>
              <input
                id="u-password"
                className="input"
                type="password"
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Peran sistem</span>
              <select
                id="u-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value, periodeId: "" })}
              >
                <optgroup label="Pengguna tetap">
                  {ROLE_PERMANEN.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Pengguna periode (nonaktif otomatis saat periode berakhir)">
                  {ROLE_PERIODE.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          </div>
          {isPerPeriodeRole(form.role) && (
            <label className="field">
              <span className="field-label">Periode</span>
              <select
                id="u-periode"
                value={form.periodeId}
                onChange={(e) => setForm({ ...form, periodeId: e.target.value })}
                required
              >
                <option value="">Pilih periode…</option>
                {periodes.map((p) => {
                  const berakhir =
                    p.status === "NONAKTIF" ||
                    (p.tanggalSelesai && new Date(p.tanggalSelesai).getTime() < Date.now());
                  return (
                    <option key={p.id} value={p.id} disabled={berakhir}>
                      {p.nama}
                      {p.isCurrent ? " · periode aktif" : ""}
                      {berakhir ? " · sudah berakhir" : ""}
                    </option>
                  );
                })}
              </select>
              <p className="card-note" style={{ margin: 0, fontSize: 12.5 }}>
                Akun instruktur/asisten dosen terikat periode ini. Saat periode berakhir, akun otomatis
                dinonaktifkan dan aktif kembali jika periode diperpanjang.
              </p>
            </label>
          )}
          <div className="field">
            <span className="field-label">Sub-peran</span>
            <p className="card-note" style={{ margin: 0, fontSize: 13 }}>
              {form.role === "INSTRUKTUR" || form.role === "ASISTEN_DOSEN"
                ? "Peran pengajar langsung tidak memakai sub-peran."
                : "Pilih satu atau lebih. Sub-peran menentukan fitur dosen atau mahasiswa."}
            </p>
            {form.role !== "INSTRUKTUR" && form.role !== "ASISTEN_DOSEN" && (
              <div className="chip-row">
                {SUB_ROLES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className={`chip ${form.subRoles.includes(s.value) ? "is-active" : ""}`}
                    onClick={() => toggleSubRole(s.value)}
                    aria-pressed={form.subRoles.includes(s.value)}
                  >
                    {form.subRoles.includes(s.value) && <Icon name="check" size={12} />} {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>

      {resetUser && (
        <Modal
          open
          onClose={() => { setResetUser(null); setNewPassword(""); }}
          title={`Reset kata sandi · ${resetUser.nama}`}
          eyebrow="Akun pengguna"
          subtitle="Sampaikan kata sandi baru secara langsung; sistem tidak mengirim email."
          footer={
            <button type="button" className="btn" onClick={resetPassword} disabled={newPassword.length < 6}>
              Simpan sandi
            </button>
          }
        >
          <div className="ui-modal-field">
            <label className="ui-modal-label" htmlFor="reset-password">Kata sandi baru</label>
            <input
              id="reset-password"
              data-autofocus
              className="ui-modal-input"
              type="password"
              placeholder="Minimal 6 karakter"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}
