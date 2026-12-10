"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { BrandIcon } from "@/components/Brand";
import { RoleBadge } from "@/components/RoleBadge";
import { sortPengajar } from "@/lib/sort-pengajar";
import { initials } from "@/lib/format";

type Member = {
  id: string;
  nama: string;
  email?: string;
  peran?: string | null;
  status: "HADIR" | "TIDAK_HADIR";
  pertemuanKe?: number | null;
  materi?: string | null;
  validatedBy?: string | null;
  validatedAt?: string | null;
};

type ValidationResult = {
  valid: boolean;
  tokenId: string;
  expiresAt: string;
  sesi: {
    id: string;
    mataKuliah: string;
    kode?: string | null;
    kelas: string;
    semester?: string | null;
    jamMulai: string;
    jamSelesai: string;
    lab?: { id: string; kode: string; nama: string } | null;
  };
  scannedAt: string;
  scannedBy?: string | null;
  pertemuanKe?: number | null;
  materi?: string | null;
  members: Member[];
  totalHadir?: number;
  totalMembers?: number;
  confirmed?: boolean;
};

function formatTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function peranTone(peran?: string | null) {
  const key = (peran || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (key === "INSTRUKTUR") return "instruktur";
  if (key === "ASISTEN_DOSEN" || key === "ASISTEN" || key === "ASDOS") return "asisten";
  return "lainnya";
}

/** Halaman validasi absensi QR untuk KM kelas: tampilan khusus ponsel, tanpa login. */
export default function ValidateAttendancePage() {
  const [qrToken, setQrToken] = useState("");
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Jika datang dari scan QR (parameter ?token=), langsung verifikasi otomatis.
  const autoScanned = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || autoScanned.current) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) return;
    autoScanned.current = true;
    setQrToken(token);
    // Bersihkan parameter di URL agar tidak terlihat di address bar.
    window.history.replaceState({}, "", window.location.pathname);
    verify(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify(token: string) {
    const value = token.trim();
    if (!value) return;
    setMsg(null);
    setResult(null);
    setLoading(true);
    try {
      const data = await api<ValidationResult>("/attendance/validate", {
        method: "POST",
        body: { qrToken: value },
      });
      setQrToken(value);
      setResult(data);
    } catch (e: any) {
      setMsg(e.message);
      // Token dari QR gagal (mis. kedaluwarsa): tampilkan isian token agar
      // petugas bisa memeriksa atau mencoba token lain tanpa memuat ulang.
      setManualOpen(true);
    } finally {
      setLoading(false);
    }
  }

  async function confirm() {
    if (!result) return;
    setConfirming(true);
    setMsg(null);
    try {
      await api("/attendance/validate/confirm", {
        method: "POST",
        body: { qrToken },
      });
      setResult((prev) =>
        prev
          ? {
              ...prev,
              confirmed: true,
              members: prev.members.map((m) =>
                m.status === "HADIR"
                  ? { ...m, validatedBy: m.validatedBy || "KM_CLASS", validatedAt: new Date().toISOString() }
                  : m,
              ),
            }
          : prev,
      );
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setConfirming(false);
    }
  }

  function reset() {
    setResult(null);
    setQrToken("");
    setMsg(null);
  }

  const members = sortPengajar(result?.members ?? []);
  const totalMembers = result?.totalMembers ?? members.length;
  const totalHadir = result?.totalHadir ?? members.filter((m) => m.status === "HADIR").length;
  const totalAbsen = Math.max(0, totalMembers - totalHadir);
  const sesi = result?.sesi;

  return (
    <div className="kmv">
      <header className="kmv-header">
        <span className="kmv-brand-mark" aria-hidden="true">
          <BrandIcon size={28} priority />
        </span>
        <span className="kmv-brand-text">
          <strong>SIOLIK</strong>
          <span>Validasi KM</span>
        </span>
        <span className="kmv-header-chip">
          <Icon name="shield" size={13} /> Tanpa login
        </span>
      </header>

      <main className="kmv-main">
        {msg && (
          <div className="kmv-alert kmv-alert-danger" role="alert">
            <Icon name="alert" size={16} />
            <span>{msg}</span>
          </div>
        )}

        {!result ? (
          <>
            <section className="kmv-hero">
              <span className="kmv-eyebrow">Validasi kehadiran</span>
              <h1 className="kmv-title">{loading ? "Memeriksa QR…" : "Pindai QR dari instruktur"}</h1>
              <p className="kmv-desc">
                {loading
                  ? "Sebentar, data sesi dan kehadiran tim sedang dimuat."
                  : "KM kelas memvalidasi kehadiran tim pengajar lewat QR code sesi yang ditampilkan instruktur."}
              </p>
            </section>

            {loading ? (
              <section className="kmv-card kmv-loading" role="status" aria-live="polite">
                <span className="kmv-spinner kmv-spinner-dark" aria-hidden="true" />
                <p>Memeriksa token QR…</p>
              </section>
            ) : (
              <section className="kmv-card kmv-scan">
                <span className="kmv-scan-visual" aria-hidden="true">
                  <Icon name="qr" size={30} />
                </span>
                <h2 className="kmv-scan-title">Buka lewat kamera ponsel</h2>
                <p className="kmv-scan-text">
                  Arahkan kamera ponsel ke QR code sesi di layar lab. Tautan hasil pindai langsung membuka halaman
                  ini lengkap dengan data kehadiran tim.
                </p>

                {manualOpen ? (
                  <form
                    className="kmv-manual"
                    onSubmit={(e) => {
                      e.preventDefault();
                      verify(qrToken);
                    }}
                  >
                    <label className="kmv-label" htmlFor="kmv-token">
                      Token QR
                    </label>
                    <div className="kmv-input">
                      <Icon name="qr" size={18} />
                      <input
                        id="kmv-token"
                        value={qrToken}
                        onChange={(e) => setQrToken(e.target.value)}
                        placeholder="Tempel token dari QR"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        autoComplete="off"
                        inputMode="text"
                        required
                      />
                    </div>
                    <p className="kmv-hint">
                      Isian ini hanya cadangan bila tautan QR tidak membawa token. Biasanya token terisi otomatis.
                    </p>
                    <button
                      className="kmv-btn kmv-btn-primary kmv-btn-block"
                      type="submit"
                      disabled={!qrToken.trim()}
                    >
                      <Icon name="qr" size={17} /> Verifikasi token
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="kmv-btn kmv-btn-secondary kmv-btn-block"
                    onClick={() => setManualOpen(true)}
                  >
                    <Icon name="qr" size={16} /> Masukkan token manual
                  </button>
                )}
              </section>
            )}

            <section className="kmv-card kmv-guide">
              <h2 className="kmv-card-title">Cara validasi</h2>
              <ol className="kmv-steps">
                <li>
                  <span className="kmv-step-num">1</span>
                  <span>Instruktur menampilkan QR code sesi di layar lab.</span>
                </li>
                <li>
                  <span className="kmv-step-num">2</span>
                  <span>Pindai QR dengan kamera ponsel; halaman ini terbuka otomatis dan langsung memeriksa token.</span>
                </li>
                <li>
                  <span className="kmv-step-num">3</span>
                  <span>Periksa daftar tim, lalu tekan <strong>Konfirmasi Validasi</strong>.</span>
                </li>
              </ol>
            </section>

            <p className="kmv-note">
              <Icon name="info" size={14} />
              Validasi mencatat bahwa QR sudah dipindai KM kelas. Status hadir ditentukan instruktur saat membuat
              sesi.
            </p>
          </>
        ) : (
          <>
            <div className={`kmv-banner ${result.confirmed ? "is-done" : "is-valid"}`} role="status">
              <span className="kmv-banner-icon" aria-hidden="true">
                <Icon name="check" size={20} strokeWidth={2.4} />
              </span>
              <span className="kmv-banner-text">
                <strong>{result.confirmed ? "Validasi tersimpan" : "QR code valid"}</strong>
                <span>
                  {result.confirmed
                    ? "Kehadiran tim pengajar sudah diverifikasi."
                    : "Periksa daftar tim di bawah sebelum konfirmasi."}
                </span>
              </span>
            </div>

            {sesi && (
              <section className="kmv-card kmv-session">
                <div className="kmv-session-top">
                  {sesi.kode && <span className="kmv-code">{sesi.kode}</span>}
                  <span className="kmv-pill">Kelas {sesi.kelas}</span>
                  {result.pertemuanKe != null && <span className="kmv-pill">Pertemuan {result.pertemuanKe}</span>}
                </div>
                <h1 className="kmv-course">{sesi.mataKuliah}</h1>
                <div className="kmv-chips">
                  <span className="kmv-chip">
                    <Icon name="clock" size={14} /> {sesi.jamMulai}–{sesi.jamSelesai}
                  </span>
                  {sesi.lab && (
                    <span className="kmv-chip">
                      <Icon name="lab" size={14} /> {sesi.lab.kode}
                    </span>
                  )}
                  {sesi.semester && (
                    <span className="kmv-chip">
                      <Icon name="calendar" size={14} /> {sesi.semester}
                    </span>
                  )}
                </div>
                {result.materi && <p className="kmv-materi">{result.materi}</p>}

                <dl className="kmv-meta">
                  {sesi.lab && (
                    <div>
                      <dt>Lab</dt>
                      <dd>{sesi.lab.nama}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Dipindai</dt>
                    <dd>{formatTime(result.scannedAt)}</dd>
                  </div>
                  <div>
                    <dt>Petugas</dt>
                    <dd>KM kelas</dd>
                  </div>
                </dl>
              </section>
            )}

            <div className="kmv-stats">
              <div className="kmv-stat">
                <strong>{totalMembers}</strong>
                <span>Anggota</span>
              </div>
              <div className="kmv-stat is-ok">
                <strong>{totalHadir}</strong>
                <span>Hadir</span>
              </div>
              <div className={`kmv-stat ${totalAbsen > 0 ? "is-danger" : ""}`}>
                <strong>{totalAbsen}</strong>
                <span>Tidak hadir</span>
              </div>
            </div>

            <section className="kmv-card kmv-team">
              <div className="kmv-team-head">
                <h2 className="kmv-card-title">Tim pengajar</h2>
                <span className="kmv-team-count">
                  {totalHadir}/{totalMembers} hadir
                </span>
              </div>
              {members.length === 0 ? (
                <p className="kmv-empty">Belum ada data kehadiran anggota tim pada sesi ini.</p>
              ) : (
                <ul className="kmv-members">
                  {members.map((m) => {
                    const hadir = m.status === "HADIR";
                    return (
                      <li key={m.id} className="kmv-member">
                        <span className={`kmv-avatar is-${peranTone(m.peran)}`} aria-hidden="true">
                          {initials(m.nama)}
                        </span>
                        <span className="kmv-member-body">
                          <span className="kmv-member-name">{m.nama}</span>
                          <RoleBadge peran={m.peran} className="kmv-role" />
                        </span>
                        <span className="kmv-member-side">
                          <span className={`kmv-att ${hadir ? "is-hadir" : "is-absen"}`}>
                            {hadir ? "Hadir" : "Tidak hadir"}
                          </span>
                          {m.validatedBy && (
                            <span className="kmv-verified">
                              <Icon name="check" size={11} strokeWidth={2.5} /> Terverifikasi
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className="kmv-actions">
              {!result.confirmed ? (
                <button
                  className="kmv-btn kmv-btn-primary kmv-btn-block"
                  onClick={confirm}
                  disabled={confirming}
                >
                  {confirming ? (
                    <>
                      <span className="kmv-spinner" aria-hidden="true" /> Menyimpan…
                    </>
                  ) : (
                    <>
                      <Icon name="check" size={17} strokeWidth={2.4} /> Konfirmasi Validasi
                    </>
                  )}
                </button>
              ) : (
                <button className="kmv-btn kmv-btn-secondary kmv-btn-block" onClick={reset}>
                  <Icon name="refresh" size={16} /> Validasi QR lain
                </button>
              )}
              <p className="kmv-note">
                <Icon name="info" size={14} />
                {result.confirmed
                  ? "Validasi sudah tersimpan dan tidak perlu diulang."
                  : "Pastikan semua anggota tim yang hadir sudah tercatat sebelum konfirmasi."}
              </p>
            </div>
          </>
        )}

      </main>
    </div>
  );
}
