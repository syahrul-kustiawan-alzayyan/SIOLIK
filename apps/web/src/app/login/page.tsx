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

export default function LoginPage() {
  const router = useRouter();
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

  function fill(role: "admin" | "koordinator" | "kaprodi-tif" | "kaprodi-sis") {
    const map = {
      admin: ["admin@labops.local", "admin123"],
      koordinator: ["koordinator@labops.local", "koord123"],
      "kaprodi-tif": ["kaprodi-tif@labops.local", "kaprodi123"],
      "kaprodi-sis": ["kaprodi-sis@labops.local", "kaprodi123"],
    } as const;
    fillCredential(map[role][0], map[role][1]);
  }

  return (
    <div className="login-page">
      <aside className="login-aside" aria-hidden="true">
        <div className="login-aside-inner">
          <div className="login-brand-block">
            <BrandFull width={200} priority />
          </div>
          <h2 className="login-aside-title">Satu tempat untuk seluruh operasional lab.</h2>
          <p className="login-aside-desc">
            SIOLIK memuat jadwal, peminjaman, kendala, absensi, dan inventaris
            dalam satu alur - bukan lagi tersebar di grup chat dan spreadsheet.
          </p>
          <ul className="login-aside-features">
            <li>
              <Icon name="check" size={16} /> Konflik jadwal dicegah sebelum diajukan
            </li>
            <li>
              <Icon name="check" size={16} /> Persetujuan peminjaman tercatat dan bertanggal
            </li>
            <li>
              <Icon name="check" size={16} /> Kendala punya tiket, penanggung jawab, dan tenggat
            </li>
          </ul>
        </div>
        <div className="login-aside-footer">
          Institut Teknologi Garut · Jurusan Ilmu Komputer
        </div>
      </aside>

      <main className="login-main">
        <div className="login-card">
          <div className="login-header">
            <div className="login-brand-mark">
              <BrandFull width={150} priority />
            </div>
            <h1 className="login-title">Masuk ke SIOLIK</h1>
            <p className="login-description">
              Gunakan akun institusi Anda untuk mengakses sistem operasional
              laboratorium.
            </p>
          </div>

          <form onSubmit={onSubmit} className="login-form" noValidate>
            <div className="login-field">
              <label htmlFor="email" className="login-label">
                Email atau username
              </label>
              <input
                id="email"
                className="login-input"
                type="text"
                autoComplete="username"
                inputMode="email"
                placeholder="nama@labops.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <span className="login-field-hint">
                Gunakan email institusi, mis. <code>gilang.ramadhan@labops.local</code>.
              </span>
            </div>

            <div className="login-field">
              <label htmlFor="password" className="login-label">
                Kata sandi
              </label>
              <div className="login-input-group">
                <input
                  id="password"
                  className="login-input"
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="login-toggle-password"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "Sembunyi kata sandi" : "Tampilkan kata sandi"}
                >
                  {showPass ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            {error && (
              <div className="login-alert alert alert-danger login-alert-error" role="alert">
                <Icon name="alert" size={16} />
                <span>{error}</span>
              </div>
            )}

            <button
              className="login-btn"
              type="submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="login-btn-spinner"></span>
                  Memeriksa…
                </>
              ) : (
                "Masuk"
              )}
            </button>
          </form>

          <div className="login-divider">
            <span>atau coba akun demo</span>
          </div>

          <div className="login-demo">
            <p className="login-demo-title">Masuk sebagai:</p>
            <div className="login-role-chips">
              <button type="button" className="login-chip" onClick={() => fill("admin")}>
                Admin
              </button>
              <button type="button" className="login-chip" onClick={() => fill("koordinator")}>
                Koordinator
              </button>
              <button type="button" className="login-chip" onClick={() => fill("kaprodi-tif")}>
                Kaprodi TIF
              </button>
              <button type="button" className="login-chip" onClick={() => fill("kaprodi-sis")}>
                Kaprodi SIS
              </button>
            </div>

            <details className="login-instruktur">
              <summary>
                <span>Akun instruktur ({INSTRUKTUR_ACCOUNTS.length})</span>
                <span className="login-instruktur-caret">▾</span>
              </summary>
              <div className="login-credential-list">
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
            </details>

            <div className="login-server-info">
              Server: <code>{API_BASE.replace(/^https?:\/\//, "")}</code>
            </div>
          </div>

          <p className="login-footer">
            <a href="/" className="login-footer-link">
              ← Kembali ke halaman informasi
            </a>
          </p>
        </div>
      </main>
    </div>
  );
}
