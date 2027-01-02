"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, uploadFile } from "@/lib/api";
import { mediaUrl } from "@/lib/site";
import { Icon } from "@/components/Icon";
import PrestasiPanel from "./PrestasiPanel";

type Tab = "beranda" | "prestasi" | "menu" | "galeri";

const PAGE_LABEL: Record<string, string> = {
  jadwal: "Jadwal laboratorium",
  peminjaman: "Peminjaman laboratorium",
  kendala: "Pelaporan kendala",
  program: "Program",
  rekrutmen: "Rekrutmen",
};

const MENU_ICONS = [
  "calendar",
  "booking",
  "issue",
  "program",
  "recruitment",
  "lab",
  "book",
  "users",
  "attendance",
  "inventory",
  "report",
  "content",
  "info",
  "external",
];

const TAB_LABEL: Record<Tab, string> = {
  beranda: "Beranda & tentang",
  prestasi: "Prestasi mahasiswa",
  menu: "Menu & halaman",
  galeri: "Galeri",
};

/** Isian gambar: teks alamat gambar ditambah tombol unggah berkas. */
function ImageField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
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
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span style={{ display: "flex", gap: 6 }}>
        <input
          className="input mono"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/uploads/namaberkas.jpg"
        />
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          style={{ flex: "0 0 auto" }}
        >
          <Icon name="upload" size={13} /> {uploading ? "â€¦" : "Unggah"}
        </button>
      </span>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={handleFile}
      />
      {value && (
        <img
          src={mediaUrl(value)}
          alt={`Pratinjau ${label}`}
          style={{ marginTop: 6, width: "100%", maxHeight: 120, objectFit: "cover", borderRadius: 8 }}
        />
      )}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export default function KontenPage() {
  const [content, setContent] = useState<any>(null);
  const [role, setRole] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("beranda");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [selectedPrestasi, setSelectedPrestasi] = useState<number | null>(null);
  const [prestasiSearch, setPrestasiSearch] = useState("");
  const [prestasiLevel, setPrestasiLevel] = useState("");
  const dirty = useMemo(() => !!content && JSON.stringify(content) !== savedSnapshot, [content, savedSnapshot]);
  const isCoordinator = role === "COORDINATOR";
  const tabs: Tab[] = isCoordinator ? ["prestasi"] : (Object.keys(TAB_LABEL) as Tab[]);

  useEffect(() => {
    Promise.all([
      api<any>("/content"),
      api<{ user: any }>("/auth/me").catch(() => ({ user: null })),
    ])
      .then(([data, meRes]) => {
        const withDefaults = {
          ...data,
          prestasi: data?.prestasi ?? { title: "Prestasi mahasiswa", note: "", items: [] },
        };
        setContent(withDefaults);
        setSavedSnapshot(JSON.stringify(withDefaults));
        setSelectedPrestasi((withDefaults.prestasi?.items ?? []).length > 0 ? 0 : null);
        const currentRole = meRes?.user?.role ?? null;
        setRole(currentRole);
        if (currentRole === "COORDINATOR") {
          setTab("prestasi");
        }
      })
      .catch((e: any) => setMsg({ type: "danger", text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  // Peringatkan sebelum meninggalkan halaman dengan perubahan yang belum disimpan.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function update(path: (string | number)[], value: any) {
    setContent((prev: any) => {
      if (!prev) return prev;
      const next = JSON.parse(JSON.stringify(prev));
      let cursor = next;
      for (let i = 0; i < path.length - 1; i += 1) cursor = cursor[path[i]];
      cursor[path[path.length - 1]] = value;
      return next;
    });
  }

  function move(listPath: (string | number)[], index: number, direction: -1 | 1) {
    const list = listPath.reduce((acc: any, key) => acc?.[key], content);
    if (!Array.isArray(list)) return;
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    update(listPath, next);
  }

  function removeItem(listPath: (string | number)[], index: number) {
    const list = listPath.reduce((acc: any, key) => acc?.[key], content);
    if (!Array.isArray(list)) return;
    update(
      listPath,
      list.filter((_: any, i: number) => i !== index),
    );
  }

  function addMenuItem() {
    const items = content?.menu?.items ?? [];
    update(["menu", "items"], [
      ...items,
      {
        href: "/informasi/",
        label: "Menu baru",
        detail: "Keterangan singkat menu",
        icon: "info",
        enabled: true,
      },
    ]);
  }

  function addGalleryItem() {
    const items = content?.gallery?.items ?? [];
    update(["gallery", "items"], [
      ...items,
      {
        src: "/images/gallery-lab.jpg",
        alt: "Deskripsi foto laboratorium",
        label: "Label foto",
        caption: "Keterangan foto",
      },
    ]);
  }

  function addPrestasiItem() {
    const items = content?.prestasi?.items ?? [];
    update(["prestasi", "items"], [
      ...items,
      {
        title: "Prestasi baru",
        student: "",
        year: String(new Date().getFullYear()),
        level: "Nasional",
        description: "",
        image: "",
      },
    ]);
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const saved = isCoordinator
        ? await api<any>("/content/prestasi", { method: "PUT", body: { prestasi: content.prestasi } })
        : await api<any>("/content", { method: "PUT", body: content });
      const withDefaults = {
        ...saved,
        prestasi: saved?.prestasi ?? content.prestasi ?? { title: "Prestasi mahasiswa", note: "", items: [] },
      };
      setContent(withDefaults);
      setSavedSnapshot(JSON.stringify(withDefaults));
      setMsg({
        type: "success",
        text: isCoordinator ? "Prestasi mahasiswa disimpan." : "Konten halaman publik disimpan.",
      });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const menuAktif = useMemo(
    () => (content?.menu?.items ?? []).filter((item: any) => item.enabled).length,
    [content],
  );
  if (loading || !content) {
    return (
      <>
        <div className="page-header">
          <div>
            <p className="hero-eyebrow">Konten publik</p>
            <h1 className="page-title">Konten</h1>
            <p className="page-subtitle">Memuat konten halaman publikâ€¦</p>
          </div>
        </div>
        {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}
        <div className="skeleton" style={{ height: 300, borderRadius: 14 }} />
      </>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Konten publik</p>
          <h1 className="page-title">{isCoordinator ? "Prestasi Mahasiswa" : "Konten"}</h1>
          <p className="page-subtitle">
            {isCoordinator
              ? "Tambahkan dan kelola prestasi mahasiswa yang tampil di halaman informasi publik."
              : "Sunting teks, gambar, prestasi mahasiswa, dan urutan menu halaman informasi publik."}
          </p>
        </div>
        <div className="page-actions">
          <a
            href={isCoordinator ? "/#prestasi" : "/"}
            className="btn btn-secondary"
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="external" size={16} /> Lihat beranda
          </a>
          <button className="btn" onClick={save} disabled={saving || !dirty}>
            <Icon name="check" size={16} />{" "}
            {saving ? "Menyimpanâ€¦" : isCoordinator ? "Simpan prestasi" : "Simpan konten"}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      {!isCoordinator && (
        <div className="ops-strip reveal">
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="content" size={14} /> Menu aktif
            </span>
            <span className="ops-stat-value">{menuAktif}</span>
            <span className="ops-stat-note">dari {(content.menu?.items ?? []).length} menu</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="lab" size={14} /> Foto galeri
            </span>
            <span className="ops-stat-value">{(content.gallery?.items ?? []).length}</span>
            <span className="ops-stat-note">foto suasana laboratorium</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="book" size={14} /> Halaman informasi
            </span>
            <span className="ops-stat-value">{Object.keys(content.pages ?? {}).length}</span>
            <span className="ops-stat-note">judul dan pengantar</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="award" size={14} /> Prestasi mahasiswa
            </span>
            <span className="ops-stat-value">{(content.prestasi?.items ?? []).length}</span>
            <span className="ops-stat-note">tampil di beranda publik</span>
          </div>
        </div>
      )}

      <div className="chip-row" role="tablist" aria-label="Bagian konten">
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`chip ${tab === key ? "is-active" : ""}`}
            onClick={() => setTab(key)}
          >
            {TAB_LABEL[key]}
            {key === "prestasi" && (
              <span className="chip-count">{(content.prestasi?.items ?? []).length}</span>
            )}
            {key === "menu" && <span className="chip-count">{(content.menu?.items ?? []).length}</span>}
            {key === "galeri" && <span className="chip-count">{(content.gallery?.items ?? []).length}</span>}
          </button>
        ))}
      </div>

      {tab === "prestasi" && (
        <PrestasiPanel
          prestasi={content?.prestasi ?? { title: "Prestasi mahasiswa", note: "", items: [] }}
          selectedIndex={selectedPrestasi}
          onSelect={setSelectedPrestasi}
          search={prestasiSearch}
          onSearchChange={setPrestasiSearch}
          levelFilter={prestasiLevel}
          onLevelFilterChange={setPrestasiLevel}
          onPatch={(path, value) => update(path, value)}
          onAdd={addPrestasiItem}
          onMove={(index, direction) => move(["prestasi", "items"], index, direction)}
          onRemove={(index) => removeItem(["prestasi", "items"], index)}
        />
      )}

      {tab === "beranda" && (
        <div className="split-narrow">
          <div className="card reveal">
            <div className="card-head">
              <div>
                <h2 className="card-title">Hero beranda</h2>
                <p className="card-note">Bagian paling atas halaman publik.</p>
              </div>
            </div>
            <div className="form-grid">
              <p className="form-section-title" style={{ gridColumn: "1 / -1" }}>Identitas hero</p>
              <label className="field">
                <span className="field-label">Eyebrow</span>
                <input className="input" value={content.hero.eyebrow} onChange={(e) => update(["hero", "eyebrow"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Badge</span>
                <input className="input" value={content.hero.badge} onChange={(e) => update(["hero", "badge"], e.target.value)} />
              </label>
              <p className="form-section-title" style={{ gridColumn: "1 / -1" }}>Teks utama</p>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="field-label">Judul utama</span>
                <input className="input" value={content.hero.title} onChange={(e) => update(["hero", "title"], e.target.value)} />
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="field-label">Paragraf pembuka</span>
                <textarea className="input" rows={3} value={content.hero.lead} onChange={(e) => update(["hero", "lead"], e.target.value)} />
              </label>
              <p className="form-section-title" style={{ gridColumn: "1 / -1" }}>Tombol aksi</p>
              <label className="field">
                <span className="field-label">Label tombol utama</span>
                <input className="input" value={content.hero.primaryLabel} onChange={(e) => update(["hero", "primaryLabel"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Tautan tombol utama</span>
                <input className="input mono" value={content.hero.primaryHref} onChange={(e) => update(["hero", "primaryHref"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Label tombol kedua</span>
                <input className="input" value={content.hero.secondaryLabel} onChange={(e) => update(["hero", "secondaryLabel"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Tautan tombol kedua</span>
                <input className="input mono" value={content.hero.secondaryHref} onChange={(e) => update(["hero", "secondaryHref"], e.target.value)} />
              </label>
              <p className="form-section-title" style={{ gridColumn: "1 / -1" }}>Gambar hero</p>
              <ImageField
                label="Gambar hero"
                value={content.hero.image}
                onChange={(value) => update(["hero", "image"], value)}
                hint="Unggah JPG/PNG/WebP atau isi alamat gambar."
              />
              <label className="field">
                <span className="field-label">Alt gambar hero</span>
                <input className="input" value={content.hero.imageAlt} onChange={(e) => update(["hero", "imageAlt"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Keterangan badge</span>
                <input className="input" value={content.hero.badgeNote} onChange={(e) => update(["hero", "badgeNote"], e.target.value)} />
              </label>
            </div>
          </div>

          <div className="card reveal reveal-2">
            <div className="card-head">
              <div>
                <h2 className="card-title">Tentang laboratorium</h2>
                <p className="card-note">Teks dan poin keunggulan di bawah hero.</p>
              </div>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Eyebrow</span>
                <input className="input" value={content.about.eyebrow} onChange={(e) => update(["about", "eyebrow"], e.target.value)} />
              </label>
              <ImageField
                label="Gambar tentang"
                value={content.about.image}
                onChange={(value) => update(["about", "image"], value)}
              />
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="field-label">Judul</span>
                <input className="input" value={content.about.title} onChange={(e) => update(["about", "title"], e.target.value)} />
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="field-label">Paragraf</span>
                <textarea className="input" rows={3} value={content.about.note} onChange={(e) => update(["about", "note"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Alt gambar</span>
                <input className="input" value={content.about.imageAlt} onChange={(e) => update(["about", "imageAlt"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Caption gambar</span>
                <input className="input" value={content.about.caption} onChange={(e) => update(["about", "caption"], e.target.value)} />
              </label>
            </div>

            <div className="card-head" style={{ marginTop: 12 }}>
              <h3 className="card-title" style={{ fontSize: 15 }}>Poin keunggulan</h3>
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={() => update(["about", "points"], [...content.about.points, "Poin baru"])}
              >
                <Icon name="plus" size={13} /> Tambah poin
              </button>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {content.about.points.map((point: string, index: number) => (
                <div key={index} style={{ display: "flex", gap: 6 }}>
                  <input
                    className="input"
                    value={point}
                    onChange={(e) => update(["about", "points", index], e.target.value)}
                  />
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    aria-label={`Hapus poin ${index + 1}`}
                    onClick={() => removeItem(["about", "points"], index)}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="card-head" style={{ marginTop: 16 }}>
              <h2 className="card-title">Judul bagian fasilitas</h2>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Judul</span>
                <input className="input" value={content.facilities.title} onChange={(e) => update(["facilities", "title"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Catatan</span>
                <input className="input" value={content.facilities.note} onChange={(e) => update(["facilities", "note"], e.target.value)} />
              </label>
            </div>
          </div>
        </div>
      )}

      {tab === "menu" && (
        <div className="split-narrow">
          <div className="card reveal">
            <div className="card-head">
              <div>
                <h2 className="card-title">Menu informasi</h2>
                <p className="card-note">Urutan array menentukan urutan menu di beranda dan navigasi publik.</p>
              </div>
              <button className="btn btn-secondary btn-sm" type="button" onClick={addMenuItem}>
                <Icon name="plus" size={13} /> Tambah menu
              </button>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Judul bagian</span>
                <input className="input" value={content.menu.title} onChange={(e) => update(["menu", "title"], e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Catatan bagian</span>
                <input className="input" value={content.menu.note} onChange={(e) => update(["menu", "note"], e.target.value)} />
              </label>
            </div>

            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              {content.menu.items.map((item: any, index: number) => {
                const iconName = MENU_ICONS.includes(item.icon) ? item.icon : "info";
                return (
                  <div className="card adm-menu-card" key={index}>
                    <div className="adm-menu-head">
                      <div className="adm-menu-title">
                        <span className="adm-menu-index">{index + 1}</span>
                        <span className="adm-menu-name">{item.label || "Menu tanpa label"}</span>
                      </div>
                      <div className="adm-menu-tools">
                        <button
                          type="button"
                          className={`chip ${item.enabled ? "is-active" : ""}`}
                          aria-pressed={!!item.enabled}
                          onClick={() => update(["menu", "items", index, "enabled"], !item.enabled)}
                        >
                          <Icon name={item.enabled ? "check" : "close"} size={12} /> {item.enabled ? "Tampil" : "Disembunyikan"}
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          aria-label="Naikkan"
                          onClick={() => move(["menu", "items"], index, -1)}
                          disabled={index === 0}
                        >
                          <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}><Icon name="chevron" size={13} /></span>
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          aria-label="Turunkan"
                          onClick={() => move(["menu", "items"], index, 1)}
                          disabled={index === content.menu.items.length - 1}
                        >
                          <span style={{ display: "inline-flex", transform: "rotate(90deg)" }}><Icon name="chevron" size={13} /></span>
                        </button>
                        <button className="btn btn-ghost btn-sm" type="button" aria-label="Hapus menu" onClick={() => removeItem(["menu", "items"], index)}>
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="form-grid">
                      <div className="form-row">
                        <label className="field">
                          <span className="field-label">Label</span>
                          <input className="input" value={item.label} onChange={(e) => update(["menu", "items", index, "label"], e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">Tautan</span>
                          <input className="input mono" value={item.href} onChange={(e) => update(["menu", "items", index, "href"], e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">Keterangan</span>
                          <input className="input" value={item.detail} onChange={(e) => update(["menu", "items", index, "detail"], e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">Ikon</span>
                          <span className="adm-icon-select">
                            <span className="adm-icon-preview" aria-hidden="true">
                              <Icon name={iconName as any} size={16} />
                            </span>
                            <select className="input" value={item.icon} onChange={(e) => update(["menu", "items", index, "icon"], e.target.value)}>
                              {MENU_ICONS.map((icon) => (
                                <option key={icon} value={icon}>
                                  {icon}
                                </option>
                              ))}
                            </select>
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card reveal reveal-2">
            <div className="card-head">
              <div>
                <h2 className="card-title">Judul halaman informasi</h2>
                <p className="card-note">Eyebrow, judul, dan pengantar tiap halaman publik.</p>
              </div>
            </div>
            <div style={{ display: "grid", gap: 14 }}>
              {Object.entries(content.pages).map(([key, page]: [string, any]) => (
                <div key={key} className="card" style={{ padding: 12, margin: 0 }}>
                  <h3 className="card-title" style={{ fontSize: 14, marginBottom: 8 }}>
                    {PAGE_LABEL[key] || key}
                  </h3>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Eyebrow</span>
                      <input className="input" value={page.eyebrow} onChange={(e) => update(["pages", key, "eyebrow"], e.target.value)} />
                    </label>
                    <label className="field">
                      <span className="field-label">Judul</span>
                      <input className="input" value={page.title} onChange={(e) => update(["pages", key, "title"], e.target.value)} />
                    </label>
                    <label className="field" style={{ gridColumn: "1 / -1" }}>
                      <span className="field-label">Pengantar</span>
                      <textarea className="input" rows={2} value={page.note} onChange={(e) => update(["pages", key, "note"], e.target.value)} />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "galeri" && (
        <div className="card reveal">
          <div className="card-head">
            <div>
              <h2 className="card-title">Galeri suasana laboratorium</h2>
              <p className="card-note">Foto, alt text, dan keterangan pada bagian suasana.</p>
            </div>
            <button className="btn btn-secondary btn-sm" type="button" onClick={addGalleryItem}>
              <Icon name="plus" size={13} /> Tambah foto
            </button>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Judul bagian</span>
              <input className="input" value={content.gallery.title} onChange={(e) => update(["gallery", "title"], e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Catatan bagian</span>
              <input className="input" value={content.gallery.note} onChange={(e) => update(["gallery", "note"], e.target.value)} />
            </label>
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              <span className="field-label">Kredit foto</span>
              <input className="input" value={content.gallery.credit} onChange={(e) => update(["gallery", "credit"], e.target.value)} />
            </label>
          </div>

          {content.gallery.items.length === 0 ? (
            <div className="empty" style={{ padding: 28 }}>
              <Icon name="lab" size={24} />
              <p className="empty-title">Belum ada foto galeri</p>
              <p className="empty-text">Tambahkan foto suasana laboratorium untuk ditampilkan di beranda.</p>
            </div>
          ) : (
            <div className="adm-media-grid">
              {content.gallery.items.map((item: any, index: number) => (
                <div className="card adm-media-card" key={index}>
                  {item.src && (
                    <img className="adm-media-preview" src={mediaUrl(item.src)} alt={item.alt} />
                  )}
                  <div style={{ display: "grid", gap: 8 }}>
                    <ImageField
                      label="Sumber gambar"
                      value={item.src}
                      onChange={(value) => update(["gallery", "items", index, "src"], value)}
                    />
                    <label className="field">
                      <span className="field-label">Alt</span>
                      <input className="input" value={item.alt} onChange={(e) => update(["gallery", "items", index, "alt"], e.target.value)} />
                    </label>
                    <label className="field">
                      <span className="field-label">Label</span>
                      <input className="input" value={item.label} onChange={(e) => update(["gallery", "items", index, "label"], e.target.value)} />
                    </label>
                    <label className="field">
                      <span className="field-label">Keterangan</span>
                      <input className="input" value={item.caption} onChange={(e) => update(["gallery", "items", index, "caption"], e.target.value)} />
                    </label>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => move(["gallery", "items"], index, -1)} disabled={index === 0}>
                        <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}><Icon name="chevron" size={13} /></span> Naik
                      </button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => move(["gallery", "items"], index, 1)} disabled={index === content.gallery.items.length - 1}>
                        <span style={{ display: "inline-flex", transform: "rotate(90deg)" }}><Icon name="chevron" size={13} /></span> Turun
                      </button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => removeItem(["gallery", "items"], index)}>
                        <Icon name="trash" size={13} /> Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {dirty && (
        <div className="adm-savebar" role="status">
          <span className="adm-savebar-text">
            <Icon name="alert" size={14} /> Perubahan belum disimpan.
          </span>
          <div className="adm-savebar-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setContent(JSON.parse(savedSnapshot))}
              disabled={saving}
            >
              Batalkan perubahan
            </button>
            <button className="btn btn-sm" type="button" onClick={save} disabled={saving}>
              <Icon name="check" size={14} /> {saving ? "Menyimpanâ€¦" : "Simpan konten"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
