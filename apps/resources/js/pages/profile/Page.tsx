"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { roleLabel } from "@/lib/roles";

/** Halaman profil akun sendiri: lihat data, ubah nama/username & kata sandi. */
export default function ProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);

  // Form identitas (nama tampilan + username/email).
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Form kata sandi.
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<any>("/auth/profile");
      setProfile(data);
      setNama(data.nama || "");
      setEmail(data.email || "");
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveIdentity(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSavingIdentity(true);
    try {
      const res = await api<{ user: any }>("/auth/profile", { method: "PATCH", body: { nama, email } });
      setProfile((prev: any) => ({ ...prev, ...res.user }));
      setMsg({ type: "success", text: "Data profil berhasil disimpan." });
      // Beri tahu shell aplikasi agar nama/username di sidebar ikut diperbarui.
      window.dispatchEvent(new CustomEvent("labops:profile-changed"));
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSavingIdentity(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (newPassword !== confirmPassword) {
      setMsg({ type: "danger", text: "Konfirmasi kata sandi tidak sama." });
      return;
    }
    if (newPassword.length < 6) {
      setMsg({ type: "danger", text: "Kata sandi baru minimal 6 karakter." });
      return;
    }
    setSavingPassword(true);
    try {
      await api("/auth/password", { method: "PATCH", body: { currentPassword, newPassword } });
      setMsg({ type: "success", text: "Kata sandi berhasil diubah." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSavingPassword(false);
    }
  }

  if (loading) {
    return (
      <div className="empty">
        <p className="empty-title">Memuat profil…</p>
        <p className="empty-text">Mohon tunggu sebentar.</p>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Akun saya</p>
          <h1 className="page-title">Profil saya</h1>
          <p className="page-subtitle">
            Lihat data akun Anda, ubah nama tampilan/username, dan perbarui kata sandi.
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Data profil</h2>
            <p className="card-note">Data berikut mengikuti akun yang sedang Anda pakai.</p>
          </div>
          <span className="badge badge-info">{roleLabel(profile?.role)}</span>
        </div>
        <div className="form-row">
          <div>
            <span className="field-label">Nama lengkap</span>
            <input className="input input-locked" value={profile?.nama || "-"} readOnly />
          </div>
          <div>
            <span className="field-label">Username / email</span>
            <input className="input input-locked" value={profile?.email || "-"} readOnly />
          </div>
          <div>
            <span className="field-label">NIM</span>
            <input className="input input-locked" value={profile?.nim || "-"} readOnly />
          </div>
          <div>
            <span className="field-label">Program studi</span>
            <input className="input input-locked" value={profile?.prodi?.nama || "-"} readOnly />
          </div>
          <div>
            <span className="field-label">Peran</span>
            <input
              className="input input-locked"
              value={roleLabel(profile?.role)}
              readOnly
            />
          </div>
          <div>
            <span className="field-label">Status akun</span>
            <input
              className="input input-locked"
              value={profile?.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
              readOnly
            />
          </div>
          <div>
            <span className="field-label">Bergabung sejak</span>
            <input
              className="input input-locked"
              value={
                profile?.createdAt
                  ? new Date(profile.createdAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })
                  : "-"
              }
              readOnly
            />
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Ubah nama & username</h2>
            <p className="card-note">Username dipakai untuk masuk ke SIOLIK.</p>
          </div>
          <Icon name="edit" size={16} />
        </div>
        <form className="form-grid" onSubmit={saveIdentity}>
          <div className="form-row">
            <div>
              <label className="field-label" htmlFor="profil-nama">
                Nama lengkap
              </label>
              <input
                id="profil-nama"
                className="input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                minLength={2}
                required
              />
              <p className="field-hint">Nama ini tampil di sidebar, topbar, dan daftar pengguna.</p>
            </div>
            <div>
              <label className="field-label" htmlFor="profil-username">
                Username / email
              </label>
              <input
                id="profil-username"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <p className="field-hint">
                Bisa diisi username pendek (mis. budi.santoso) atau email lengkap.
              </p>
            </div>
          </div>
          <div className="page-actions">
            <button className="btn btn-sm" type="submit" disabled={savingIdentity}>
              {savingIdentity ? "Menyimpan…" : "Simpan perubahan"}
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Ubah kata sandi</h2>
            <p className="card-note">Konfirmasi kata sandi lama sebelum membuat yang baru.</p>
          </div>
          <Icon name="shield" size={16} />
        </div>
        <form className="form-grid" onSubmit={savePassword}>
          <div className="form-row">
            <div>
              <label className="field-label" htmlFor="profil-sandi-lama">
                Kata sandi saat ini
              </label>
              <input
                id="profil-sandi-lama"
                className="input"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="profil-sandi-baru">
                Kata sandi baru
              </label>
              <input
                id="profil-sandi-baru"
                className="input"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
              <p className="field-hint">Minimal 6 karakter dan berbeda dari sandi lama.</p>
            </div>
            <div>
              <label className="field-label" htmlFor="profil-sandi-konfirmasi">
                Ulangi kata sandi baru
              </label>
              <input
                id="profil-sandi-konfirmasi"
                className="input"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>
          </div>
          <div className="page-actions">
            <button className="btn btn-sm" type="submit" disabled={savingPassword}>
              {savingPassword ? "Menyimpan…" : "Ubah kata sandi"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}