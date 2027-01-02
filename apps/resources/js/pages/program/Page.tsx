"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, fileUrl, uploadFile } from "@/lib/api";
import { mediaUrl } from "@/lib/site";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";

type FieldType = "TEXT" | "TEXTAREA" | "NUMBER" | "EMAIL" | "DATE" | "FILE";

const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: "TEXT", label: "Teks singkat" },
  { value: "TEXTAREA", label: "Teks panjang" },
  { value: "NUMBER", label: "Angka" },
  { value: "EMAIL", label: "Email" },
  { value: "DATE", label: "Tanggal" },
  { value: "FILE", label: "Berkas" },
];

const FIELD_TYPE_LABEL: Record<string, string> = Object.fromEntries(
  FIELD_TYPES.map((t) => [t.value, t.label]),
);

type FieldDraft = {
  id?: string;
  label: string;
  tipe: FieldType;
  wajib: boolean;
  placeholder: string;
  bantuan: string;
};

type ProgramField = FieldDraft & { id: string; programId: string; urutan: number };

type ProgramItem = {
  id: string;
  judul: string;
  deskripsi: string | null;
  kategori: string | null;
  penyelenggara: string | null;
  lokasi: string | null;
  foto: string | null;
  tanggalMulai: string | null;
  tanggalSelesai: string | null;
  tenggatPendaftaran: string | null;
  status: "DIBUKA" | "DITUTUP";
  bisaDaftar: boolean;
  fields: ProgramField[];
  jumlahPendaftar: number;
  createdAt: string | null;
  updatedAt: string | null;
};

type ProgramFormState = {
  id?: string;
  judul: string;
  deskripsi: string;
  kategori: string;
  penyelenggara: string;
  lokasi: string;
  foto: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  tenggatPendaftaran: string;
  status: "DIBUKA" | "DITUTUP";
  fields: FieldDraft[];
};

type SubmissionValue = {
  id: string;
  fieldId: string | null;
  label: string;
  tipe: FieldType;
  nilai: string;
  namaBerkas: string | null;
};

type SubmissionItem = {
  id: string;
  programId: string;
  createdAt: string | null;
  values: SubmissionValue[];
};

const EMPTY_FORM: ProgramFormState = {
  judul: "",
  deskripsi: "",
  kategori: "",
  penyelenggara: "",
  lokasi: "",
  foto: "",
  tanggalMulai: "",
  tanggalSelesai: "",
  tenggatPendaftaran: "",
  status: "DIBUKA",
  fields: [],
};

function dateInput(value?: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function programToForm(program: ProgramItem): ProgramFormState {
  return {
    id: program.id,
    judul: program.judul || "",
    deskripsi: program.deskripsi || "",
    kategori: program.kategori || "",
    penyelenggara: program.penyelenggara || "",
    lokasi: program.lokasi || "",
    foto: program.foto || "",
    tanggalMulai: dateInput(program.tanggalMulai),
    tanggalSelesai: dateInput(program.tanggalSelesai),
    tenggatPendaftaran: dateInput(program.tenggatPendaftaran),
    status: program.status === "DITUTUP" ? "DITUTUP" : "DIBUKA",
    fields: (program.fields || []).map((field) => ({
      id: field.id,
      label: field.label || "",
      tipe: (field.tipe as FieldType) || "TEXT",
      wajib: !!field.wajib,
      placeholder: field.placeholder || "",
      bantuan: field.bantuan || "",
    })),
  };
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Halaman pengelolaan program/kegiatan fakultas, field pendaftaran, dan pendaftar. */
export default function ProgramManagePage() {
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<ProgramFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [statusFilter, setStatusFilter] = useState("SEMUA");
  const [sortBy, setSortBy] = useState("baru");

  const [submissionsProgram, setSubmissionsProgram] = useState<ProgramItem | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsError, setSubmissionsError] = useState("");

  const { confirm, dialog: confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<ProgramItem[]>("/programs");
      setPrograms(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setMsg({ type: "danger", text: err?.message || "Daftar program gagal dimuat." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(now);
    sevenDaysLater.setDate(now.getDate() + 7);
    const dibuka = programs.filter((p) => p.status === "DIBUKA").length;
    const pendaftar = programs.reduce((sum, p) => sum + (Number(p.jumlahPendaftar) || 0), 0);
    const tenggatDekat = programs.filter((p) => {
      if (p.status !== "DIBUKA" || !p.tenggatPendaftaran) return false;
      const d = new Date(p.tenggatPendaftaran);
      d.setHours(0, 0, 0, 0);
      return d >= now && d <= sevenDaysLater;
    }).length;
    return { total: programs.length, dibuka, pendaftar, tenggatDekat };
  }, [programs]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = programs.filter((p) => {
      if (statusFilter !== "SEMUA" && p.status !== statusFilter) return false;
      if (!q) return true;
      return [p.judul, p.kategori, p.penyelenggara, p.lokasi]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
    list = [...list].sort((a, b) => {
      if (sortBy === "baru") {
        return (b.createdAt || "").localeCompare(a.createdAt || "");
      }
      if (sortBy === "lama") {
        return (a.createdAt || "").localeCompare(b.createdAt || "");
      }
      if (sortBy === "judul") {
        return (a.judul || "").localeCompare(b.judul || "", undefined, { sensitivity: "base" });
      }
      return 0;
    });
    return list;
  }, [programs, search, statusFilter, sortBy]);

  function openCreate() {
    setForm({ ...EMPTY_FORM, fields: [] });
    setFormError("");
    setEditorOpen(true);
  }

  function openEdit(program: ProgramItem) {
    setForm(programToForm(program));
    setFormError("");
    setEditorOpen(true);
  }

  function closeEditor() {
    if (saving || uploadingPhoto) return;
    setEditorOpen(false);
    setFormError("");
  }

  function patchForm(patch: Partial<ProgramFormState>) {
    setForm((prev) => ({ ...prev, ...patch }));
  }

  function addField() {
    patchForm({
      fields: [
        ...form.fields,
        {
          label: "",
          tipe: "TEXT",
          wajib: true,
          placeholder: "",
          bantuan: "",
        },
      ],
    });
  }

  function patchField(index: number, patch: Partial<FieldDraft>) {
    patchForm({
      fields: form.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    });
  }

  function moveField(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= form.fields.length) return;
    const next = [...form.fields];
    [next[index], next[target]] = [next[target], next[index]];
    patchForm({ fields: next });
  }

  function removeField(index: number) {
    patchForm({ fields: form.fields.filter((_, i) => i !== index) });
  }

  async function onPhotoSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setFormError("");
    try {
      const res = await uploadFile(file);
      patchForm({ foto: res.url });
    } catch (err: any) {
      setFormError(err?.message || "Foto program gagal diunggah.");
    } finally {
      setUploadingPhoto(false);
      event.target.value = "";
    }
  }

  async function saveProgram(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!form.judul.trim()) {
      setFormError("Judul program wajib diisi.");
      return;
    }
    for (let i = 0; i < form.fields.length; i += 1) {
      if (!form.fields[i].label.trim()) {
        setFormError(`Label field ke-${i + 1} wajib diisi.`);
        return;
      }
    }
    if (form.tanggalMulai && form.tanggalSelesai && form.tanggalSelesai < form.tanggalMulai) {
      setFormError("Tanggal selesai tidak boleh sebelum tanggal mulai.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        judul: form.judul.trim(),
        deskripsi: form.deskripsi,
        kategori: form.kategori,
        penyelenggara: form.penyelenggara,
        lokasi: form.lokasi,
        foto: form.foto,
        tanggalMulai: form.tanggalMulai || null,
        tanggalSelesai: form.tanggalSelesai || null,
        tenggatPendaftaran: form.tenggatPendaftaran || null,
        status: form.status,
        fields: form.fields.map((field) => ({
          ...(field.id ? { id: field.id } : {}),
          label: field.label.trim(),
          tipe: field.tipe,
          wajib: field.wajib,
          placeholder: field.placeholder,
          bantuan: field.bantuan,
        })),
      };
      if (form.id) {
        await api<ProgramItem>(`/programs/${form.id}`, { method: "PUT", body: payload });
      } else {
        await api<ProgramItem>("/programs", { method: "POST", body: payload });
      }
      setEditorOpen(false);
      setMsg({ type: "success", text: form.id ? "Program berhasil diperbarui." : "Program berhasil dibuat." });
      await load();
    } catch (err: any) {
      setFormError(err?.message || "Program gagal disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(program: ProgramItem) {
    const next = program.status === "DIBUKA" ? "DITUTUP" : "DIBUKA";
    try {
      await api(`/programs/${program.id}/status`, { method: "PATCH", body: { status: next } });
      setMsg({
        type: "success",
        text: next === "DIBUKA" ? "Pendaftaran program dibuka." : "Pendaftaran program ditutup.",
      });
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err?.message || "Status program gagal diubah." });
    }
  }

  async function deleteProgram(program: ProgramItem) {
    const ok = await confirm({
      title: "Hapus program?",
      message: (
        <>
          Program <strong>{program.judul}</strong> akan dihapus dari halaman publik. Data pendaftar
          yang sudah masuk tetap tersimpan untuk arsip.
        </>
      ),
      confirmLabel: "Hapus program",
    });
    if (!ok) return;
    try {
      await api(`/programs/${program.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: "Program dihapus." });
      await load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err?.message || "Program gagal dihapus." });
    }
  }

  async function openSubmissions(program: ProgramItem) {
    setSubmissionsProgram(program);
    setSubmissions([]);
    setSubmissionsError("");
    setSubmissionsLoading(true);
    try {
      const data = await api<SubmissionItem[]>(`/programs/${program.id}/submissions`);
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setSubmissionsError(err?.message || "Daftar pendaftar gagal dimuat.");
    } finally {
      setSubmissionsLoading(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Konten publik</p>
          <h1 className="page-title">Program & Kegiatan</h1>
          <p className="page-subtitle">
            Kelola program fakultas, foto, field pendaftaran dinamis, dan lihat daftar pendaftar
            mahasiswa.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/informasi/program" className="btn btn-secondary" target="_blank" rel="noreferrer">
            <Icon name="external" size={16} /> Lihat halaman publik
          </Link>
          <button type="button" className="btn" onClick={openCreate}>
            <Icon name="plus" size={16} /> Tambah program
          </button>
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
            <Icon name="program" size={14} /> Total program
          </span>
          <span className="ops-stat-value">{stats.total}</span>
          <span className="ops-stat-note">terdaftar di sistem</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="check" size={14} /> Pendaftaran dibuka
          </span>
          <span className="ops-stat-value">{stats.dibuka}</span>
          <span className="ops-stat-note">status program DIBUKA</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Total pendaftar
          </span>
          <span className="ops-stat-value">{stats.pendaftar}</span>
          <span className="ops-stat-note">dari seluruh program</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="clock" size={14} /> Tenggat dekat
          </span>
          <span className="ops-stat-value">{stats.tenggatDekat}</span>
          <span className="ops-stat-note">program DIBUKA berakhir 7 hari</span>
        </div>
      </div>

      <div className="card reveal adm-program-toolbar">
        <div className="adm-program-toolbar-left">
          <div className="field program-search">
            <label htmlFor="program-search">Cari program</label>
            <div className="program-search-input">
              <Icon name="search" size={16} />
              <input
                id="program-search"
                className="input"
                placeholder="Judul, kategori, penyelenggara, atau lokasi"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="adm-program-status-filters">
            <span className="adm-program-filter-label">Status</span>
            <button
              type="button"
              className={`chip ${statusFilter === "SEMUA" ? "is-active" : ""}`}
              onClick={() => setStatusFilter("SEMUA")}
            >
              Semua
              <span className="chip-count">{programs.length}</span>
            </button>
            <button
              type="button"
              className={`chip ${statusFilter === "DIBUKA" ? "is-active" : ""}`}
              onClick={() => setStatusFilter("DIBUKA")}
            >
              Dibuka
              <span className="chip-count">{stats.dibuka}</span>
            </button>
            <button
              type="button"
              className={`chip ${statusFilter === "DITUTUP" ? "is-active" : ""}`}
              onClick={() => setStatusFilter("DITUTUP")}
            >
              Ditutup
              <span className="chip-count">{programs.filter((p) => p.status === "DITUTUP").length}</span>
            </button>
          </div>
        </div>
        <div className="adm-program-toolbar-right">
          <label className="adm-program-sort-label">Urutkan</label>
          <select
            className="input adm-program-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Urutkan daftar program"
          >
            <option value="baru">Terbaru</option>
            <option value="lama">Terlama</option>
            <option value="judul">Nama (A-Z)</option>
          </select>
          <span className="badge badge-plain">{visible.length} program</span>
        </div>
      </div>

      {loading ? (
        <div className="program-manage-grid">
          {[0, 1, 2].map((i) => (
            <div className="card" key={i}>
              <div className="skeleton program-manage-skeleton" />
              <div className="skeleton" style={{ width: "65%", height: 20, marginTop: 12 }} />
              <div className="skeleton" style={{ width: "90%", marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : programs.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="program" size={24} />
            <p className="empty-title">Belum ada program</p>
            <p className="empty-text">
              Tambahkan program atau kegiatan fakultas untuk ditampilkan di halaman informasi
              publik beserta formulir pendaftarannya.
            </p>
            <button type="button" className="btn" onClick={openCreate}>
              <Icon name="plus" size={15} /> Tambah program
            </button>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="search" size={24} />
            <p className="empty-title">Program tidak ditemukan</p>
            <p className="empty-text">Ubah kata kunci pencarian untuk melihat program lain.</p>
          </div>
        </div>
      ) : (
        <div className="program-manage-grid">
          {visible.map((program) => {
            const range =
              program.tanggalMulai || program.tanggalSelesai
                ? [fmtDate(program.tanggalMulai), fmtDate(program.tanggalSelesai)]
                    .filter((v) => v && v !== "-")
                    .join(" - ")
                : "";
            const canDaftar =
              program.status === "DIBUKA" &&
              program.tenggatPendaftaran &&
              new Date(program.tenggatPendaftaran) >= new Date();
            return (
              <article className="card adm-program-card" key={program.id}>
                <div className="adm-program-media">
                  {program.foto ? (
                    <img src={mediaUrl(program.foto)} alt={program.judul} loading="lazy" />
                  ) : (
                    <span className="adm-program-fallback" aria-hidden="true">
                      <Icon name="program" size={28} />
                    </span>
                  )}
                  <span
                    className={`badge adm-program-status ${
                      program.status === "DIBUKA" ? "badge-success" : "badge-muted"
                    }`}
                  >
                    {program.status === "DIBUKA" ? "Dibuka" : "Ditutup"}
                  </span>
                  {canDaftar && (
                    <span className="badge adm-program-open">Bisa daftar</span>
                  )}
                </div>
                <div className="adm-program-body">
                  <div>
                    {program.kategori && (
                      <span className="adm-program-kategori">{program.kategori}</span>
                    )}
                    <h2 className="adm-program-title">{program.judul}</h2>
                    {program.deskripsi && (
                      <p className="adm-program-excerpt">{program.deskripsi}</p>
                    )}
                  </div>
                  <div className="adm-program-meta">
                    <span>
                      <Icon name="users" size={13} /> {program.jumlahPendaftar || 0} pendaftar
                    </span>
                    <span>
                      <Icon name="content" size={13} /> {program.fields?.length || 0} field
                    </span>
                    {range && (
                      <span>
                        <Icon name="calendar" size={13} /> {range}
                      </span>
                    )}
                    {program.tenggatPendaftaran && (
                      <span>
                        <Icon name="clock" size={13} /> Tenggat {fmtDate(program.tenggatPendaftaran)}
                      </span>
                    )}
                  </div>
                  <div className="adm-program-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(program)}>
                      <Icon name="edit" size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleStatus(program)}
                    >
                      <Icon name={program.status === "DIBUKA" ? "lock" : "check"} size={13} />{" "}
                      {program.status === "DIBUKA" ? "Tutup pendaftaran" : "Buka pendaftaran"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openSubmissions(program)}
                    >
                      <Icon name="users" size={13} /> Pendaftar ({program.jumlahPendaftar || 0})
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() => deleteProgram(program)}
                    >
                      <Icon name="trash" size={13} /> Hapus
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={editorOpen}
        onClose={closeEditor}
        size="xl"
        eyebrow={form.id ? "Ubah program" : "Program baru"}
        title={form.id ? form.judul || "Ubah program" : "Tambah program"}
        subtitle="Lengkapi informasi program, foto, dan field formulir pendaftaran."
      >
        <form className="form-grid program-editor" onSubmit={saveProgram}>
          {formError && (
            <div className="alert alert-danger" role="alert">
              {formError}
            </div>
          )}

          <div className="form-section-title">Informasi program</div>
          <div className="form-row">
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              <span className="field-label">Judul program *</span>
              <input
                className="input"
                value={form.judul}
                onChange={(e) => patchForm({ judul: e.target.value })}
                placeholder="Seminar Nasional Kecerdasan Buatan"
                required
                data-autofocus
              />
            </label>
          </div>
          <div className="form-row">
            <label className="field">
              <span className="field-label">Kategori</span>
              <input
                className="input"
                value={form.kategori}
                onChange={(e) => patchForm({ kategori: e.target.value })}
                placeholder="Seminar, Pelatihan, Lomba..."
              />
            </label>
            <label className="field">
              <span className="field-label">Penyelenggara</span>
              <input
                className="input"
                value={form.penyelenggara}
                onChange={(e) => patchForm({ penyelenggara: e.target.value })}
                placeholder="Fakultas Ilmu Komputer"
              />
            </label>
            <label className="field">
              <span className="field-label">Lokasi</span>
              <input
                className="input"
                value={form.lokasi}
                onChange={(e) => patchForm({ lokasi: e.target.value })}
                placeholder="Aula ITG / Daring"
              />
            </label>
            <label className="field">
              <span className="field-label">Status pendaftaran</span>
              <select
                className="input"
                value={form.status}
                onChange={(e) => patchForm({ status: e.target.value as "DIBUKA" | "DITUTUP" })}
              >
                <option value="DIBUKA">Dibuka</option>
                <option value="DITUTUP">Ditutup</option>
              </select>
            </label>
          </div>

          <div className="form-row">
            <label className="field">
              <span className="field-label">Tanggal mulai</span>
              <input
                className="input"
                type="date"
                value={form.tanggalMulai}
                onChange={(e) => patchForm({ tanggalMulai: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Tanggal selesai</span>
              <input
                className="input"
                type="date"
                value={form.tanggalSelesai}
                onChange={(e) => patchForm({ tanggalSelesai: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Tenggat pendaftaran</span>
              <input
                className="input"
                type="date"
                value={form.tenggatPendaftaran}
                onChange={(e) => patchForm({ tenggatPendaftaran: e.target.value })}
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Deskripsi program</span>
            <textarea
              className="input"
              rows={4}
              value={form.deskripsi}
              onChange={(e) => patchForm({ deskripsi: e.target.value })}
              placeholder="Jelaskan tema, sasaran peserta, dan informasi penting lainnya."
            />
          </label>

          <div className="field">
            <span className="field-label">Foto program</span>
            <div className="program-photo-field">
              <div className="program-photo-preview">
                {form.foto ? (
                  <img src={mediaUrl(form.foto)} alt="Pratinjau foto program" />
                ) : (
                  <span className="program-card-fallback" aria-hidden="true">
                    <Icon name="program" size={26} />
                  </span>
                )}
              </div>
              <div className="program-photo-controls">
                <input
                  className="input mono"
                  value={form.foto}
                  onChange={(e) => patchForm({ foto: e.target.value })}
                  placeholder="/uploads/... atau https://..."
                />
                <div className="program-photo-actions">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={onPhotoSelected}
                    hidden
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={uploadingPhoto}
                  >
                    <Icon name="upload" size={13} />{" "}
                    {uploadingPhoto ? "Mengunggah..." : "Unggah foto"}
                  </button>
                  {form.foto && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => patchForm({ foto: "" })}
                    >
                      Hapus foto
                    </button>
                  )}
                </div>
                <span className="field-hint">Gunakan gambar PNG, JPG, atau WEBP maksimal 10 MB.</span>
              </div>
            </div>
          </div>

          <div className="form-section-title" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <span>Field formulir pendaftaran</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={addField}>
              <Icon name="plus" size={13} /> Tambah field
            </button>
          </div>
          <p className="field-hint" style={{ marginTop: -6 }}>
            Field ditampilkan berurutan pada formulir pendaftaran publik. Tipe field menentukan
            validasi isian: teks, angka, email, tanggal, atau unggah berkas.
          </p>

          {form.fields.length === 0 ? (
            <div className="program-field-empty">
              <Icon name="content" size={20} />
              <span>Belum ada field. Tambahkan minimal satu field agar mahasiswa dapat mendaftar.</span>
            </div>
          ) : (
            <div className="program-field-list">
              {form.fields.map((field, index) => (
                <div className="program-field-row" key={field.id || `new-${index}`}>
                  <div className="program-field-head">
                    <span className="program-field-index">Field {index + 1}</span>
                    <div className="program-field-tools">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Naikkan field ${index + 1}`}
                        onClick={() => moveField(index, -1)}
                        disabled={index === 0}
                      >
                        <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}>
                          <Icon name="chevron" size={13} />
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Turunkan field ${index + 1}`}
                        onClick={() => moveField(index, 1)}
                        disabled={index === form.fields.length - 1}
                      >
                        <span style={{ display: "inline-flex", transform: "rotate(90deg)" }}>
                          <Icon name="chevron" size={13} />
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost-danger btn-sm"
                        aria-label={`Hapus field ${index + 1}`}
                        onClick={() => removeField(index)}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="form-row program-field-grid">
                    <label className="field">
                      <span className="field-label">Label *</span>
                      <input
                        className="input"
                        value={field.label}
                        onChange={(e) => patchField(index, { label: e.target.value })}
                        placeholder="Nama lengkap"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Tipe field</span>
                      <select
                        className="input"
                        value={field.tipe}
                        onChange={(e) => patchField(index, { tipe: e.target.value as FieldType })}
                      >
                        {FIELD_TYPES.map((type) => (
                          <option key={type.value} value={type.value}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">Placeholder</span>
                      <input
                        className="input"
                        value={field.placeholder}
                        onChange={(e) => patchField(index, { placeholder: e.target.value })}
                        placeholder="Teks bantuan di dalam isian"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Keterangan</span>
                      <input
                        className="input"
                        value={field.bantuan}
                        onChange={(e) => patchField(index, { bantuan: e.target.value })}
                        placeholder="Petunjuk singkat untuk pengisi"
                      />
                    </label>
                  </div>
                  <label className="check-row program-field-required">
                    <input
                      type="checkbox"
                      checked={field.wajib}
                      onChange={(e) => patchField(index, { wajib: e.target.checked })}
                    />
                    <span>Wajib diisi</span>
                    <span className="badge badge-plain" style={{ marginLeft: "auto" }}>
                      {FIELD_TYPE_LABEL[field.tipe] || field.tipe}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          )}

          <div className="program-form-actions">
            <button type="button" className="btn btn-secondary" onClick={closeEditor} disabled={saving}>
              Batal
            </button>
            <button type="submit" className="btn" disabled={saving || uploadingPhoto}>
              <Icon name="check" size={15} /> {saving ? "Menyimpan..." : "Simpan program"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!submissionsProgram}
        onClose={() => setSubmissionsProgram(null)}
        size="xl"
        eyebrow="Daftar pendaftar"
        title={submissionsProgram ? `Pendaftar: ${submissionsProgram.judul}` : ""}
        subtitle={
          submissionsLoading
            ? "Memuat data pendaftar..."
            : `${submissions.length} pendaftar tercatat`
        }
      >
        {submissionsLoading ? (
          <div className="program-submissions">
            {[0, 1].map((i) => (
              <div className="card" key={i} style={{ padding: 14, margin: 0 }}>
                <div className="skeleton" style={{ width: "35%", height: 16 }} />
                <div className="skeleton" style={{ width: "75%", marginTop: 10 }} />
                <div className="skeleton" style={{ width: "55%", marginTop: 8 }} />
              </div>
            ))}
          </div>
        ) : submissionsError ? (
          <div className="alert alert-danger" role="alert">
            {submissionsError}
          </div>
        ) : submissions.length === 0 ? (
          <div className="empty">
            <Icon name="users" size={24} />
            <p className="empty-title">Belum ada pendaftar</p>
            <p className="empty-text">
              Pendaftaran yang dikirim melalui halaman informasi publik akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="program-submissions">
            {submissions.map((submission, index) => (
              <article className="card program-submission-card" key={submission.id}>
                <div className="program-submission-head">
                  <span className="program-submission-index">Pendaftar #{submissions.length - index}</span>
                  <span className="field-hint">{formatDateTime(submission.createdAt)}</span>
                </div>
                <dl className="program-submission-values">
                  {submission.values.map((value) => (
                    <div key={value.id}>
                      <dt>
                        {value.label}
                        <span className="badge badge-plain">{FIELD_TYPE_LABEL[value.tipe] || value.tipe}</span>
                      </dt>
                      <dd>
                        {value.tipe === "FILE" ? (
                          <a href={fileUrl(value.nilai)} target="_blank" rel="noreferrer" className="app-file-link">
                            <Icon name="external" size={12} /> {value.namaBerkas || "Buka berkas"}
                          </a>
                        ) : (
                          <span style={{ whiteSpace: "pre-line" }}>
                            {value.tipe === "DATE" ? fmtDate(value.nilai) : value.nilai}
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
        )}
      </Modal>

      {confirmDialog}
    </>
  );
}
