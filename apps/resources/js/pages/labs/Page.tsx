"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, uploadFile, fileUrl, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal, useConfirm } from "@/components/Modal";
import { labDisplayName, labRoom } from "@/lib/lab-label";

const MAX_LAB_PHOTOS = 8;
const MAX_LAB_PHOTO_BYTES = 10 * 1024 * 1024;

type PhotoDraft = {
  key: string;
  /** URL tersimpan; kosong untuk foto yang baru dipilih. */
  url?: string;
  file?: File;
  preview: string;
};

const EMPTY = {
  kode: "",
  nama: "",
  kapasitas: 30,
  lokasi: "",
  photos: [] as PhotoDraft[],
};

function savedPhotos(lab: any): PhotoDraft[] {
  const paths: string[] =
    Array.isArray(lab?.fotoUrls) && lab.fotoUrls.length
      ? lab.fotoUrls.filter((url: unknown): url is string => typeof url === "string" && !!url)
      : lab?.foto
        ? [lab.foto]
        : [];
  return paths.slice(0, MAX_LAB_PHOTOS).map((url, index) => ({
    key: `saved-${lab.id}-${index}-${url}`,
    url,
    preview: fileUrl(url),
  }));
}

function draftFromFile(file: File, index: number): PhotoDraft {
  return {
    key: `draft-${Date.now()}-${index}-${file.name}-${file.size}`,
    file,
    preview: URL.createObjectURL(file),
  };
}

function revokePhoto(photo: PhotoDraft) {
  if (photo.file && photo.preview.startsWith("blob:")) {
    URL.revokeObjectURL(photo.preview);
  }
}

function revokePhotos(photos: PhotoDraft[] | undefined) {
  for (const photo of photos || []) revokePhoto(photo);
}

function LabPhotoManager({
  id,
  photos,
  onChange,
  onError,
  disabled,
}: {
  id: string;
  photos: PhotoDraft[];
  onChange: (photos: PhotoDraft[]) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const atLimit = photos.length >= MAX_LAB_PHOTOS;

  function addFiles(files: FileList | null) {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    const remaining = MAX_LAB_PHOTOS - photos.length;
    if (remaining <= 0) {
      onError(`Maksimal ${MAX_LAB_PHOTOS} foto per lab.`);
      return;
    }
    if (selected.length > remaining) {
      onError(`Maksimal ${MAX_LAB_PHOTOS} foto per lab. ${remaining} slot tersisa.`);
    }
    const accepted = selected.slice(0, remaining);
    const tooLarge = accepted.find((file) => file.size > MAX_LAB_PHOTO_BYTES);
    if (tooLarge) {
      onError(`${tooLarge.name} melebihi 10 MB.`);
      return;
    }
    const invalid = accepted.find((file) => !/^image\/(png|jpeg|webp)$/.test(file.type));
    if (invalid) {
      onError(`${invalid.name} bukan gambar PNG, JPG, atau WEBP.`);
      return;
    }
    onChange([...photos, ...accepted.map((file, index) => draftFromFile(file, index))]);
  }

  function remove(photo: PhotoDraft) {
    revokePhoto(photo);
    onChange(photos.filter((item) => item.key !== photo.key));
  }

  function makeCover(photo: PhotoDraft) {
    onChange([photo, ...photos.filter((item) => item.key !== photo.key)]);
  }

  return (
    <div className="field lab-photo-field">
      <div className="lab-photo-head">
        <label htmlFor={id}>Foto lab</label>
        <span className={`lab-photo-count ${atLimit ? "is-limit" : ""}`}>
          {photos.length}/{MAX_LAB_PHOTOS}
        </span>
      </div>
      <p className="field-hint">
        Foto pertama menjadi sampul kartu dan halaman informasi. Maksimal {MAX_LAB_PHOTOS} foto, 10
        MB per berkas.
      </p>
      {photos.length > 0 && (
        <div className="lab-photo-grid">
          {photos.map((photo, index) => (
            <figure className={`lab-photo-item ${index === 0 ? "is-cover" : ""}`} key={photo.key}>
              <img src={photo.preview} alt={`Foto lab ${index + 1}`} loading="lazy" />
              <figcaption>
                <span>{photo.file ? "Baru" : "Tersimpan"}</span>
                {index === 0 && <strong>Sampul</strong>}
              </figcaption>
              <div className="lab-photo-actions">
                {index > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => makeCover(photo)}
                    disabled={disabled}
                  >
                    Jadikan sampul
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => remove(photo)}
                  disabled={disabled}
                >
                  Hapus
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}
      <label
        className={`lab-photo-add ${atLimit || disabled ? "is-disabled" : ""}`}
        htmlFor={id}
      >
        <Icon name={atLimit ? "check" : "plus"} size={16} />
        <span>{atLimit ? "Batas foto tercapai" : "Tambah foto"}</span>
      </label>
      <input
        id={id}
        className="lab-photo-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        disabled={disabled || atLimit}
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}

export default function LabsPage() {
  const [labs, setLabs] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [form, setForm] = useState<any>(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [editLab, setEditLab] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [editMsg, setEditMsg] = useState<{ type: string; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const canManageLab = ["ADMIN_SYSTEM", "COORDINATOR"].includes(me?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({});
      const labsUrl = "/labs" + (Object.keys(per).length ? "?" + new URLSearchParams(per as Record<string, string>).toString() : "");
      const [labList, sched, meRes] = await Promise.all([
        api<any[]>(labsUrl),
        api<any[]>("/schedules").catch(() => []),
        api<{ user: any }>("/auth/me"),
      ]);
      setLabs(labList);
      setSchedules(sched);
      setMe(meRes.user);
      if (["ADMIN_SYSTEM", "COORDINATOR"].includes(meRes.user.role)) {
        setInventory(await api<any[]>("/inventory").catch(() => []));
      }
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

  // Muat ulang lab saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const stats = useMemo(() => {
    const map: Record<string, { sessions: number; assets: number; broken: number }> = {};
    for (const l of labs) map[l.id] = { sessions: 0, assets: 0, broken: 0 };
    for (const s of schedules) if (map[s.labId]) map[s.labId].sessions += 1;
    for (const it of inventory) {
      if (!map[it.labId]) continue;
      map[it.labId].assets += 1;
      if (it.kondisi === "RUSAK" || it.kondisi === "PERLU_PERAWATAN") map[it.labId].broken += 1;
    }
    return map;
  }, [labs, schedules, inventory]);

  async function uploadDrafts(photos: PhotoDraft[]): Promise<string[]> {
    const urls: string[] = [];
    for (const photo of photos) {
      if (photo.url) urls.push(photo.url);
      else if (photo.file) urls.push((await uploadFile(photo.file)).url);
    }
    return urls;
  }

  function openEdit(lab: any) {
    setEditMsg(null);
    setEditLab(lab);
    setEditForm({
      kode: lab.kode,
      nama: lab.nama,
      kapasitas: lab.kapasitas,
      lokasi: lab.lokasi,
      status: lab.status,
      photos: savedPhotos(lab),
    });
  }

  function closeEdit() {
    revokePhotos(editForm.photos);
    setEditLab(null);
    setEditForm({});
    setEditMsg(null);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    const kode = form.kode;
    try {
      const fotoUrls = await uploadDrafts(form.photos);
      await api("/labs", {
        method: "POST",
        body: {
          kode: form.kode,
          nama: form.nama,
          kapasitas: Number(form.kapasitas),
          lokasi: form.lokasi,
          fotoUrls,
        },
      });
      revokePhotos(form.photos);
      setForm(EMPTY);
      setShowForm(false);
      await load();
      setMsg({ type: "success", text: `Lab ${kode} ditambahkan.` });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editLab) return;
    setEditMsg(null);
    setSaving(true);
    const kode = editForm.kode;
    try {
      const fotoUrls = await uploadDrafts(editForm.photos);
      await api(`/labs/${editLab.id}`, {
        method: "PUT",
        body: {
          kode: editForm.kode,
          nama: editForm.nama,
          kapasitas: Number(editForm.kapasitas),
          lokasi: editForm.lokasi,
          status: editForm.status,
          fotoUrls,
        },
      });
      revokePhotos(editForm.photos);
      setEditLab(null);
      setEditForm({});
      await load();
      setMsg({ type: "success", text: `Data ${kode} diperbarui.` });
    } catch (err: any) {
      setEditMsg({ type: "danger", text: err?.message || "Gagal menyimpan perubahan." });
    } finally {
      setSaving(false);
    }
  }

  async function remove(lab: any) {
    const ok = await confirm({
      title: "Nonaktifkan lab",
      message: `Nonaktifkan ${lab.kode}? Riwayat jadwal dan aset tetap tersimpan.`,
      confirmLabel: "Nonaktifkan",
    });
    if (!ok) return;
    try {
      await api(`/labs/${lab.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `${lab.kode} dinonaktifkan.` });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const totalKapasitas = labs.reduce((sum, l) => sum + (l.kapasitas || 0), 0);
  const totalSesi = schedules.length;
  const totalAset = inventory.length;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Data referensi</p>
          <h1 className="page-title">Manajemen Lab</h1>
          <p className="page-subtitle">Kapasitas, lokasi, dan status setiap laboratorium.</p>
        </div>
        {canManageLab && (
          <div className="page-actions">
            <button className="btn" onClick={() => setShowForm((v) => !v)}>
              <Icon name={showForm ? "close" : "plus"} size={16} /> {showForm ? "Tutup form" : "Tambah lab"}
            </button>
          </div>
        )}
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="lab" size={14} /> Lab aktif
          </span>
          <span className="ops-stat-value">{labs.filter((l) => l.status === "AKTIF").length}</span>
          <span className="ops-stat-note">dari {labs.length} lab terdaftar</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Total kapasitas
          </span>
          <span className="ops-stat-value">{totalKapasitas}</span>
          <span className="ops-stat-note">kursi praktikum</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Sesi terjadwal
          </span>
          <span className="ops-stat-value">{totalSesi}</span>
          <span className="ops-stat-note">semester aktif</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="inventory" size={14} /> Aset tercatat
          </span>
          <span className="ops-stat-value">{totalAset}</span>
          <span className="ops-stat-note">inventaris aktif</span>
        </div>
      </div>

      {showForm && canManageLab && (
        <div className="card reveal" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Lab baru</h2>
              <p className="card-note">Isi data laboratorium untuk dikelola.</p>
            </div>
          </div>
          <form onSubmit={create} className="form-row">
            <div className="field">
              <label htmlFor="lab-kode">Kode</label>
              <input id="lab-kode" className="input" placeholder="C301" value={form.kode} onChange={(e) => setForm({ ...form, kode: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="lab-nama">Nama lab</label>
              <input id="lab-nama" className="input" placeholder="Lab Pemrograman" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="lab-kapasitas">Kapasitas</label>
              <input id="lab-kapasitas" className="input" type="number" min={1} value={form.kapasitas} onChange={(e) => setForm({ ...form, kapasitas: Number(e.target.value) })} required />
            </div>
            <div className="field">
              <label htmlFor="lab-lokasi">Lokasi</label>
              <input id="lab-lokasi" className="input" placeholder="Gedung C, lantai 3" value={form.lokasi} onChange={(e) => setForm({ ...form, lokasi: e.target.value })} required />
            </div>
            <LabPhotoManager
              id="lab-foto"
              photos={form.photos}
              onChange={(photos) => setForm({ ...form, photos })}
              onError={(text) => setMsg({ type: "danger", text })}
              disabled={saving}
            />
            <div className="field" style={{ justifyContent: "flex-end" }}>
              <button className="btn" type="submit" disabled={saving}>
                {saving ? "Menyimpan…" : "Simpan lab"}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="stat-grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="stat-card">
              <div className="skeleton" style={{ width: "40%" }} />
              <div className="skeleton" style={{ width: "70%", height: 22, marginTop: 12 }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="lab-grid">
          {labs.length === 0 ? (
            <div className="lab-card-empty">
              <Icon name="lab" size={26} />
              <p className="lab-card-empty-title">Belum ada lab terdaftar</p>
              <p className="lab-card-empty-text">
                {canManageLab
                  ? "Tambahkan ruang praktikum pertama agar jadwal dan inventaris dapat dikelola."
                  : "Hubungi koordinator untuk menambahkan ruang praktikum."}
              </p>
            </div>
          ) : (
            labs.map((lab) => {
              const st = stats[lab.id] || { sessions: 0, assets: 0, broken: 0 };
              const namaLab = labDisplayName(lab.nama, lab.kode);
              const ruangLab = labRoom(lab.nama, lab.lokasi);
              const photoPaths: string[] =
                Array.isArray(lab.fotoUrls) && lab.fotoUrls.length
                  ? lab.fotoUrls
                  : lab.foto
                    ? [lab.foto]
                    : [];
              const coverFoto = photoPaths[0];
              return (
                <article className={`lab-card-enhanced ${lab.status === "NONAKTIF" ? "status-nonaktif" : ""}`} key={lab.id}>
                  <div className="lab-card-header">
                    <div className="lab-card-identity">
                      <span className="lab-card-kode">{lab.kode}</span>
                      <h2 className="lab-card-name">{namaLab}</h2>
                      <p className="lab-card-subtitle">{ruangLab}</p>
                    </div>
                    <span className={`badge ${lab.status === "AKTIF" ? "badge-success" : "badge-muted"}`}>
                      {lab.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  <div className="lab-card-media">
                    {coverFoto ? (
                      <img
                        src={fileUrl(coverFoto)}
                        alt={`Foto ${namaLab} - ${ruangLab}`}
                        className="lab-card-image"
                      />
                    ) : (
                      <div className="lab-card-image lab-card-image-fallback" role="img" aria-label={`Placeholder ${lab.kode}`}>
                        <Icon name="lab" size={28} />
                        <span>{lab.kode}</span>
                      </div>
                    )}
                    {photoPaths.length > 1 && (
                      <span className="lab-card-photo-count">{photoPaths.length} foto</span>
                    )}
                  </div>

                  <div className="lab-card-body">
                    <div className="lab-card-meta">
                      <span>
                        <Icon name="lab" size={12} className="icon-inline" />
                        {ruangLab}
                      </span>
                      <span className="meta-divider"></span>
                      <span>{lab.kapasitas} kursi</span>
                      <span className="meta-divider"></span>
                      <span>{st.sessions} sesi</span>
                    </div>

                    <div className="lab-card-stats">
                      <div>
                        <span className="lab-card-stat-label">Aset tercatat</span>
                        <strong className="num">{st.assets}</strong>
                      </div>
                      <div>
                        <span className="lab-card-stat-label">Bermasalah</span>
                        <strong className={`num ${st.broken ? "is-alert" : ""}`}>{st.broken}</strong>
                      </div>
                    </div>

                    {canManageLab && (
                      <div className="lab-card-actions">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEdit(lab)}
                        >
                          Ubah
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => remove(lab)}>
                          Nonaktifkan
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {editLab && (
        <Modal
          open
          onClose={closeEdit}
          title={`Ubah ${editLab.kode}`}
          eyebrow="Data lab"
          subtitle="Kelola data ruang dan galeri fotonya. Foto pertama menjadi sampul di halaman informasi."
          footer={
            <button type="submit" form="lab-edit-form" className="btn" disabled={saving}>
              {saving ? "Menyimpan…" : "Simpan perubahan"}
            </button>
          }
        >
          {editMsg && (
            <div className={`alert alert-${editMsg.type}`} role="status" style={{ marginBottom: 12 }}>
              {editMsg.text}
            </div>
          )}
          <form id="lab-edit-form" onSubmit={saveEdit} className="form-row">
            <div className="field">
              <label htmlFor="edit-kode">Kode lab</label>
              <input id="edit-kode" data-autofocus className="input" value={editForm.kode} onChange={(e) => setEditForm({ ...editForm, kode: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="edit-nama">Nama</label>
              <input id="edit-nama" className="input" value={editForm.nama} onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="edit-kapasitas">Kapasitas</label>
              <input id="edit-kapasitas" className="input" type="number" min={1} value={editForm.kapasitas} onChange={(e) => setEditForm({ ...editForm, kapasitas: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="edit-lokasi">Lokasi</label>
              <input id="edit-lokasi" className="input" value={editForm.lokasi} onChange={(e) => setEditForm({ ...editForm, lokasi: e.target.value })} required />
            </div>
            <LabPhotoManager
              id="edit-foto"
              photos={editForm.photos || []}
              onChange={(photos) => setEditForm({ ...editForm, photos })}
              onError={(text) => setEditMsg({ type: "danger", text })}
              disabled={saving}
            />
            <div className="field">
              <label htmlFor="edit-status">Status</label>
              <select id="edit-status" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                <option value="AKTIF">Aktif</option>
                <option value="NONAKTIF">Nonaktif</option>
              </select>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}
