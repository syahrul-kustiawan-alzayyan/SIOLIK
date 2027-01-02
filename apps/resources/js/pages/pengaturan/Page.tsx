"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";

type Settings = {
  institusi: string;
  prodi: string;
  pengelola: string;
  lokasi: string;
  alamat: string;
  email: string;
  telepon: string;
  jamLayanan: string;
  mapsUrl: string;
  catatan: string;
};

const EMPTY: Settings = {
  institusi: "",
  prodi: "",
  pengelola: "",
  lokasi: "",
  alamat: "",
  email: "",
  telepon: "",
  jamLayanan: "",
  mapsUrl: "",
  catatan: "",
};

type Field = {
  key: keyof Settings;
  label: string;
  hint: string;
  type?: "text" | "email" | "url" | "textarea";
  full?: boolean;
};

const SECTIONS: { title: string; note: string; fields: Field[] }[] = [
  {
    title: "Identitas laboratorium",
    note: "Nama institusi dan unit yang tampil pada beranda serta footer publik.",
    fields: [
      { key: "institusi", label: "Institusi", hint: "Nama institusi yang tampil di beranda." },
      { key: "prodi", label: "Program studi", hint: "Program studi pengelola laboratorium." },
      { key: "pengelola", label: "Pengelola laboratorium", hint: "Nama unit pengelola." },
    ],
  },
  {
    title: "Lokasi",
    note: "Alamat singkat dan lengkap untuk kartu kontak.",
    fields: [
      { key: "lokasi", label: "Lokasi singkat", hint: "Contoh: Kampus ITG, Garut." },
      { key: "mapsUrl", label: "Tautan peta", hint: "Opsional. Tautan Google Maps atau peta kampus.", type: "url" },
      { key: "alamat", label: "Alamat lengkap", hint: "Ditampilkan pada kartu kontak di beranda.", type: "textarea", full: true },
    ],
  },
  {
    title: "Kontak & layanan",
    note: "Cara pengguna menghubungi layanan laboratorium.",
    fields: [
      { key: "email", label: "Email", hint: "Email layanan laboratorium.", type: "email" },
      { key: "telepon", label: "Telepon", hint: "Nomor telepon atau WhatsApp layanan." },
      { key: "jamLayanan", label: "Jam layanan", hint: "Contoh: Senin-Jumat, 08.00-16.00 WIB." },
      { key: "catatan", label: "Catatan kontak", hint: "Keterangan tambahan pada kartu kontak.", type: "textarea", full: true },
    ],
  },
];

export default function PengaturanPage() {
  const [settings, setSettings] = useState<Settings>(EMPTY);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const dirty = useMemo(
    () => Boolean(savedSnapshot) && JSON.stringify(settings) !== savedSnapshot,
    [settings, savedSnapshot],
  );

  useEffect(() => {
    api<Settings>("/content/settings")
      .then((data) => {
        const next = { ...EMPTY, ...data };
        setSettings(next);
        setSavedSnapshot(JSON.stringify(next));
      })
      .catch((e: any) => setMsg({ type: "danger", text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const saved = await api<Settings>("/content/settings", { method: "PUT", body: settings });
      const next = { ...EMPTY, ...saved };
      setSettings(next);
      setSavedSnapshot(JSON.stringify(next));
      setMsg({ type: "success", text: "Identitas dan kontak laboratorium disimpan." });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    if (!savedSnapshot) return;
    setSettings(JSON.parse(savedSnapshot));
    setMsg(null);
  }

  const emailValid = !settings.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Konten publik</p>
          <h1 className="page-title">Pengaturan</h1>
          <p className="page-subtitle">
            Identitas dan kontak laboratorium. Perubahan tampil di beranda dan halaman informasi publik.
          </p>
        </div>
        <div className="page-actions">
          <a href="/" className="btn btn-secondary" target="_blank" rel="noreferrer">
            <Icon name="external" size={16} /> Lihat beranda
          </a>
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
            <span className="ops-stat-icon"><Icon name="prodi" size={14} /></span> Institusi
          </span>
          <span className="ops-stat-value adm-stat-text" title={settings.institusi || "-"}>
            {loading ? "…" : settings.institusi || "-"}
          </span>
          <span className="ops-stat-note">{settings.prodi || "program studi"}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="lab" size={14} /></span> Pengelola
          </span>
          <span className="ops-stat-value adm-stat-text" title={settings.pengelola || "-"}>
            {loading ? "…" : settings.pengelola || "-"}
          </span>
          <span className="ops-stat-note">{settings.lokasi || "lokasi belum diisi"}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="clock" size={14} /></span> Jam layanan
          </span>
          <span className="ops-stat-value adm-stat-text" title={settings.jamLayanan || "-"}>
            {loading ? "…" : settings.jamLayanan || "-"}
          </span>
          <span className="ops-stat-note">waktu operasional</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="users" size={14} /></span> Kontak
          </span>
          <span className="ops-stat-value adm-stat-text" title={settings.email || "-"}>
            {loading ? "…" : settings.email || "-"}
          </span>
          <span className="ops-stat-note">{settings.telepon || "telepon belum diisi"}</span>
        </div>
      </div>

      <div className="split-narrow">
        <form className="card reveal reveal-2" onSubmit={save}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Identitas &amp; kontak lab</h2>
              <p className="card-note">Data ini dipakai pada beranda publik dan footer informasi.</p>
            </div>
          </div>

          <div className="form-grid">
            {SECTIONS.map((section) => (
              <div className="form-section" key={section.title}>
                <p className="form-section-title">{section.title}</p>
                <p className="card-note" style={{ margin: 0 }}>{section.note}</p>
                <div className="form-row">
                  {section.fields.map((field) => (
                    <label
                      className="field"
                      key={field.key}
                      style={field.full || field.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}
                    >
                      <span className="field-label">{field.label}</span>
                      {field.type === "textarea" ? (
                        <textarea
                          className="input"
                          rows={3}
                          value={settings[field.key]}
                          onChange={(e) => setSettings({ ...settings, [field.key]: e.target.value })}
                        />
                      ) : (
                        <input
                          className="input"
                          type={field.type ?? "text"}
                          value={settings[field.key]}
                          onChange={(e) => setSettings({ ...settings, [field.key]: e.target.value })}
                        />
                      )}
                      <span className="field-hint">{field.hint}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {!emailValid && (
            <p className="field-error" role="alert">
              Format email belum valid.
            </p>
          )}

          <div className="adm-settings-actions">
            <button className="btn" type="submit" disabled={saving || !emailValid}>
              <Icon name="check" size={16} /> {saving ? "Menyimpan…" : "Simpan perubahan"}
            </button>
            {dirty && (
              <button className="btn btn-secondary" type="button" onClick={reset} disabled={saving}>
                Batalkan perubahan
              </button>
            )}
            <span className="adm-count" style={{ marginLeft: "auto" }} aria-live="polite">
              {dirty ? "Ada perubahan belum disimpan" : "Semua perubahan tersimpan"}
            </span>
          </div>
        </form>

        <aside className="card reveal reveal-3 adm-settings-preview">
          <div className="card-head">
            <h2 className="card-title">Pratinjau kartu kontak</h2>
          </div>
          <div className="adm-contact-preview">
            <div>
              <p className="adm-contact-name">{settings.institusi || "Nama institusi"}</p>
              <p className="adm-contact-sub">
                {settings.prodi || "Program studi"} · {settings.pengelola || "Pengelola laboratorium"}
              </p>
            </div>
            <div className="adm-contact-row">
              <Icon name="prodi" size={16} />
              <span style={{ whiteSpace: "pre-line" }}>{settings.alamat || "Alamat belum diisi."}</span>
            </div>
            <div className="adm-contact-row">
              <Icon name="lab" size={16} />
              <span>{settings.lokasi || "Lokasi belum diisi"}</span>
            </div>
            <div className="adm-contact-row">
              <Icon name="users" size={16} />
              <span>
                <strong>{settings.email || "email belum diisi"}</strong>
                {settings.telepon ? ` · ${settings.telepon}` : ""}
              </span>
            </div>
            <div className="adm-contact-row">
              <Icon name="clock" size={16} />
              <span>{settings.jamLayanan || "Jam layanan belum diisi"}</span>
            </div>
            {settings.catatan && (
              <div className="adm-contact-row">
                <Icon name="info" size={16} />
                <span>{settings.catatan}</span>
              </div>
            )}
            {settings.mapsUrl && (
              <a href={settings.mapsUrl} target="_blank" rel="noreferrer" className="back-link">
                Buka peta <Icon name="external" size={13} />
              </a>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
