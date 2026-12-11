"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, API_BASE } from "@/lib/api";
import { BrandFull } from "@/components/Brand";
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
  const router = useRouter();
  const [next, setNext] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [instrukturOpen, setInstrukturOpen] = useState(false);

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
        if (me?.user?.role === "COORDINATOR") fallback = "/koordinator";
        else if (me?.user?.role === "KAPRODI") fallback = "/kaprodi";
        else if (["INSTRUKTUR", "ASISTEN_DOSEN"].includes(me?.user?.role)) fallback = "/instruktur";
      } catch {
        /* tetap arahkan ke dasbor umum bila sesi belum terbaca */
      }
      router.push(next && next.startsWith("/") ? next : fallback);
      router.refresh();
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
    const r = DEMO_ROLES.find((x) => x.id === id);
    if (!r) return;
    fillCredential(r.email, r.pass);
  }

  return (
    <div className="login-page">
      <section className="login-visual" aria-label="Informasi SIOLIK">
        <div className="login-visual-bg" />
        <div className="login-visual-circuit" aria-hidden="true">
          <svg viewBox="0 0 220 170" fill="none">
            <path d="M5 38h55l24-24h53l20 20h58M28 95h40l25-25h50l28-28h42M115 165v-35l28-28h48" stroke="#13d8f0" strokeWidth={2} />
            <g fill="#13d8f0">
              <circle cx={5} cy={38} r={4} />
              <circle cx={215} cy={34} r={4} />
              <circle cx={28} cy={95} r={4} />
              <circle cx={115} cy={165} r={4} />
            </g>
          </svg>
        </div>

        <div className="login-visual-content">
          <div className="login-brand-row">
            <div className="login-brand">
              <div className="login-brand-mark" aria-label="Logo SIOLIK">
                <BrandFull width={74} priority />
              </div>
              <div>
                <div className="login-brand-name">SIOLIK<span style={{ color: "#16d7ec" }}>.</span></div>
                <div className="login-brand-sub">
                  Sistem Informasi Operasional<br />
                  Laboratorium Ilmu Komputer
                </div>
              </div>
            </div>
            <div className="login-brand-divider" />
            <div className="login-institution">
              Institut Teknologi Garut
              <small>Jurusan Ilmu Komputer</small>
            </div>
          </div>

          <div className="login-hero-copy">
            <div className="login-eyebrow">
              <span className="login-eyebrow-dot" /> Computer Laboratory Management
            </div>
            <h1 className="login-h1">
              Satu tempat untuk<br />
              <span className="login-h1-accent">seluruh operasional lab.</span>
            </h1>
            <p className="login-intro">
              SIOLIK menghubungkan jadwal praktikum, peminjaman, kendala, absensi, dan
              inventaris dalam satu sistem yang terintegrasi.
            </p>

            <div className="login-features">
              <div className="login-feature">
                <span className="login-feature-icon">
                  <Icon name="calendar" size={20} />
                </span>
                <span>
                  <strong>Jadwal praktikum</strong>{" "}
                  <br />
                  Terorganisasi dan mudah dipantau.
                </span>
              </div>
              <div className="login-feature">
                <span className="login-feature-icon">
                  <Icon name="lab" size={20} />
                </span>
                <span>
                  <strong>Pengelolaan fasilitas</strong>{" "}
                  <br />
                  Pantau peminjaman dan penggunaan lab.
                </span>
              </div>
              <div className="login-feature">
                <span className="login-feature-icon">
                  <Icon name="report" size={20} />
                </span>
                <span>
                  <strong>Pelaporan kendala</strong>{" "}
                  <br />
                  Tiket, penanggung jawab, dan tindak lanjut.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="login-visual-footer">
          Institut Teknologi Garut <span style={{ color: "#16d7ec" }}>•</span> Jurusan Ilmu Komputer
        </div>
      </section>

      <main className="login-main">
        <div className="login-card">
          <div className="login-mobile-brand">
            <strong style={{ color: "#0a3a78", fontSize: 20 }}>
              SIOLIK<span style={{ color: "#08bcd5" }}>.</span>
            </strong>
            <span style={{ display: "block", color: "#7a8da8", fontSize: 10, marginTop: 3 }}>
              Institut Teknologi Garut &bull; Ilmu Komputer
            </span>
          </div>

          <header className="login-heading">
            <div className="login-symbol">
              <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <rect x={8} y={11} width={43} height={31} rx={5} stroke="currentColor" strokeWidth={4} />
                <path d="M20 51h20M30 42v9M14 35h31" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
                <path d="M15 29l8-8 6 5 9-11" stroke="#12bcd9" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                <path d="M45 8l5-5m-1 12 8-1" stroke="#12bcd9" strokeWidth={3} strokeLinecap="round" />
              </svg>
            </div>
            <h2>Masuk ke SIOLIK</h2>
            <p className="login-subtitle">Gunakan akun institusi Anda.</p>
            <div className="login-accent-line" />
          </header>

          <form onSubmit={onSubmit} className="login-form" noValidate>
            <div className="login-field">
              <label htmlFor="email" className="login-label">
                Email atau username
              </label>
              <div className="login-input-wrap">
                <input
                  id="email"
                  name="email"
                  type="text"
                  placeholder="nama@labops.local"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <p className="login-helper">
                Gunakan email institusi atau username yang telah terdaftar.
              </p>
            </div>

            <div className="login-field">
              <label htmlFor="password" className="login-label">
                Kata sandi
              </label>
              <div className="login-input-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  placeholder="Masukkan kata sandi"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="login-toggle-password"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                >
                  {showPass ? "Sembunyikan" : "Lihat"}
                </button>
              </div>
            </div>

            <button className="login-submit" type="submit" disabled={loading}>
              Masuk <span aria-hidden="true">&#8594;</span>
            </button>

            {error && (
              <div className="login-notice notice error alert alert-danger" role="alert">
                {error}
              </div>
            )}
          </form>

          <section className="login-demo" aria-label="Akun demo">
            <p className="login-demo-title">Akun demo</p>
            <div className="login-demo-buttons">
              {DEMO_ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="login-demo-button"
                  onClick={() => fillRole(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              className="login-instructor-toggle"
              type="button"
              onClick={() => setInstrukturOpen((v) => !v)}
              aria-expanded={instrukturOpen}
            >
              <span>+ &nbsp; Akun instruktur ({INSTRUKTUR_ACCOUNTS.length}) - klik untuk isi otomatis</span>
              <span className="login-chevron">{instrukturOpen ? "⌃" : "⌄"}</span>
            </button>

            <div
              className={`login-instructor-list ${instrukturOpen ? "open" : ""}`}
            >
              {INSTRUKTUR_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  className="login-credential-item credential-item"
                  onClick={() => fillCredential(a.email, a.password)}
                  title={`Isi formulir dengan ${a.email}`}
                >
                  <div className="login-credential-identity">
                    <strong>{a.email}</strong>
                    <small>{a.nama}</small>
                  </div>
                  <span className="login-credential-password">{a.password}</span>
                </button>
              ))}
            </div>

            <div className="login-server">
              <span className="login-server-dot" />
              <span>
                Server: <strong>{API_BASE.replace(/^https?:\/\//, "")}</strong>
              </span>
            </div>
          </section>

          <p className="login-back">
            <a href="/" className="login-back-link">
              &#8592; Kembali ke halaman informasi
            </a>
          </p>
        </div>
      </main>
    </div>
  );
}
