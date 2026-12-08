"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, uploadPublicFile } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { CopyCode } from "@/components/CopyCode";
import { Modal } from "@/components/Modal";
import { labDisplayName } from "@/lib/lab-label";
import { usePageCopy } from "@/lib/use-page-copy";

const KATEGORI = [
  { value: "PERANGKAT", label: "Perangkat" },
  { value: "JARINGAN", label: "Jaringan" },
  { value: "LISTRIK", label: "Listrik" },
  { value: "PERANGKAT_LUNAK", label: "Perangkat lunak" },
  { value: "FASILITAS", label: "Fasilitas" },
  { value: "LAINNYA", label: "Lainnya" },
];

const EMPTY = {
  labId: "",
  kategori: "PERANGKAT",
  deskripsi: "",
  namaPelapor: "",
  nim: "",
  email: "",
};

const STATUS_LABEL: Record<string, string> = {
  BARU: "Baru",
  DIVERIFIKASI: "Diverifikasi",
  DALAM_PENANGANAN: "Ditangani",
  SELESAI: "Selesai",
  DITOLAK: "Ditolak",
};
const STATUS_BADGE: Record<string, string> = {
  BARU: "badge-warning",
  DIVERIFIKASI: "badge-info",
  DALAM_PENANGANAN: "badge-info",
  SELESAI: "badge-success",
  DITOLAK: "badge-danger",
};

function fmtDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function KendalaInfoPage() {
  const [labs, setLabs] = useState<any[]>([]);
  const [form, setForm] = useState({ ...EMPTY });
  const [fotoUrls, setFotoUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<{ nomorTiket: string; createdAt: string } | null>(null);
  const copy = usePageCopy("kendala", {
    eyebrow: "Informasi laboratorium",
    title: "Pelaporan kendala laboratorium",
    note: "Laporkan kerusakan perangkat, gangguan jaringan, atau masalah fasilitas. Tidak perlu masuk - isi deskripsi dan minimal salah satu kontak (email atau NIM) kami catat untuk verifikasi status nanti.",
  });

  const [statusNomor, setStatusNomor] = useState("");
  const [statusIdentitas, setStatusIdentitas] = useState("");
  const [statusResultAll, setStatusResultAll] = useState<any[]>([]);
  const [statusError, setStatusError] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusSearched, setStatusSearched] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);

  useEffect(() => {
    api<any[]>("/labs").then(setLabs).catch(() => setLabs([]));
  }, []);

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fotoUrls.length >= 4) {
      setMsg({ type: "danger", text: "Maksimal 4 foto pendukung." });
      e.target.value = "";
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const res = await uploadPublicFile(file);
      setFotoUrls((prev) => [...prev, res.url]);
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);
    try {
      const body: any = { ...form };
      if (fotoUrls.length) body.fotoUrls = fotoUrls;
      const res = await api<{ nomorTiket: string; createdAt: string }>(
        "/public/issues",
        { method: "POST", body },
        false,
      );
      setCreated(res);
      setForm({ ...EMPTY, labId: form.labId });
      setFotoUrls([]);
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function checkStatus(e: React.FormEvent) {
    e.preventDefault();
    setStatusError("");
    setStatusOpen(false);
    setStatusSearched(false);
    setStatusLoading(true);
    try {
      const q = new URLSearchParams();
      if (statusNomor.trim()) q.set("nomorTiket", statusNomor.trim());
      if (statusIdentitas.trim()) {
        // Coba deteksi apakah identitas adalah email atau NIM
        if (statusIdentitas.trim().includes("@")) q.set("email", statusIdentitas.trim());
        else q.set("nim", statusIdentitas.trim());
      }
      if (!q.has("nomorTiket") && !q.has("email") && !q.has("nim")) {
        throw new Error("Masukkan nomor tiket, email, atau NIM untuk mencari status.");
      }
      const res = await api<any>(
        `/public/issues/status?${q.toString()}`,
        {},
        false,
      );
      // API sekarang mengembalikan array; ambil hasil terbaru jika satu, atau semua
      const results = Array.isArray(res) ? res : [res];
      setStatusResultAll(results);
      setStatusOpen(true);
    } catch (err: any) {
      setStatusError(err.message);
      setStatusOpen(true);
    } finally {
      setStatusLoading(false);
      setStatusSearched(true);
    }
  }

  return (
    <PublicShell>
      <section className="feature-band" style={{ paddingTop: 32 }}>
        <Link href="/" className="back-link">
          ← Kembali ke informasi laboratorium
        </Link>

        <div className="section-head" style={{ marginTop: 12 }}>
          <div>
            <p className="hero-eyebrow" style={{ marginBottom: 8 }}>
              {copy.eyebrow}
            </p>
            <h1 className="page-title" style={{ margin: 0 }}>
              {copy.title}
            </h1>
            <p className="section-note">{copy.note}</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setStatusOpen(true)}
            aria-haspopup="dialog"
          >
            <Icon name="search" size={15} /> Cek status kendala
          </button>
        </div>

        {created && (
          <Modal
            open
            onClose={() => setCreated(null)}
            title="Laporan Anda sudah masuk"
            eyebrow="Laporan diterima"
            subtitle={
              <>
                Waktu pelaporan tercatat otomatis: <strong>{fmtDateTime(created.createdAt)}</strong>.
                Koordinator laboratorium akan menindaklanjuti laporan ini.
              </>
            }
            size="sm"
            footer={
              <button type="button" className="btn" onClick={() => setCreated(null)}>
                Tutup
              </button>
            }
          >
            <CopyCode code={created.nomorTiket} label="Nomor tiket (referensi)" />
          </Modal>
        )}

        <div className="split">
          <div className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Formulir laporan</h2>
                <p className="card-note">
                  Sertakan lokasi dan gejala yang terlihat agar penanganan lebih cepat.
                </p>
              </div>
              <span className="badge badge-plain">tanpa akun</span>
            </div>

            <form onSubmit={submit} className="form-grid">
              <div className="form-row">
                <div className="field">
                  <label htmlFor="k-lab">Laboratorium</label>
                  <select
                    id="k-lab"
                    value={form.labId}
                    onChange={(e) => setForm({ ...form, labId: e.target.value })}
                    required
                  >
                    <option value="">Pilih laboratorium</option>
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.kode} - {labDisplayName(l.nama, l.kode)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="k-kategori">Kategori</label>
                  <select
                    id="k-kategori"
                    value={form.kategori}
                    onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                  >
                    {KATEGORI.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="k-deskripsi">Deskripsi kendala</label>
                <textarea
                  id="k-deskripsi"
                  rows={4}
                  placeholder="Contoh: PC nomor 12 tidak menyala setelah listrik padam. Lampu indikator depan mati."
                  value={form.deskripsi}
                  onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                  required
                />
                <span className="field-hint">Minimal 10 karakter. Sebutkan lokasi/nomor unit bila ada.</span>
              </div>

              <div className="field">
                <label htmlFor="k-foto">Foto pendukung (opsional)</label>
                <input
                  id="k-foto"
                  className="input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={onPhoto}
                  disabled={uploading}
                />
                <span className="field-hint">
                  {uploading ? "Mengunggah…" : "PNG, JPG, atau WEBP. Maksimal 4 foto, 10 MB per berkas."}
                </span>
                {fotoUrls.length > 0 && (
                  <div className="chip-row">
                    {fotoUrls.map((url) => (
                      <span key={url} className="chip">
                        <Icon name="check" size={12} /> {url.split("/").pop()}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 20, padding: "0 2px" }}
                          onClick={() => setFotoUrls((prev) => prev.filter((u) => u !== url))}
                          aria-label="Hapus foto"
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <h3 className="form-section-title">Data pelapor</h3>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="k-nama">Nama lengkap (opsional)</label>
                  <input
                    id="k-nama"
                    className="input"
                    value={form.namaPelapor}
                    onChange={(e) => setForm({ ...form, namaPelapor: e.target.value })}
                    placeholder="Nama Anda"
                  />
                </div>
                <div className="field">
                  <label htmlFor="k-email">Email (opsional)</label>
                  <input
                    id="k-email"
                    className="input"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="contoh@email.com"
                  />
                </div>
                <div className="field">
                  <label htmlFor="k-nim">NIM (opsional)</label>
                  <input
                    id="k-nim"
                    className="input"
                    value={form.nim}
                    onChange={(e) => setForm({ ...form, nim: e.target.value })}
                    placeholder="Nomor induk mahasiswa"
                  />
                </div>
              </div>

              <div className="field-hint" style={{ marginTop: 8, fontSize: 12.5, color: "var(--ink-soft)" }}>
                Minimal salah satu kontak (email atau NIM) harus diisi agar Anda dapat memeriksa status
                nanti tanpa nomor tiket.
              </div>

              <div className="auto-time">
                <Icon name="clock" size={15} />
                <span>
                  Waktu pelaporan diisi otomatis oleh sistem saat laporan dikirim.
                </span>
              </div>

              {msg && (
                <div className={`alert alert-${msg.type}`} role="status">
                  {msg.text}
                </div>
              )}

              <div>
                <button className="btn" type="submit" disabled={submitting || uploading}>
                  <Icon name="issue" size={15} /> {submitting ? "Mengirim…" : "Kirim laporan"}
                </button>
              </div>
            </form>
          </div>

          <div>
            <div className="card">
              <h2 className="card-title">Alur penanganan</h2>
              <ul className="info-list" style={{ marginTop: 10 }}>
                <li>
                  <Icon name="check" size={15} /> Laporan tercatat dengan nomor tiket dan waktu pelaporan otomatis.
                </li>
                <li>
                  <Icon name="check" size={15} /> Koordinator memverifikasi laporan dan menetapkan penanggung jawab.
                </li>
                <li>
                  <Icon name="check" size={15} /> Penanganan dilakukan sesuai tingkat kebutuhan dan dampak kendala.
                </li>
                <li>
                  <Icon name="check" size={15} /> Untuk kondisi mendesak, hubungi pengelola laboratorium secara langsung.
                </li>
              </ul>
            </div>

            <div className="card">
              <h2 className="card-title">Setelah mengirim</h2>
              <p className="section-note" style={{ margin: "6px 0 12px" }}>
                Nomor tiket ditampilkan sebagai referensi. Simpan nomor tersebut bila ingin memeriksa
                status lewat tombol cek status kendala.
              </p>
              <Link href="/informasi/peminjaman" className="btn btn-secondary btn-sm">
                <Icon name="booking" size={15} /> Ajukan peminjaman
              </Link>
            </div>
          </div>
        </div>

        <Modal
          open={statusOpen}
          onClose={() => setStatusOpen(false)}
          title="Cek status tiket kendala"
          eyebrow="Kendala laboratorium"
          subtitle="Masukkan email atau NIM yang dicantumkan saat melaporkan. Nomor tiket opsional jika Anda sudah mengetahuinya."
          size="lg"
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setStatusOpen(false)}>
              Tutup
            </button>
          }
        >
          <form onSubmit={checkStatus} className="status-check-form">
            <div className="field">
              <label htmlFor="ks-nomor">Nomor tiket (opsional)</label>
              <input
                id="ks-nomor"
                className="input"
                placeholder="KDL-XXXXXX-XXXXXX"
                value={statusNomor}
                onChange={(e) => setStatusNomor(e.target.value.toUpperCase())}
              />
            </div>
            <div className="field">
              <label htmlFor="ks-identitas">Email atau NIM</label>
              <input
                id="ks-identitas"
                className="input"
                data-autofocus
                placeholder="Email atau NIM yang dicantumkan saat pelaporan"
                value={statusIdentitas}
                onChange={(e) => setStatusIdentitas(e.target.value)}
                required
              />
            </div>
            <button className="btn" type="submit" disabled={statusLoading}>
              <Icon name="search" size={15} /> {statusLoading ? "Mencari…" : "Cek status"}
            </button>
          </form>

          {statusError && (
            <div className="alert alert-danger" role="status" style={{ marginTop: 12 }}>
              {statusError}
            </div>
          )}

          {statusSearched && !statusError && statusResultAll.length === 0 && (
            <div className="empty" style={{ padding: "18px 0 4px" }}>
              <Icon name="search" size={20} />
              <p className="empty-title">Tiket tidak ditemukan</p>
              <p className="empty-text">Periksa kembali nomor tiket, email, atau NIM yang Anda masukkan.</p>
            </div>
          )}

          {statusResultAll.length > 0 && (
            <div className="status-result-list" style={{ marginTop: 14 }}>
              {statusResultAll.length > 1 && (
                <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 10 }}>
                  Ditemukan {statusResultAll.length} tiket untuk identitas Anda:
                </p>
              )}
              {statusResultAll.map((r) => (
                <div key={r.nomorTiket} className="status-card">
                  <div className="status-card-head">
                    <code className="code-value">{r.nomorTiket}</code>
                    <span className={`badge ${STATUS_BADGE[r.status] || "badge-muted"}`}>
                      {STATUS_LABEL[r.status] || r.status}
                    </span>
                  </div>
                  <dl className="status-list">
                    <div>
                      <dt>Kategori</dt>
                      <dd>{r.kategori}</dd>
                    </div>
                    <div>
                      <dt>Laboratorium</dt>
                      <dd>{r.lab ? `${r.lab.kode} - ${r.lab.nama}` : "-"}</dd>
                    </div>
                    <div>
                      <dt>Pelapor</dt>
                      <dd>{r.namaPelapor || "-"} {r.nim ? `(NIM ${r.nim})` : ""} {r.email ? `· ${r.email}` : ""}</dd>
                    </div>
                    <div>
                      <dt>Deskripsi</dt>
                      <dd>{r.deskripsi}</dd>
                    </div>
                  </dl>
                  <p className="field-hint" style={{ marginTop: 10 }}>
                    Terakhir diperbarui {new Date(r.updatedAt).toLocaleString("id-ID")}.
                  </p>
                </div>
              ))}
            </div>
          )}
        </Modal>

        <div className="info-grid" style={{ marginTop: 22 }}>
          <article className="info-card">
            <span className="info-icon">
              <Icon name="issue" size={20} />
            </span>
            <h3>Yang dapat dilaporkan</h3>
            <ul className="info-list">
              <li>
                <Icon name="check" size={15} /> Komputer, monitor, atau perangkat keras yang tidak berfungsi.
              </li>
              <li>
                <Icon name="check" size={15} /> Gangguan jaringan dan koneksi internet laboratorium.
              </li>
              <li>
                <Icon name="check" size={15} /> Kerusakan meja, kursi, proyektor, atau fasilitas ruangan.
              </li>
              <li>
                <Icon name="check" size={15} /> Kondisi lain yang menghambat kegiatan praktikum.
              </li>
            </ul>
          </article>

          <article className="info-card">
            <span className="info-icon">
              <Icon name="shield" size={20} />
            </span>
            <h3>Perlu tindakan mendesak?</h3>
            <p className="section-note" style={{ margin: 0 }}>
              Untuk kondisi berbahaya (listrik, kebakaran, atau perangkat mengeluarkan asap), segera
              hubungi pengelola laboratorium. Laporan tetap dapat dikirim melalui formulir ini.
            </p>
            <div className="info-cta">
              <Link href="/informasi/jadwal" className="btn btn-secondary">
                <Icon name="calendar" size={15} /> Lihat jadwal laboratorium
              </Link>
            </div>
          </article>
        </div>
      </section>
    </PublicShell>
  );
}
