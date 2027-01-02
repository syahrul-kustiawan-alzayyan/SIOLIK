"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { PublicPageHero } from "@/components/PublicPageHero";
import { Modal } from "@/components/Modal";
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

/** Halaman validasi absensi QR untuk KM kelas: tanpa login, setema halaman informasi. */
export default function ValidateAttendancePage() {
  const [qrToken, setQrToken] = useState("");
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(
      new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    );
  }, []);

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
    setSuccessOpen(false);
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
      setSuccessOpen(true);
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
    setManualOpen(false);
    setSuccessOpen(false);
  }

  const members = sortPengajar(result?.members ?? []);
  const totalMembers = result?.totalMembers ?? members.length;
  const totalHadir = result?.totalHadir ?? members.filter((m) => m.status === "HADIR").length;
  const totalAbsen = Math.max(0, totalMembers - totalHadir);
  const sesi = result?.sesi;

  return (
    <PublicShell>
      <PublicPageHero
        eyebrow="Kehadiran praktikum"
        title="Validasi KM kelas"
        note="Halaman ini dibuka oleh KM kelas saat memindai QR sesi dari instruktur. Tidak perlu masuk, cukup periksa daftar tim, lalu konfirmasi kehadiran."
      >
        <span className="badge badge-plain">
          <Icon name="shield" size={12} /> Tanpa login
        </span>
      </PublicPageHero>

      <section className="feature-band info-body">
        <div className="kmv-wrap">
          {msg && (
            <div className="alert alert-danger" role="alert">
              {msg}
            </div>
          )}

          {!result ? (
            <>
              <div className="card">
                <div className="card-head">
                  <div>
                    <h2 className="card-title">{loading ? "Memeriksa QR…" : "Pindai QR dari instruktur"}</h2>
                    <p className="card-note">
                      {loading
                        ? "Sebentar, data sesi dan kehadiran tim sedang dimuat."
                        : "Arahkan kamera ponsel ke QR code sesi di layar lab. Tautan hasil pindai langsung membuka halaman ini."}
                    </p>
                  </div>
                  <span className="badge badge-plain">{today}</span>
                </div>

                {loading ? (
                  <div className="kmv-loading" role="status" aria-live="polite">
                    <span className="kmv-spinner" aria-hidden="true" />
                    <p>Memeriksa token QR…</p>
                  </div>
                ) : (
                  <>
                    <div className="kmv-scan">
                      <span className="kmv-scan-visual" aria-hidden="true">
                        <Icon name="qr" size={26} />
                      </span>
                      <div>
                        <h3 className="card-title">Buka lewat kamera ponsel</h3>
                        <p className="card-note">
                          QR code berisi tautan aman ke halaman ini. Setelah dipindai, token diverifikasi otomatis
                          dan daftar tim pengajar tampil untuk diperiksa.
                        </p>
                      </div>
                    </div>

                    {manualOpen ? (
                      <form
                        className="kmv-manual"
                        onSubmit={(e) => {
                          e.preventDefault();
                          verify(qrToken);
                        }}
                      >
                        <div className="field">
                          <label htmlFor="kmv-token">Token QR</label>
                          <input
                            id="kmv-token"
                            className="input"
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
                          <span className="field-hint">
                            Isian ini hanya cadangan bila tautan QR tidak membawa token.
                          </span>
                        </div>
                        <button className="btn btn-full" type="submit" disabled={!qrToken.trim()}>
                          <Icon name="qr" size={15} /> Verifikasi token
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-full"
                        onClick={() => setManualOpen(true)}
                      >
                        <Icon name="qr" size={15} /> Masukkan token manual
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="card">
                <h2 className="card-title">Cara validasi</h2>
                <ol className="guide-list">
                  <li>Instruktur menampilkan QR code sesi di layar lab.</li>
                  <li>Pindai QR dengan kamera ponsel; halaman ini terbuka otomatis dan langsung memeriksa token.</li>
                  <li>Periksa daftar tim, lalu tekan <strong>Konfirmasi Validasi</strong>.</li>
                </ol>
                <p className="card-note">
                  Validasi mencatat bahwa QR sudah dipindai KM kelas. Status hadir ditentukan instruktur saat
                  membuat sesi.
                </p>
              </div>
            </>
          ) : (
            <>
              <div
                className={`alert kmv-banner ${result.confirmed ? "alert-success" : "alert-info"}`}
                role="status"
              >
                <Icon name={result.confirmed ? "check" : "info"} size={18} />
                <div>
                  <strong>{result.confirmed ? "Validasi tersimpan" : "QR code valid"}</strong>
                  <p>
                    {result.confirmed
                      ? "Kehadiran tim pengajar sudah diverifikasi."
                      : "Periksa daftar tim di bawah sebelum konfirmasi."}
                  </p>
                </div>
              </div>

              {sesi && (
                <section className="class-hero kmv-session">
                  <span className="class-hero-letter" aria-hidden="true">
                    {sesi.kode || "?"}
                  </span>
                  <div className="class-hero-main">
                    <span className="class-hero-code">
                      Kelas {sesi.kelas}
                      {result.pertemuanKe != null ? ` · Pertemuan ${result.pertemuanKe}` : ""}
                    </span>
                    <h1 className="page-title kmv-course">{sesi.mataKuliah}</h1>
                    <div className="class-hero-meta">
                      <span className="class-hero-chip">
                        <Icon name="clock" size={13} /> {sesi.jamMulai}–{sesi.jamSelesai}
                      </span>
                      {sesi.lab && (
                        <span className="class-hero-chip">
                          <Icon name="lab" size={13} /> {sesi.lab.kode}
                        </span>
                      )}
                      {sesi.semester && (
                        <span className="class-hero-chip">
                          <Icon name="calendar" size={13} /> {sesi.semester}
                        </span>
                      )}
                      <span className={`class-hero-chip ${result.confirmed ? "is-live" : ""}`}>
                        {result.confirmed ? "Sudah divalidasi" : "Menunggu konfirmasi"}
                      </span>
                    </div>
                  </div>
                </section>
              )}

              <div className="card">
                <div className="card-head">
                  <h2 className="card-title">Detail sesi</h2>
                  <span className="badge badge-plain">{totalMembers} anggota</span>
                </div>
                <div className="validate-detail">
                  {result.materi && (
                    <div className="validate-field" style={{ gridColumn: "1 / -1" }}>
                      <span className="validate-label">Materi ajar</span>
                      <span className="validate-value">{result.materi}</span>
                    </div>
                  )}
                  {sesi?.lab && (
                    <div className="validate-field">
                      <span className="validate-label">Lab</span>
                      <span className="validate-value">{sesi.lab.nama}</span>
                    </div>
                  )}
                  <div className="validate-field">
                    <span className="validate-label">Dipindai pada</span>
                    <span className="validate-value">{formatTime(result.scannedAt)}</span>
                  </div>
                  <div className="validate-field">
                    <span className="validate-label">Petugas</span>
                    <span className="validate-value">KM kelas</span>
                  </div>
                  <div className="validate-field">
                    <span className="validate-label">Token QR</span>
                    <span className="validate-value mono">{result.tokenId}</span>
                  </div>
                </div>
              </div>

              <div className="kmv-stats">
                <div className="stat-card">
                  <span className="stat-label">Anggota</span>
                  <div className="stat-value">{totalMembers}</div>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Hadir</span>
                  <div className="stat-value" style={{ color: "var(--ok)" }}>
                    {totalHadir}
                  </div>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Tidak hadir</span>
                  <div className="stat-value" style={totalAbsen > 0 ? { color: "var(--danger)" } : undefined}>
                    {totalAbsen}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h2 className="card-title">Tim pengajar</h2>
                  <span className="kmv-team-count">
                    {totalHadir}/{totalMembers} hadir
                  </span>
                </div>
                {members.length === 0 ? (
                  <div className="empty" style={{ padding: 16 }}>
                    <p className="empty-text">Belum ada data kehadiran anggota tim pada sesi ini.</p>
                  </div>
                ) : (
                  <div className="team-member-list">
                    {members.map((m) => {
                      const hadir = m.status === "HADIR";
                      return (
                        <div key={m.id} className="team-member-row">
                          <span className="team-avatar" aria-hidden="true">
                            {initials(m.nama)}
                          </span>
                          <div className="team-member-info">
                            <strong>{m.nama}</strong>
                            <RoleBadge peran={m.peran} />
                          </div>
                          <div className="kmv-member-status">
                            <span className={`badge ${hadir ? "badge-success" : "badge-danger"}`}>
                              {hadir ? "Hadir" : "Tidak hadir"}
                            </span>
                            {m.validatedBy && (
                              <span className="kmv-verified">
                                <Icon name="check" size={11} strokeWidth={2.5} /> Terverifikasi
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!result.confirmed ? (
                  <>
                    <button className="btn btn-full kmv-confirm" onClick={confirm} disabled={confirming}>
                      {confirming ? (
                        "Menyimpan validasi…"
                      ) : (
                        <>
                          <Icon name="check" size={15} /> Konfirmasi Validasi
                        </>
                      )}
                    </button>
                    <p className="card-note kmv-actions-note">
                      Pastikan semua anggota tim yang hadir sudah tercatat sebelum konfirmasi.
                    </p>
                  </>
                ) : (
                  <>
                    <button className="btn btn-secondary btn-full kmv-confirm" onClick={reset}>
                      <Icon name="refresh" size={15} /> Validasi QR lain
                    </button>
                    <p className="card-note kmv-actions-note">
                      Validasi sudah tersimpan dan tidak perlu diulang.
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {successOpen && result && (
          <Modal
            open
            onClose={() => setSuccessOpen(false)}
            title="Validasi berhasil"
            eyebrow="Kehadiran tercatat"
            subtitle={
              <>
                Kehadiran tim pengajar untuk <strong>{result.sesi?.mataKuliah}</strong>
                {result.pertemuanKe != null ? ` (pertemuan ${result.pertemuanKe})` : ""} sudah
                dikonfirmasi.
              </>
            }
            size="sm"
            tone="ok"
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSuccessOpen(false);
                    reset();
                  }}
                >
                  Validasi QR lain
                </button>
                <button data-autofocus type="button" className="btn" onClick={() => setSuccessOpen(false)}>
                  Selesai
                </button>
              </>
            }
          >
            <div className="ui-confirm">
              <span className="ui-confirm-icon ok" aria-hidden="true">
                <Icon name="check" size={20} strokeWidth={2.5} />
              </span>
              <div className="ui-confirm-copy">
                <div className="validate-detail">
                  <div className="validate-field">
                    <span className="validate-label">Hadir</span>
                    <span className="validate-value">
                      {totalHadir} dari {totalMembers} anggota
                    </span>
                  </div>
                  <div className="validate-field">
                    <span className="validate-label">Waktu scan</span>
                    <span className="validate-value">{formatTime(result.scannedAt)}</span>
                  </div>
                </div>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </PublicShell>
  );
}
