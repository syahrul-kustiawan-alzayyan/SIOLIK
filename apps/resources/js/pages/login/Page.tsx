"use client";

import { useEffect, useState } from "react";
import { router } from "@inertiajs/react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";

/**
 * Akun instruktur mengikuti data personel terbaru di prisma/seed_personel.js.
 * Jangan pakai username instruktur01–instruktur07 lama; akun tersebut tidak
 * lagi dibuat oleh seed_personel.js dan tidak boleh dipakai sebagai demo.
 */
const INSTRUKTUR_ACCOUNTS = [
  { email: "gilang.ramadhan@labops.local", password: "instruktur123", nama: "Gilang Ramadhan, S.Kom" },
  { email: "muhamad.rizki@labops.local", password: "instruktur123", nama: "Muhamad Rizki, S.Kom" },
  { email: "syahrul.kustiawan@labops.local", password: "instruktur123", nama: "Syahrul Kustiawan, S.Kom" },
  { email: "ica.asri@labops.local", password: "instruktur123", nama: "Ica Asri Lestari, S.Kom." },
  { email: "siti.saadah@labops.local", password: "instruktur123", nama: "Siti Saadah Rahmawati, S.Kom" },
  { email: "gelar.panca@labops.local", password: "instruktur123", nama: "Gelar Panca Ginanjar, S.Kom" },
  { email: "romi.yusnandar@labops.local", password: "instruktur123", nama: "Romi Yusnandar" },
  { email: "susan.melinda@labops.local", password: "instruktur123", nama: "Susan Melinda, S.Kom" },
  { email: "shifa.nuraeni@labops.local", password: "instruktur123", nama: "Shifa Nur'aeni, S.Kom" },
  { email: "daffa.aldyananta@labops.local", password: "instruktur123", nama: "Muhammad Daffa Aldyananta, S.Kom" },
] as const;

const DEMO_ROLES = [
  { id: "admin", label: "Admin", email: "admin@labops.local", pass: "admin123" },
  { id: "koordinator", label: "Koordinator", email: "koordinator@labops.local", pass: "koord123" },
  { id: "kaprodi-tif", label: "Kaprodi TIF", email: "kaprodi-tif@labops.local", pass: "kaprodi123" },
  { id: "kaprodi-sis", label: "Kaprodi SIS", email: "kaprodi-sis@labops.local", pass: "kaprodi123" },
] as const;

export default function LoginPage() {
  const [next, setNext] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get("next");
    if (target && target.startsWith("/")) setNext(target);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/auth/login", { method: "POST", body: { email, password } });
      let fallback = "/dashboard";
      try {
        const me = await api<{ user: any }>("/auth/me");
        try {
          localStorage.setItem("labops.userRole", String(me?.user?.role || ""));
          if (me?.user?.id) localStorage.setItem("labops.userId", String(me.user.id));
        } catch {
          /* abaikan jika localStorage tidak tersedia */
        }
        if (me?.user?.role === "COORDINATOR") fallback = "/koordinator";
        else if (me?.user?.role === "KAPRODI") fallback = "/kaprodi";
        else if (me?.user?.role === "INSTRUKTUR") fallback = "/instruktur";
      } catch {
        /* tetap arahkan ke dasbor umum bila sesi belum terbaca */
      }
      router.visit(next && next.startsWith("/") ? next : fallback);
    } catch (err: any) {
      setError(err?.message || "Tidak dapat masuk. Periksa email dan kata sandi.");
    } finally {
      setLoading(false);
    }
  }

  function fillCredential(identifier: string, pass: string) {
    setEmail(identifier);
    setPassword(pass);
    setError("");
  }

  function fillRole(id: (typeof DEMO_ROLES)[number]["id"]) {
    const role = DEMO_ROLES.find((item) => item.id === id);
    if (!role) return;
    fillCredential(role.email, role.pass);
  }

  return (
    <div className="login-page">
      <div className="login-page-bg" aria-hidden="true" />
      <div className="login-page-scrim" aria-hidden="true" />

      <div className="login-stage">
        <section className="login-visual" aria-label="Informasi SIOLIK">
          <header className="login-brand">
            <img
              src="/brand/SIOLIK Digital Orbit Logo.png"
              alt="SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer"
              width={930}
              height={292}
              className="login-brand-logo"
              loading="eager"
              decoding="async"
            />
            <span className="login-brand-rule" aria-hidden="true" />
            <div className="login-brand-campus">
              <strong>Institut Teknologi Garut</strong>
              <span>Fakultas Ilmu Komputer</span>
            </div>
          </header>

          <div className="login-copy">
            <h1>
              Satu tempat untuk
              <br />
              <span>seluruh operasional lab.</span>
            </h1>
            <span className="login-copy-rule" aria-hidden="true" />
            <p>
              SIOLIK memuat jadwal, peminjaman, kendala, absensi, dan inventaris dalam satu alur,
              bukan lagi tersebar di grup chat dan spreadsheet.
            </p>

            <ul className="login-features">
              <li>
                <span className="login-feature-icon">
                  <Icon name="calendar" size={24} strokeWidth={1.9} />
                </span>
                <span>
                  Kelola jadwal praktikum
                  <br />
                  dengan mudah
                </span>
              </li>
              <li>
                <span className="login-feature-icon">
                  <Icon name="lab" size={24} strokeWidth={1.9} />
                </span>
                <span>
                  Pantau peminjaman
                  <br />
                  dan penggunaan lab
                </span>
              </li>
              <li>
                <span className="login-feature-icon">
                  <Icon name="issue" size={24} strokeWidth={1.9} />
                </span>
                <span>
                  Laporkan kendala
                  <br />
                  secara cepat
                </span>
              </li>
            </ul>
          </div>

          <footer className="login-foot">
            <img
              src="/brand/itg-building.png"
              alt=""
              width={210}
              height={119}
              className="login-foot-building"
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />
            <div className="login-foot-text">
              <strong>Institut Teknologi Garut</strong>
              <span>
                <i aria-hidden="true" /> Fakultas Ilmu Komputer
              </span>
            </div>
          </footer>
        </section>

        <main className="login-main">
          <div className="login-card">
            <div className="login-card-symbol">
              <img src="/brand/siolik-icon.png" alt="" width={96} height={96} loading="eager" decoding="async" />
            </div>
            <h2>Masuk ke SIOLIK</h2>
            <p className="login-card-sub">Gunakan akun institusi Anda.</p>
            <span className="login-card-rule" aria-hidden="true" />

            <form onSubmit={onSubmit} className="login-form" noValidate>
              <div className="login-field">
                <label htmlFor="email">
                  <Icon name="mail" size={17} />
                  Email atau username
                </label>
                <input
                  id="email"
                  type="text"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="nama@labops.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <p className="login-hint">
                  Gunakan email institusi, mis.
                  <br />
                  gilang_ramadhan@labops.local.
                </p>
              </div>

              <div className="login-field">
                <label htmlFor="password">
                  <Icon name="lock" size={17} />
                  Kata sandi
                </label>
                <div className="login-password">
                  <input
                    id="password"
                    type={showPass ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="login-eye"
                    onClick={() => setShowPass((value) => !value)}
                    aria-label={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  >
                    <Icon name={showPass ? "eye-off" : "eye"} size={20} />
                  </button>
                </div>
              </div>

              {error && (
                <div className="alert alert-danger login-alert" role="alert">
                  {error}
                </div>
              )}

              <button className="login-submit" type="submit" disabled={loading}>
                <Icon name="login" size={21} strokeWidth={2} />
                {loading ? "Memeriksa…" : "Masuk"}
              </button>
            </form>

            <div className="login-demo">
              <div className="login-demo-divider">
                <span>Akun demo</span>
              </div>
              <div className="login-demo-grid">
                {DEMO_ROLES.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    className="login-demo-btn"
                    onClick={() => fillRole(role.id)}
                  >
                    <Icon name="users" size={15} />
                    {role.label}
                  </button>
                ))}
              </div>

              <details className="login-instruktur">
                <summary>
                  <span>
                    <Icon name="info" size={16} />
                    Akun instruktur ({INSTRUKTUR_ACCOUNTS.length}) - klik untuk isi otomatis
                  </span>
                  <Icon name="chevron" size={16} className="login-instruktur-chevron" />
                </summary>
                <div className="credential-list">
                  {INSTRUKTUR_ACCOUNTS.map((account) => (
                    <button
                      key={account.email}
                      type="button"
                      className="credential-item"
                      onClick={() => fillCredential(account.email, account.password)}
                      title={`Isi formulir dengan ${account.email}`}
                    >
                      <span className="credential-identity">
                        <strong>{account.email}</strong>
                        <small>{account.nama}</small>
                      </span>
                      <code>{account.password}</code>
                    </button>
                  ))}
                </div>
              </details>

              <p className="login-server">
                <Icon name="database" size={16} />
                Server: <strong>{typeof window !== "undefined" ? window.location.host : ""}</strong>
              </p>
            </div>

            <a className="login-back" href="/">
              <Icon name="arrow-left" size={17} />
              Kembali ke halaman informasi
            </a>
          </div>
        </main>
      </div>
    </div>
  );
}
