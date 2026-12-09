"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { downloadExcel } from "@/lib/export";

const ROLES = [
  { value: "USER", label: "Pengguna" },
  { value: "COORDINATOR", label: "Koordinator" },
  { value: "LEADER", label: "Pimpinan" },
  { value: "ADMIN_SYSTEM", label: "Admin sistem" },
  { value: "INSTRUKTUR", label: "Instruktur" },
  { value: "ASISTEN_DOSEN", label: "Asisten Dosen" },
];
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
};

const EMPTY = { nama: "", email: "", password: "", role: "USER", subRoles: ["MAHASISWA"] as string[] };

function initials(name: string) {
  return name
    .replace(/[^\p{L}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(EMPTY);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [resetUser, setResetUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({ pageSize: "100" });
      const params = new URLSearchParams(per as Record<string, string>);
      if (filterRole) params.set("role", filterRole);
      if (filterStatus) params.set("status", filterStatus);
      setUsers(await api<any[]>(`/users?${params.toString()}`));
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [filterRole, filterStatus, getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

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

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const u of users) map[u.role] = (map[u.role] || 0) + 1;
    return map;
  }, [users]);

  const hasFilter = Boolean(search || filterRole || filterStatus);

  function exportUsers() {
    if (visible.length === 0) return;
    void downloadExcel(
      "pengguna-lab.xlsx",
      visible.map((u) => ({
        nama: u.nama,
        email: u.email,
        role: ROLES.find((r) => r.value === u.role)?.label || u.role,
        subRoles: (u.subRoles || [])
          .map((s: string) => SUB_ROLES.find((r) => r.value === s)?.label || s)
          .join(", "),
        status: u.status === "ACTIVE" ? "Aktif" : "Nonaktif",
      })),
      {
        title: "Daftar Pengguna Lab",
        columns: [
          { key: "nama", header: "Nama", width: 28 },
          { key: "email", header: "Email", width: 34 },
          { key: "role", header: "Peran", width: 18 },
          { key: "subRoles", header: "Sub-peran", width: 20 },
          { key: "status", header: "Status", width: 12 },
        ],
      },
    );
  }

  function clearFilters() {
    setSearch("");
    setFilterRole("");
    setFilterStatus("");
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
      }
      await api("/users", { method: "POST", body });
      setMsg({ type: "success", text: `Akun ${form.email} dibuat.` });
      closeForm();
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
          <span className="ops-stat-note">maksimal 100 akun terbaru</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="shield" size={14} /></span> Pengelola &amp; pimpinan
          </span>
          <span className="ops-stat-value">
            {(counts.ADMIN_SYSTEM || 0) + (counts.COORDINATOR || 0) + (counts.LEADER || 0)}
          </span>
          <span className="ops-stat-note">admin, koordinator, pimpinan</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="staff" size={14} /></span> Instruktur &amp; asdos
          </span>
          <span className="ops-stat-value">{(counts.INSTRUKTUR || 0) + (counts.ASISTEN_DOSEN || 0)}</span>
          <span className="ops-stat-note">peran pengajar langsung</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="prodi" size={14} /></span> Pengguna biasa
          </span>
          <span className="ops-stat-value">{counts.USER || 0}</span>
          <span className="ops-stat-note">dosen &amp; mahasiswa</span>
        </div>
      </div>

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
              <th>Peran</th>
              <th>Sub-peran</th>
              <th>Status</th>
              <th>Dibuat</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>
                  <div className="skeleton" style={{ height: 32 }} />
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={6}>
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
                            {SUB_ROLES.find((x) => x.value === s)?.label || s}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${u.status === "ACTIVE" ? "badge-success" : "badge-muted"}`}>
                      {u.status === "ACTIVE" ? "aktif" : "nonaktif"}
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
              <select id="u-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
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
