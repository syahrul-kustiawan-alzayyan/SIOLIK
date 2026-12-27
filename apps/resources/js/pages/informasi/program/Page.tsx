"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, fileUrl, uploadPublicFile } from "@/lib/api";
import { mediaUrl } from "@/lib/site";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { PublicShell } from "@/components/PublicShell";
import { PublicPageHero } from "@/components/PublicPageHero";
import { usePageCopy } from "@/lib/use-page-copy";

type FieldType = "TEXT" | "TEXTAREA" | "NUMBER" | "EMAIL" | "DATE" | "FILE";

type ProgramField = {
  id: string;
  programId: string;
  label: string;
  tipe: FieldType;
  wajib: boolean;
  placeholder?: string | null;
  bantuan?: string | null;
  urutan: number;
};

type ProgramItem = {
  id: string;
  judul: string;
  deskripsi?: string | null;
  kategori?: string | null;
  penyelenggara?: string | null;
  lokasi?: string | null;
  foto?: string | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
  tenggatPendaftaran?: string | null;
  status: "DIBUKA" | "DITUTUP";
  bisaDaftar: boolean;
  fields: ProgramField[];
  createdAt?: string | null;
};

const FIELD_ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";

function dateRange(p: ProgramItem) {
  const start = fmtDate(p.tanggalMulai);
  const end = fmtDate(p.tanggalSelesai);
  if (p.tanggalMulai && p.tanggalSelesai) {
    return start === end ? start : `${start} - ${end}`;
  }
  return p.tanggalMulai ? start : p.tanggalSelesai ? end : "";
}

function excerpt(text?: string | null, max = 150) {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}...`;
}

export default function ProgramInfoPage() {
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState<ProgramItem | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [fileNames, setFileNames] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: string; text: string } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const copy = usePageCopy("program", {
    eyebrow: "Informasi laboratorium",
    title: "Program & kegiatan fakultas",
    note: "Seminar, pelatihan, dan kegiatan fakultas yang dapat diikuti mahasiswa. Pilih program untuk melihat detail dan membuka formulir pendaftaran.",
  });

  const loadPrograms = useCallback(() => {
    setLoading(true);
    setLoadError("");
    api<ProgramItem[]>("/public/programs", {}, false)
      .then((data) => setPrograms(Array.isArray(data) ? data : []))
      .catch((err: any) => {
        setPrograms([]);
        setLoadError(err?.message || "Daftar program belum dapat dimuat.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadPrograms();
  }, [loadPrograms]);

  const openCount = useMemo(() => programs.filter((p) => p.bisaDaftar).length, [programs]);

  function openProgram(program: ProgramItem) {
    setSelected(program);
    setValues({});
    setFileNames({});
    setFormMsg(null);
    setUploading("");
  }

  function closeProgram() {
    if (submitting) return;
    setSelected(null);
    setFormMsg(null);
  }

  function setValue(fieldId: string, value: string) {
    setValues((prev) => ({ ...prev, [fieldId]: value }));
  }

  async function onFile(field: ProgramField, event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(field.id);
    setFormMsg(null);
    try {
      const res = await uploadPublicFile(file);
      setValues((prev) => ({ ...prev, [field.id]: res.url }));
      // Nama asli berkas dipakai untuk tampilan dan arsip pendaftar; nama
      // tersimpan di server bersifat acak.
      setFileNames((prev) => ({ ...prev, [field.id]: file.name }));
      setFormMsg({ type: "success", text: `Berkas ${file.name} berhasil diunggah.` });
    } catch (err: any) {
      setFormMsg({ type: "danger", text: err?.message || "Berkas gagal diunggah." });
    } finally {
      setUploading("");
      event.target.value = "";
    }
  }

  function removeFile(field: ProgramField) {
    setValue(field.id, "");
    setFileNames((prev) => {
      const next = { ...prev };
      delete next[field.id];
      return next;
    });
    if (fileInputs.current[field.id]) fileInputs.current[field.id]!.value = "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || submitting) return;
    setFormMsg(null);

    for (const field of selected.fields) {
      const value = (values[field.id] || "").trim();
      if (field.wajib && !value) {
        setFormMsg({ type: "danger", text: `${field.label} wajib diisi.` });
        return;
      }
      if (!value) continue;
      if (field.tipe === "NUMBER" && Number.isNaN(Number(value))) {
        setFormMsg({ type: "danger", text: `${field.label} harus berupa angka.` });
        return;
      }
      if (field.tipe === "EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        setFormMsg({ type: "danger", text: `Format ${field.label} tidak valid.` });
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await api<{ id: string; message: string }>(
        `/public/programs/${selected.id}/submissions`,
        {
          method: "POST",
          body: {
            values,
            fileNames,
          },
        },
        false,
      );
      setSuccessMsg(`${res.message || "Pendaftaran berhasil dikirim"}. Terima kasih telah mendaftar ${selected.judul}.`);
      setSelected(null);
      setValues({});
      setFileNames({});
      loadPrograms();
      if (typeof document !== "undefined") {
        window.setTimeout(() => {
          document.getElementById("program")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      }
    } catch (err: any) {
      setFormMsg({ type: "danger", text: err?.message || "Pendaftaran gagal dikirim." });
    } finally {
      setSubmitting(false);
    }
  }

  function renderField(field: ProgramField) {
    const id = `program-field-${field.id}`;
    const value = values[field.id] || "";
    const common = {
      id,
      name: id,
      required: field.wajib,
      "aria-required": field.wajib || undefined,
    };

    if (field.tipe === "TEXTAREA") {
      return (
        <textarea
          {...common}
          className="input"
          rows={4}
          placeholder={field.placeholder || ""}
          value={value}
          onChange={(e) => setValue(field.id, e.target.value)}
        />
      );
    }
    if (field.tipe === "FILE") {
      const uploadingThis = uploading === field.id;
      return (
        <div className="program-file-field">
          <input
            {...common}
            ref={(el) => {
              fileInputs.current[field.id] = el;
            }}
            className="input"
            type="file"
            accept={FIELD_ACCEPT}
            onChange={(e) => onFile(field, e)}
            disabled={uploadingThis}
          />
          {uploadingThis && <span className="field-hint">Mengunggah berkas...</span>}
          {value && (
            <div className="program-file-ready">
              <a
                href={fileUrl(value)}
                target="_blank"
                rel="noreferrer"
                className="field-hint"
              >
                <Icon name="external" size={12} /> {fileNames[field.id] || "Berkas terunggah"}
              </a>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => removeFile(field)}
                disabled={uploadingThis || submitting}
              >
                Hapus berkas
              </button>
            </div>
          )}
        </div>
      );
    }
    return (
      <input
        {...common}
        className="input"
        type={
          field.tipe === "NUMBER"
            ? "number"
            : field.tipe === "EMAIL"
              ? "email"
              : field.tipe === "DATE"
                ? "date"
                : "text"
        }
        step={field.tipe === "NUMBER" ? "any" : undefined}
        placeholder={field.placeholder || ""}
        value={value}
        onChange={(e) => setValue(field.id, e.target.value)}
      />
    );
  }

  return (
    <PublicShell>
      <PublicPageHero id="program" eyebrow={copy.eyebrow} title={copy.title} note={copy.note}>
        {!loading && programs.length > 0 && (
          <span className="chip program-count-chip">
            <Icon name="program" size={14} /> {openCount} dibuka dari {programs.length} program
          </span>
        )}
      </PublicPageHero>

      <section className="feature-band info-body">
        {successMsg && (
          <div className="alert alert-success" role="status" style={{ marginBottom: 16 }}>
            {successMsg}
          </div>
        )}
        {loadError && (
          <div className="alert alert-danger alert-retry" role="alert" style={{ marginBottom: 16 }}>
            <span>{loadError}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={loadPrograms}>
              <Icon name="refresh" size={14} /> Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="program-grid">
            {[0, 1, 2].map((i) => (
              <div className="card program-card program-card-loading" key={i}>
                <div className="skeleton program-card-skeleton" />
                <div className="skeleton" style={{ width: "65%", height: 20 }} />
                <div className="skeleton" style={{ width: "90%" }} />
                <div className="skeleton" style={{ width: "45%" }} />
              </div>
            ))}
          </div>
        ) : programs.length === 0 ? (
          <div className="card">
            <div className="empty">
              <Icon name="program" size={24} />
              <p className="empty-title">Belum ada program yang dipublikasikan</p>
              <p className="empty-text">
                Kegiatan dan program fakultas yang dibuka untuk pendaftaran akan tampil di sini.
              </p>
            </div>
          </div>
        ) : (
          <div className="program-grid">
            {programs.map((p) => {
              const showPhoto = !!p.foto && !brokenPhotos[p.id];
              const range = dateRange(p);
              return (
                <article className="card program-card" key={p.id}>
                  <div className="program-card-media">
                    {showPhoto ? (
                      <img
                        src={mediaUrl(p.foto)}
                        alt={p.judul}
                        loading="lazy"
                        onError={() => setBrokenPhotos((prev) => ({ ...prev, [p.id]: true }))}
                      />
                    ) : (
                      <span className="program-card-fallback" aria-hidden="true">
                        <Icon name="program" size={32} />
                      </span>
                    )}
                    <span className={`badge program-card-status ${p.bisaDaftar ? "badge-success" : "badge-muted"}`}>
                      {p.bisaDaftar ? "Pendaftaran dibuka" : "Pendaftaran ditutup"}
                    </span>
                  </div>
                  <div className="program-card-body">
                    {p.kategori && <span className="program-card-kategori">{p.kategori}</span>}
                    <h2 className="program-card-title">{p.judul}</h2>
                    {p.deskripsi && <p className="program-card-note">{excerpt(p.deskripsi)}</p>}
                    <div className="program-card-meta">
                      {range && (
                        <span>
                          <Icon name="calendar" size={13} /> {range}
                        </span>
                      )}
                      {p.lokasi && (
                        <span>
                          <Icon name="prodi" size={13} /> {p.lokasi}
                        </span>
                      )}
                      {p.tenggatPendaftaran && (
                        <span>
                          <Icon name="clock" size={13} /> Tenggat {fmtDate(p.tenggatPendaftaran)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm program-card-action"
                      onClick={() => openProgram(p)}
                    >
                      {p.bisaDaftar ? "Lihat detail & daftar" : "Lihat detail"}
                      <Icon name="chevron" size={13} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={!!selected}
        onClose={closeProgram}
        size="lg"
        eyebrow={selected?.kategori || "Program fakultas"}
        title={selected?.judul || ""}
        subtitle={
          selected?.bisaDaftar
            ? "Lengkapi formulir di bawah untuk mendaftar program ini."
            : "Pendaftaran program ini sedang ditutup."
        }
      >
        {selected && (
          <div className="program-detail">
            {selected.foto && !brokenPhotos[`detail-${selected.id}`] && (
              <div className="program-detail-photo">
                <img
                  src={mediaUrl(selected.foto)}
                  alt={selected.judul}
                  onError={() =>
                    setBrokenPhotos((prev) => ({ ...prev, [`detail-${selected.id}`]: true }))
                  }
                />
              </div>
            )}

            <dl className="program-detail-facts">
              {dateRange(selected) && (
                <div>
                  <dt>Waktu</dt>
                  <dd>{dateRange(selected)}</dd>
                </div>
              )}
              {selected.penyelenggara && (
                <div>
                  <dt>Penyelenggara</dt>
                  <dd>{selected.penyelenggara}</dd>
                </div>
              )}
              {selected.lokasi && (
                <div>
                  <dt>Lokasi</dt>
                  <dd>{selected.lokasi}</dd>
                </div>
              )}
              {selected.tenggatPendaftaran && (
                <div>
                  <dt>Tenggat pendaftaran</dt>
                  <dd>{fmtDate(selected.tenggatPendaftaran)}</dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={`badge ${selected.bisaDaftar ? "badge-success" : "badge-muted"}`}>
                    {selected.bisaDaftar ? "Pendaftaran dibuka" : "Pendaftaran ditutup"}
                  </span>
                </dd>
              </div>
            </dl>

            {selected.deskripsi && (
              <div className="program-detail-desc">
                <h3>Deskripsi program</h3>
                <p style={{ whiteSpace: "pre-line" }}>{selected.deskripsi}</p>
              </div>
            )}

            {!selected.bisaDaftar ? (
              <div className="alert alert-info" role="status">
                Pendaftaran untuk program ini sudah ditutup atau tenggat pendaftaran telah lewat.
              </div>
            ) : selected.fields.length === 0 ? (
              <div className="alert alert-info" role="status">
                Formulir pendaftaran program belum tersedia. Silakan hubungi penyelenggara.
              </div>
            ) : (
              <form className="form-grid program-form" onSubmit={submit} noValidate>
                <div className="program-form-head">
                  <h3>Formulir pendaftaran</h3>
                  <p>Kolom bertanda * wajib diisi.</p>
                </div>
                {formMsg && (
                  <div className={`alert alert-${formMsg.type}`} role="alert">
                    {formMsg.text}
                  </div>
                )}
                {selected.fields.map((field) => (
                  <div className="field" key={field.id}>
                    <label htmlFor={`program-field-${field.id}`}>
                      {field.label}
                      {field.wajib ? " *" : " (opsional)"}
                    </label>
                    {renderField(field)}
                    {field.bantuan && <span className="field-hint">{field.bantuan}</span>}
                  </div>
                ))}
                <div className="program-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeProgram}
                    disabled={submitting}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn" disabled={submitting || !!uploading}>
                    <Icon name="check" size={15} />
                    {submitting ? "Mengirim..." : "Kirim pendaftaran"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </PublicShell>
  );
}
