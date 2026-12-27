"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { mediaUrl } from "@/lib/site";
import { uploadFile } from "@/lib/api";
import { Icon } from "@/components/Icon";

type PrestasiItem = {
  title?: string;
  student?: string;
  year?: string;
  level?: string;
  description?: string;
  image?: string;
};

type PrestasiData = {
  title?: string;
  note?: string;
  items?: PrestasiItem[];
};

type PrestasiPanelProps = {
  prestasi: PrestasiData;
  selectedIndex: number | null;
  onSelect: (index: number | null) => void;
  search: string;
  onSearchChange: (value: string) => void;
  levelFilter: string;
  onLevelFilterChange: (value: string) => void;
  onPatch: (path: (string | number)[], value: any) => void;
  onAdd: () => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
};

const DEFAULT_LEVELS = ["Internasional", "Nasional", "Regional", "Kampus"];

/** Kontrol unggah foto prestasi: unggah berkas atau tempel tautan gambar. */
function PrestasiPhotoControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const result = await uploadFile(file);
      onChange(result.url);
    } catch (err: any) {
      setError(err?.message || "Foto prestasi gagal diunggah.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="adm-prestasi-photo-box">
      <div className="adm-prestasi-upload">
        <span className="adm-prestasi-upload-icon" aria-hidden="true">
          <Icon name="upload" size={16} />
        </span>
        <div className="adm-prestasi-upload-copy">
          <strong>{value ? "Foto siap ditampilkan" : "Unggah foto prestasi"}</strong>
          <span>PNG, JPG, WebP, atau GIF. Disarankan lanskap 4:3.</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? "Mengunggah…" : value ? "Ganti foto" : "Pilih foto"}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={handleFile}
      />
      <label className="field adm-prestasi-photo-url">
        <span className="field-label">Atau tempel alamat gambar</span>
        <input
          className="input mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="/uploads/namaberkas.jpg atau https://..."
          maxLength={500}
        />
      </label>
      {value && (
        <button
          type="button"
          className="btn btn-ghost-danger btn-sm adm-prestasi-photo-remove"
          onClick={() => onChange("")}
        >
          <Icon name="trash" size={13} /> Hapus foto
        </button>
      )}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Studio pengelolaan prestasi mahasiswa: daftar kartu di kiri, editor + pratinjau di kanan. */
export default function PrestasiPanel({
  prestasi,
  selectedIndex,
  onSelect,
  search,
  onSearchChange,
  levelFilter,
  onLevelFilterChange,
  onPatch,
  onAdd,
  onMove,
  onRemove,
}: PrestasiPanelProps) {
  const items = useMemo<PrestasiItem[]>(
    () => (Array.isArray(prestasi?.items) ? prestasi.items : []),
    [prestasi?.items],
  );
  const sectionTitle = String(prestasi?.title ?? "");
  const sectionNote = String(prestasi?.note ?? "");

  const levels = useMemo(
    () =>
      Array.from(
        new Set(items.map((item) => String(item.level ?? "").trim()).filter(Boolean)),
      ),
    [items],
  );

  const stats = useMemo(() => {
    const years = items
      .map((item) => String(item.year ?? "").trim())
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a, "id", { numeric: true }));
    const withPhoto = items.filter((item) => String(item.image ?? "").trim()).length;
    return {
      total: items.length,
      levels: levels.length,
      latestYear: years[0] || "-",
      withPhoto,
    };
  }, [items, levels]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        if (levelFilter && String(item.level ?? "") !== levelFilter) return false;
        if (!keyword) return true;
        return [item.title, item.student, item.year, item.level, item.description]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword));
      });
  }, [items, levelFilter, search]);

  const filteredIndices = useMemo(() => filtered.map(({ index }) => index), [filtered]);

  useEffect(() => {
    if (items.length === 0) {
      if (selectedIndex !== null) onSelect(null);
      return;
    }
    if (selectedIndex === null || !filteredIndices.includes(selectedIndex)) {
      onSelect(filteredIndices.length > 0 ? filteredIndices[0] : null);
    }
  }, [items.length, filteredIndices, selectedIndex, onSelect]);

  useEffect(() => {
    if (levelFilter && !levels.includes(levelFilter)) {
      onLevelFilterChange("");
    }
  }, [levels, levelFilter, onLevelFilterChange]);

  const selectedItem = selectedIndex !== null ? items[selectedIndex] : undefined;
  const hasFilters = search.trim() !== "" || levelFilter !== "";

  function resetFilters() {
    onSearchChange("");
    onLevelFilterChange("");
  }

  return (
    <>
      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="award" size={14} /> Total prestasi
          </span>
          <span className="ops-stat-value">{stats.total}</span>
          <span className="ops-stat-note">kartu prestasi di beranda</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="prodi" size={14} /> Ragam tingkat
          </span>
          <span className="ops-stat-value">{stats.levels}</span>
          <span className="ops-stat-note">
            {levels.length > 0
              ? `${levels.slice(0, 2).join(", ")}${levels.length > 2 ? ` +${levels.length - 2}` : ""}`
              : "belum ada tingkat"}
          </span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Tahun terbaru
          </span>
          <span className="ops-stat-value">{stats.latestYear}</span>
          <span className="ops-stat-note">capaian paling baru</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="content" size={14} /> Foto terpasang
          </span>
          <span className="ops-stat-value">{stats.withPhoto}</span>
          <span className="ops-stat-note">dari {stats.total} kartu prestasi</span>
        </div>
      </div>

      <div className="card adm-prestasi-section reveal">
        <div className="adm-prestasi-section-head">
          <span className="adm-prestasi-section-icon" aria-hidden="true">
            <Icon name="award" size={18} />
          </span>
          <div className="adm-prestasi-section-copy">
            <h2 className="card-title">Pengaturan bagian prestasi</h2>
            <p className="card-note">
              Judul dan catatan pengantar di atas daftar kartu prestasi pada beranda publik.
            </p>
          </div>
          <span className="badge badge-info">Tampil di beranda</span>
        </div>
        <div className="form-grid adm-prestasi-meta-grid">
          <label className="field">
            <span className="field-label adm-prestasi-label-row">
              <span>Judul bagian</span>
              <span className="adm-prestasi-count">{sectionTitle.length}/160</span>
            </span>
            <input
              className="input"
              value={sectionTitle}
              maxLength={160}
              onChange={(event) => onPatch(["title"], event.target.value)}
              placeholder="Prestasi mahasiswa"
            />
          </label>
          <label className="field">
            <span className="field-label adm-prestasi-label-row">
              <span>Catatan bagian</span>
              <span className="adm-prestasi-count">{sectionNote.length}/1000</span>
            </span>
            <input
              className="input"
              value={sectionNote}
              maxLength={1000}
              onChange={(event) => onPatch(["note"], event.target.value)}
              placeholder="Keterangan singkat bagian prestasi"
            />
          </label>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="card adm-prestasi-empty reveal reveal-2">
          <span className="adm-prestasi-empty-icon" aria-hidden="true">
            <Icon name="award" size={28} />
          </span>
          <p className="empty-title">Belum ada prestasi mahasiswa</p>
          <p className="empty-text">
            Tambahkan capaian mahasiswa dalam bentuk kartu foto. Prestasi akan tampil di beranda
            publik dan dapat dibuka detailnya oleh pengunjung.
          </p>
          <button type="button" className="btn" onClick={onAdd}>
            <Icon name="plus" size={15} /> Tambah prestasi pertama
          </button>
        </div>
      ) : (
        <div className="adm-prestasi-workspace">
          <section className="card adm-prestasi-list-panel reveal" aria-label="Daftar prestasi">
            <div className="adm-prestasi-panel-head">
              <div>
                <span className="adm-prestasi-kicker">Daftar prestasi</span>
                <h2 className="card-title">Urutan kartu di beranda</h2>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onAdd}>
                <Icon name="plus" size={13} /> Tambah
              </button>
            </div>

            <div className="adm-prestasi-list-tools">
              <div className="adm-prestasi-search">
                <Icon name="search" size={15} />
                <input
                  className="input"
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder="Cari judul atau mahasiswa..."
                  aria-label="Cari prestasi"
                />
              </div>
              <select
                className="input adm-prestasi-level-filter"
                value={levelFilter}
                onChange={(event) => onLevelFilterChange(event.target.value)}
                aria-label="Filter tingkat prestasi"
              >
                <option value="">Semua tingkat</option>
                {levels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>

            {filtered.length === 0 ? (
              <div className="adm-prestasi-noresult">
                <Icon name="search" size={22} />
                <strong>Prestasi tidak ditemukan</strong>
                <span>Ubah kata kunci atau filter tingkat untuk melihat prestasi lain.</span>
                {hasFilters && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                    Reset pencarian
                  </button>
                )}
              </div>
            ) : (
              <div className="adm-prestasi-items">
                {filtered.map(({ item, index }) => {
                  const isSelected = selectedIndex === index;
                  return (
                    <article
                      className={`adm-prestasi-item ${isSelected ? "is-selected" : ""}`}
                      key={index}
                    >
                      <button
                        type="button"
                        className="adm-prestasi-item-main"
                        onClick={() => onSelect(index)}
                        aria-pressed={isSelected}
                      >
                        <span className="adm-prestasi-item-thumb">
                          {item.image ? (
                            <img src={mediaUrl(item.image)} alt="" loading="lazy" />
                          ) : (
                            <Icon name="award" size={20} />
                          )}
                          <span className="adm-prestasi-item-order">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                        </span>
                        <span className="adm-prestasi-item-copy">
                          <span className="adm-prestasi-item-title">
                            {item.title || "Prestasi baru"}
                          </span>
                          <span className="adm-prestasi-item-student">
                            {item.student || "Nama mahasiswa belum diisi"}
                          </span>
                          <span className="adm-prestasi-item-tags">
                            {item.level && <span className="badge badge-info">{item.level}</span>}
                            {item.year && <span className="badge badge-plain">{item.year}</span>}
                            {!item.image && <span className="badge badge-muted">Tanpa foto</span>}
                          </span>
                        </span>
                      </button>
                      <div className="adm-prestasi-item-tools">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`Naikkan prestasi ${index + 1}`}
                          title="Naikkan urutan"
                          onClick={() => onMove(index, -1)}
                          disabled={index === 0}
                        >
                          <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}>
                            <Icon name="chevron" size={13} />
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`Turunkan prestasi ${index + 1}`}
                          title="Turunkan urutan"
                          onClick={() => onMove(index, 1)}
                          disabled={index === items.length - 1}
                        >
                          <span style={{ display: "inline-flex", transform: "rotate(90deg)" }}>
                            <Icon name="chevron" size={13} />
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost-danger btn-sm"
                          aria-label={`Hapus prestasi ${index + 1}`}
                          title="Hapus prestasi"
                          onClick={() => onRemove(index)}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <p className="adm-prestasi-list-note">
              <Icon name="info" size={14} /> Urutan di sini sama dengan urutan kartu di beranda
              publik. Perubahan disimpan sekaligus dengan tombol Simpan prestasi.
            </p>
          </section>

          <aside className="card adm-prestasi-editor-panel reveal reveal-2" aria-label="Editor prestasi">
            {selectedItem && selectedIndex !== null ? (
              <>
                <div className="adm-prestasi-editor-head">
                  <div>
                    <span className="adm-prestasi-kicker">
                      Edit kartu #{String(selectedIndex + 1).padStart(2, "0")}
                    </span>
                    <h2 className="card-title">Pratinjau kartu publik</h2>
                  </div>
                  <span className="badge badge-plain">
                    {selectedIndex + 1} dari {items.length}
                  </span>
                </div>

                <div className="adm-prestasi-preview-shell">
                  <div className="adm-prestasi-preview-card">
                    <div className="adm-prestasi-preview-media">
                      {selectedItem.image ? (
                        <img
                          src={mediaUrl(selectedItem.image)}
                          alt={`Pratinjau foto ${selectedItem.title || "prestasi"}`}
                        />
                      ) : (
                        <span className="adm-prestasi-preview-fallback" aria-hidden="true">
                          <Icon name="award" size={26} />
                        </span>
                      )}
                      {selectedItem.level && (
                        <span className="adm-prestasi-preview-level">{selectedItem.level}</span>
                      )}
                    </div>
                    <div className="adm-prestasi-preview-body">
                      <h3 className="adm-prestasi-preview-title">
                        {selectedItem.title?.trim() || "Judul prestasi"}
                      </h3>
                      {selectedItem.student?.trim() && (
                        <p className="adm-prestasi-preview-student">
                          <Icon name="users" size={12} /> {selectedItem.student}
                        </p>
                      )}
                      <div className="adm-prestasi-preview-foot">
                        <span>
                          {selectedItem.year?.trim() ? `Tahun ${selectedItem.year.trim()}` : "Tahun belum diisi"}
                        </span>
                        <span className="adm-prestasi-preview-more">
                          Lihat detail
                          <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}>
                            <Icon name="chevron" size={10} />
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <PrestasiPhotoControl
                    value={selectedItem.image ?? ""}
                    onChange={(value) => onPatch(["items", selectedIndex, "image"], value)}
                  />
                </div>

                <div className="form-grid adm-prestasi-fields">
                  <label className="field adm-prestasi-span-2">
                    <span className="field-label adm-prestasi-label-row">
                      <span>Judul prestasi *</span>
                      <span className="adm-prestasi-count">
                        {String(selectedItem.title ?? "").length}/200
                      </span>
                    </span>
                    <input
                      className="input"
                      value={selectedItem.title ?? ""}
                      maxLength={200}
                      onChange={(event) =>
                        onPatch(["items", selectedIndex, "title"], event.target.value)
                      }
                      placeholder="Juara 1 Hackathon Nasional"
                    />
                  </label>

                  <div className="adm-prestasi-triple">
                    <label className="field">
                      <span className="field-label">Nama mahasiswa</span>
                      <input
                        className="input"
                        value={selectedItem.student ?? ""}
                        maxLength={200}
                        onChange={(event) =>
                          onPatch(["items", selectedIndex, "student"], event.target.value)
                        }
                        placeholder="Nama mahasiswa atau tim"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Tingkat</span>
                      <input
                        className="input"
                        list="prestasi-levels"
                        value={selectedItem.level ?? ""}
                        maxLength={60}
                        onChange={(event) =>
                          onPatch(["items", selectedIndex, "level"], event.target.value)
                        }
                        placeholder="Nasional"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Tahun</span>
                      <input
                        className="input"
                        value={selectedItem.year ?? ""}
                        maxLength={20}
                        onChange={(event) =>
                          onPatch(["items", selectedIndex, "year"], event.target.value)
                        }
                        placeholder="2026"
                      />
                    </label>
                  </div>

                  <label className="field adm-prestasi-span-2">
                    <span className="field-label adm-prestasi-label-row">
                      <span>Deskripsi</span>
                      <span className="adm-prestasi-count">
                        {String(selectedItem.description ?? "").length}/1000
                      </span>
                    </span>
                    <textarea
                      className="input"
                      rows={3}
                      value={selectedItem.description ?? ""}
                      maxLength={1000}
                      onChange={(event) =>
                        onPatch(["items", selectedIndex, "description"], event.target.value)
                      }
                      placeholder="Penjelasan singkat prestasi dan penyelenggara"
                    />
                  </label>
                </div>
              </>
            ) : (
              <div className="adm-prestasi-editor-empty">
                <span className="adm-prestasi-editor-empty-icon" aria-hidden="true">
                  <Icon name="search" size={22} />
                </span>
                <p className="empty-title">Pilih prestasi untuk diedit</p>
                <p className="empty-text">
                  Pilih salah satu kartu di daftar, atau ubah filter untuk menampilkan prestasi
                  lain.
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      <datalist id="prestasi-levels">
        {(levels.length > 0 ? levels : DEFAULT_LEVELS).map((level) => (
          <option key={level} value={level} />
        ))}
        {DEFAULT_LEVELS.filter((level) => !levels.includes(level)).map((level) => (
          <option key={level} value={level} />
        ))}
      </datalist>
    </>
  );
}
