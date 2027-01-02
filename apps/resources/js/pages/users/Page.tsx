"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { downloadExcel } from "@/lib/export";
import { initials } from "@/lib/format";
import { isPerPeriodeRole, SCOPE_LABEL } from "@/lib/roles";

type FormState = {
  id?: string;
  nama: string;
  email: string;
  username: string;
  nim: string;
  password: string;
  role: string;
  periodeId: string;
  subRoles: string[];
};

const ROLE_TETAP = [
  { value: "ADMIN_SYSTEM", label: "Admin sistem" },
  { value: "COORDINATOR", label: "Koordinator lab" },
  { value: "KAPRODI", label: "Kepala prodi" },
];
const ROLE_PERIODE = [{ value: "INSTRUKTUR", label: "Instruktur" }];
const ROLES = [...ROLE_TETAP, ...ROLE_PERIODE];
const ROLE_BADGE: Record<string, string> = {
  ADMIN_SYSTEM: "badge-danger",
  COORDINATOR: "badge-info",
  INSTRUKTUR: "badge-info",
  KAPRODI: "badge-success",
};

function emptyForm(): FormState {
  return {
    nama: "",
    email: "",
    username: "",
    nim: "",
    password: "",
    role: "INSTRUKTUR",
    periodeId: "",
    subRoles: [],
  };
}

function formFromUser(u: any): FormState {
  return {
    id: u.id,
    nama: u.nama || "",
    email: u.email || "",
    username: u.username || "",
    nim: u.nim || "",
    password: "",
    role: u.role || "INSTRUKTUR",
    periodeId: u.periodeId || (u.periode?.id ? String(u.periode.id) : ""),
    subRoles: [],
  };
}

function periodeLabel(p?: any | null) {
  if (!p) return null;
  const tanggal = p.tanggalSelesai
    ? ` · berakhir ${new Date(p.tanggalSelesai).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}`
    : "";
  return `${p.nama}${p.berjalan ? " · periode berjalan" : ""}${tanggal}`;
}

function effectiveStatus(u: any): "ACTIVE" | "INACTIVE" {
  if (u.status !== "ACTIVE") return "INACTIVE";
  if (u.scope === "PER_PERIODE" && u.periodeAktif === false) return "INACTIVE";
  return "ACTIVE";
}

export default function UsersPage() {
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPeriode, setFilterPeriode] = useState("");
  const [kelompok, setKelompok] = useState<"PER_PERIODE" | "TETAP">("PER_PERIODE");
  const [periodes, setPeriodes] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [resetUser, setResetUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, periodeRes, meRes] = await Promise.all([
        api<any[]>("/users?pageSize=100"),
        api<any[]>("/periode").catch(() => []),
        api<{ user: any }>("/auth/me").catch(() => null),
      ]);
      setAllUsers(usersRes || []);
      setPeriodes(periodeRes || []);
      setMe(meRes?.user || null);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const stats = useMemo(() => {
    const tetap = allUsers.filter((u) => u.scope === "TETAP").length;
    const periode = allUsers.filter((u) => u.scope === "PER_PERIODE").length;
    const nonaktif = allUsers.filter((u) => effectiveStatus(u) === "INACTIVE").length;
    const nonaktifOtomatis = allUsers.filter(
      (u) => u.scope === "PER_PERIODE" && u.periodeNonaktifAt !== null,
    ).length;
    const nonaktifManual = nonaktif - nonaktifOtomatis;
    return { total: allUsers.length, tetap, periode, nonaktif, nonaktifOtomatis, nonaktifManual };
  }, [allUsers]);

  const runningPeriodes = useMemo(
    () => periodes.filter((p) => p.berjalan),
    [periodes],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (u.scope !== kelompok) return false;
      if (filterRole && u.role !== filterRole) return false;
      if (filterStatus && effectiveStatus(u) !== (filterStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE")) return false;
      if (filterPeriode && u.periodeId !== filterPeriode) return false;
      if (q) {
        const hay = `${u.nama} ${u.email} ${u.username || ""} ${u.nim || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allUsers, kelompok, filterRole, filterStatus, filterPeriode, search]);

  const hasFilter = Boolean(search || filterRole || filterStatus || filterPeriode);

  function clearFilters() {
    setSearch("");
    setFilterRole("");
    setFilterStatus("");
    setFilterPeriode("");
  }

  function openCreate() {
    setForm(emptyForm());
    setFormMode("create");
    setShowForm(true);
  }

  function openEdit(user: any) {
    setForm(formFromUser(user));
    setFormMode("edit");
    setShowForm(true);
  }

  function closeForm() {
    setForm(emptyForm());
    setFormMode("create");
    setShowForm(false);
  }

  function updateForm(patch: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...patch }));
  }

  async function saveUser(e?: React.FormEvent) {
    e?.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      if (formMode === "edit" && form.id) {
        const body: any = {
          nama: form.nama,
          email: form.email,
          username: form.username || null,
          nim: form.nim || null,
          role: form.role,
          subRoles: [],
          periodeId: isPerPeriodeRole(form.role) ? form.periodeId : null,
        };
        await api(`/users/${form.id}`, { method: "PUT", body });
        setMsg({ type: "success", text: `Perubahan akun ${form.nama} disimpan.` });
      } else {
        const body: any = {
          nama: form.nama,
          email: form.email,
          username: form.username || null,
          nim: form.nim || null,
          password: form.password,
          role: form.role,
          subRoles: [],
          periodeId: isPerPeriodeRole(form.role) ? form.periodeId : null,
        };
        await api("/users", { method: "POST", body });
        setMsg({ type: "success", text: `Akun ${form.email} dibuat.` });
      }
      closeForm();
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function runSync() {
    setSyncing(true);
    setMsg(null);
    try {
      const hasil = await api<{ nonaktif: number; aktif: number }>(
        "/users/periode-sync",
        { method: "POST", body: {} },
      );
      setMsg({
        type: "success",
        text: `Sinkronisasi selesai: ${hasil.aktif} akun diaktifkan kembali, ${hasil.nonaktif} akun dinonaktifkan karena periode berakhir.`,
      });
      await load();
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

  async function deactivate(user: any) {
    const ok = await confirm({
      title: "Nonaktifkan akun",
      message: `Nonaktifkan akun ${user.nama}? Akun tetap tersimpan dan dapat diaktifkan kembali.`,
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

  async function resetPassword() {
    if (!resetUser) return;
    if (newPassword.length < 6) {
      setMsg({ type: "danger", text: "Kata sandi minimal 6 karakter." });
      return;
    }
    try {
      await api(`/users/${resetUser.id}/reset-password`, {
        method: "PATCH",
        body: { password: newPassword },
      });
      setMsg({ type: "success", text: `Kata sandi ${resetUser.nama} berhasil diubah.` });
      setResetUser(null);
      setNewPassword("");
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  function exportUsers() {
    if (visible.length === 0) return;
    void downloadExcel(
      "pengguna-lab.xlsx",
      visible.map((u) => ({
        nama: u.nama,
        username: u.username || "-",
        email: u.email,
        nim: u.nim || "-",
        kelompok: SCOPE_LABEL[u.scope as keyof typeof SCOPE_LABEL] || u.scope,
        role: ROLES.find((r) => r.value === u.role)?.label || u.role,
        periode: u.periode?.nama || "-",
        statusPeriode: u.periode?.status || "-",
        status: effectiveStatus(u) === "ACTIVE" ? "Aktif" : "Nonaktif",
      })),
      {
        title: "Daftar Pengguna Lab",
        columns: [
          { key: "nama", header: "Nama", width: 26 },
          { key: "username", header: "Username", width: 20 },
          { key: "email", header: "Email", width: 32 },
          { key: "nim", header: "NIM", width: 14 },
          { key: "kelompok", header: "Kelompok", width: 16 },
          { key: "role", header: "Peran", width: 16 },
          { key: "periode", header: "Periode", width: 20 },
          { key: "statusPeriode", header: "Status periode", width: 14 },
          { key: "status", header: "Status", width: 10 },
        ],
      },
    );
  }

  const canManage = me?.role === "ADMIN_SYSTEM" || me?.role === "COORDINATOR";
  const canSync = me?.role === "ADMIN_SYSTEM";
  const periodOptions = useMemo(
    () =>
      periodes.filter(
        (p) => p.berjalan || (formMode === "edit" && p.id === form.periodeId),
      ),
    [periodes, formMode, form.periodeId],
  );

  return (
    <>
      <div className="page-header usr-header">
        <div>
          <p className="hero-eyebrow">Manajemen data</p>
          <h1 className="page-title">Pengguna</h1>
          <p className="page-subtitle">
            Kelola akun sistem: admin, koordinator, kaprodi, dan instruktur. Akun instruktur mengikuti status periodenya secara otomatis.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-secondary" onClick={exportUsers} disabled={visible.length === 0 || loading}>
            <Icon name="report" size={16} /> Ekspor Excel
          </button>
          <button className="btn" onClick={openCreate}>
            <Icon name="plus" size={16} /> Tambah pengguna
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="usr-summary" role="region" aria-label="Ringkasan pengguna">
        <article className="usr-stat usr-stat-primary">
          <div className="usr-stat-icon">
            <Icon name="users" size={18} />
          </div>
          <div className="usr-stat-copy">
            <span className="usr-stat-label">Total akun</span>
            <span className="usr-stat-value">{stats.total}</span>
            <span className="usr-stat-note">
              {stats.tetap} tetap · {stats.periode} per-periode
            </span>
          </div>
        </article>
        <article className="usr-stat">
          <div className="usr-stat-icon">
            <Icon name="calendar" size={18} />
          </div>
          <div className="usr-stat-copy">
            <span className="usr-stat-label">Periode berjalan</span>
            <span className="usr-stat-value">{runningPeriodes.length}</span>
            <span className="usr-stat-note">
              {runningPeriodes.length > 0
                ? runningPeriodes.map((p) => p.nama).join(", ")
                : "Belum ada periode berjalan"}
            </span>
          </div>
        </article>
        <article className="usr-stat">
          <div className="usr-stat-icon">
            <Icon name="refresh" size={18} />
          </div>
          <div className="usr-stat-copy">
            <span className="usr-stat-label">Nonaktif</span>
            <span className={`usr-stat-value${stats.nonaktif > 0 ? " is-warn" : ""}`}>
              {stats.nonaktif}
            </span>
            <span className="usr-stat-note">
              {stats.nonaktifOtomatis} otomatis · {stats.nonaktifManual} manual
            </span>
          </div>
        </article>
        {canSync && (
          <button className="usr-sync" onClick={runSync} disabled={syncing} title="Periksa semua periode sekarang">
            <Icon name="refresh" size={16} /> {syncing ? "Menyinkronkan" : "Segarkan status periode"}
          </button>
        )}
      </div>

      <div className="usr-controls reveal">
        <div className="usr-tabs" role="tablist" aria-label="Kelompok pengguna">
          <button
            type="button"
            role="tab"
            aria-selected={kelompok === "PER_PERIODE"}
            className={`usr-tab${kelompok === "PER_PERIODE" ? " is-active" : ""}`}
            onClick={() => {
              setKelompok("PER_PERIODE");
              setFilterRole("");
              setFilterPeriode("");
            }}
          >
            <Icon name="calendar" size={14} />
            <span>Pengguna periode</span>
            <span className="usr-tab-count">{stats.periode}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kelompok === "TETAP"}
            className={`usr-tab${kelompok === "TETAP" ? " is-active" : ""}`}
            onClick={() => {
              setKelompok("TETAP");
              setFilterRole("");
              setFilterPeriode("");
            }}
          >
            <Icon name="shield" size={14} />
            <span>Pengguna tetap</span>
            <span className="usr-tab-count">{stats.tetap}</span>
          </button>
        </div>

        <div className="usr-toolbar">
          <div className="adm-search">
            <span className="adm-search-icon">
              <Icon name="search" size={15} />
            </span>
            <input
              id="u-search"
              className="input"
              placeholder="Cari nama, email, username, atau NIM…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cari pengguna"
            />
          </div>
          <select
            id="u-filter-role"
            aria-label="Filter peran"
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
          >
            <option value="">Semua peran</option>
            {(kelompok === "PER_PERIODE" ? ROLE_PERIODE : ROLE_TETAP).map((r) => (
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
                  {p.nama} {p.berjalan ? "(berjalan)" : p.status === "NONAKTIF" ? "(nonaktif)" : ""}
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
          <span className="adm-count">
            {visible.length} dari {allUsers.filter((u) => u.scope === kelompok).length} akun
          </span>
        </div>
      </div>

      {kelompok === "PER_PERIODE" ? (
        <div className="alert alert-info usr-notice" role="note">
          <Icon name="info" size={18} />
          <div>
            <strong>Pengguna periode</strong> terikat pada satu periode akademik. Akun instruktur
            akan <strong>dinonaktifkan otomatis</strong> saat periodenya berakhir, lalu aktif kembali bila
            periode diperpanjang.
          </div>
        </div>
      ) : (
        <div className="alert alert-info usr-notice" role="note">
          <Icon name="info" size={18} />
          <div>
            <strong>Pengguna tetap</strong> (admin, koordinator, dan kaprodi) tidak terikat
            periode dan tidak dinonaktifkan otomatis. Data dosen dan asisten dosen bukan akun pengguna.
          </div>
        </div>
      )}

      <div className="usr-table-wrap table-wrap reveal">
        <table className="table usr-table">
          <thead>
            <tr>
              <th className="usr-col-user">Pengguna</th>
              <th className="usr-col-username">Username</th>
              <th className="usr-col-role">Peran</th>
              <th className="usr-col-periode">Periode</th>
              <th className="usr-col-status">Status</th>
              <th className="usr-col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>
                  <div className="skeleton" style={{ height: 42 }} />
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="empty">
                    <Icon name="users" size={28} />
                    <p className="empty-title">Tidak ada akun pada filter ini</p>
                    <p className="empty-text">Coba ubah kata kunci atau filter, lalu muat ulang.</p>
                  </div>
                </td>
              </tr>
            ) : (
              visible.map((u) => {
                const active = effectiveStatus(u) === "ACTIVE";
                const periodBadge =
                  u.scope === "TETAP" ? (
                    <span className="badge badge-muted">Tanpa periode</span>
                  ) : u.periode ? (
                    <div className="usr-period">
                      <span className={`badge ${u.periodeAktif === false ? "badge-danger" : "badge-plain"}`}>
                        {u.periode.nama}
                      </span>
                      {u.periodeAktif === true && <span className="badge badge-info">Berjalan</span>}
                      {u.periodeAktif === false && <span className="badge badge-danger">Berakhir</span>}
                    </div>
                  ) : (
                    <span className="badge badge-warning">Belum ditautkan</span>
                  );

                return (
                  <tr key={u.id} className={active ? "" : "usr-row-inactive"}>
                    <td data-label="Pengguna">
                      <div className="usr-user">
                        <span className="usr-avatar" aria-hidden="true">
                          {initials(u.nama || "")}
                        </span>
                        <div className="usr-user-meta">
                          <span className="usr-name">{u.nama}</span>
                          {u.username && <span className="usr-username">@{u.username}</span>}
                          <span className="usr-email">{u.email}</span>
                          {u.nim && <span className="usr-nim">NIM {u.nim}</span>}
                        </div>
                        <span
                          className={`badge ${SCOPE_LABEL[u.scope] === "Pengguna periode" ? "badge-warning" : "badge-muted"} usr-scope-badge`}
                        >
                          {SCOPE_LABEL[u.scope as keyof typeof SCOPE_LABEL] || u.scope}
                        </span>
                      </div>
                    </td>
                    <td data-label="Username">
                      <span className="usr-username-cell">{u.username || "-"}</span>
                    </td>
                    <td data-label="Peran">
                      <div className="usr-role">
                        <span className={`badge ${ROLE_BADGE[u.role] || "badge-muted"}`}>
                          {ROLES.find((r) => r.value === u.role)?.label || u.role}
                        </span>
                      </div>
                    </td>
                    <td data-label="Periode">{periodBadge}</td>
                    <td data-label="Status">
                      <span className={`badge ${active ? "badge-success" : "badge-muted"}`}>
                        {active ? "Aktif" : u.periodeNonaktifAt ? "Nonaktif · periode berakhir" : "Nonaktif"}
                      </span>
                    </td>
                    <td data-label="Aksi">
                      <div className="usr-actions">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => setResetUser(u)}
                          aria-label={`Reset sandi ${u.nama}`}
                        >
                          <Icon name="lock" size={14} /> Sandi
                        </button>
                        {canManage && (
                          <button className="btn btn-secondary btn-sm" onClick={() => openEdit(u)} aria-label={`Edit ${u.nama}`}>
                            <Icon name="edit" size={14} /> Edit
                          </button>
                        )}
                        {!active ? (
                          <button
                            className="btn btn-sm usr-action-active"
                            onClick={() => activate(u)}
                            aria-label={`Aktifkan kembali ${u.nama}`}
                          >
                            <Icon name="check" size={14} /> Aktifkan
                          </button>
                        ) : (
                          canManage && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => deactivate(u)}
                              aria-label={`Nonaktifkan ${u.nama}`}
                            >
                              <Icon name="close" size={14} /> Nonaktifkan
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <Modal
          open
          onClose={closeForm}
          title={formMode === "edit" ? "Edit pengguna" : "Tambah pengguna"}
          eyebrow={formMode === "edit" ? "Ubah data akun" : "Akun baru"}
          size="lg"
          subtitle={
            formMode === "edit"
              ? "Perubahan peran atau periode memperbarui status otomatis sesuai kelompok akun."
              : "Gunakan email institusi. Akun instruktur terikat pada satu periode akademik."
          }
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={closeForm}>
                Batal
              </button>
              <button type="submit" form="user-form" className="btn" disabled={saving}>
                <Icon name="check" size={16} /> {formMode === "edit" ? "Simpan perubahan" : "Simpan akun"}
              </button>
            </>
          }
        >
          <form id="user-form" onSubmit={saveUser} className="usr-form" noValidate>
            <div className="usr-form-grid">
              <div className="field">
                <label className="field-label" htmlFor="u-nama">
                  Nama lengkap
                </label>
                <input
                  id="u-nama"
                  data-autofocus
                  className="input"
                  value={form.nama}
                  onChange={(e) => updateForm({ nama: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="u-email">
                  Email
                </label>
                <input
                  id="u-email"
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(e) => updateForm({ email: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="u-username">
                  Username
                </label>
                <input
                  id="u-username"
                  className="input"
                  value={form.username}
                  onChange={(e) => updateForm({ username: e.target.value })}
                  placeholder="Opsional"
                />
                <p className="field-hint">Digunakan sebagai nama masuk. Kosongkan jika menggunakan email.</p>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="u-nim">
                  NIM
                </label>
                <input
                  id="u-nim"
                  className="input"
                  value={form.nim}
                  onChange={(e) => updateForm({ nim: e.target.value })}
                  placeholder="Opsional"
                />
              </div>
              {formMode === "create" && (
                <div className="field">
                  <label className="field-label" htmlFor="u-password">
                    Kata sandi awal
                  </label>
                  <input
                    id="u-password"
                    className="input"
                    type="password"
                    minLength={6}
                    value={form.password}
                    onChange={(e) => updateForm({ password: e.target.value })}
                    required
                  />
                  <p className="field-error">Minimal 6 karakter.</p>
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="u-role">
                  Peran sistem
                </label>
                <select
                  id="u-role"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value;
                    const isPeriod = isPerPeriodeRole(role);
                    updateForm({
                      role,
                      periodeId: isPeriod ? form.periodeId : "",
                      subRoles: [],
                    });
                  }}
                >
                  <optgroup label="Pengguna tetap">
                    {ROLE_TETAP.map((r) => (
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
              </div>
              {isPerPeriodeRole(form.role) && (
                <div className="field">
                  <label className="field-label" htmlFor="u-periode">
                    Periode
                  </label>
                  <select
                    id="u-periode"
                    value={form.periodeId}
                    onChange={(e) => updateForm({ periodeId: e.target.value })}
                    required
                  >
                    <option value="">Pilih periode…</option>
                    {periodOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {periodeLabel(p)}
                      </option>
                    ))}
                  </select>
                  <p className="card-note">Akun akan otomatis nonaktif saat periode berakhir.</p>
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}

      {resetUser && (
        <Modal
          open
          onClose={() => {
            setResetUser(null);
            setNewPassword("");
          }}
          title={`Reset kata sandi · ${resetUser.nama}`}
          eyebrow="Akun pengguna"
          subtitle="Sampaikan kata sandi baru secara langsung; sistem tidak mengirim email."
          footer={
            <button
              type="button"
              className="btn"
              onClick={resetPassword}
              disabled={newPassword.length < 6}
            >
              Simpan sandi
            </button>
          }
        >
          <div className="ui-modal-field">
            <label className="ui-modal-label" htmlFor="reset-password">
              Kata sandi baru
            </label>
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
