"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { Modal, useConfirm } from "@/components/Modal";
import { downloadCsv } from "@/lib/export";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { assetConditionSegments } from "@/lib/dashboard-charts";

const KONDISI = ["BAIK", "PERLU_PERAWATAN", "RUSAK", "DIHAPUSKAN"];

const KONDISI_LABEL: Record<string, string> = {
  BAIK: "Baik",
  PERLU_PERAWATAN: "Perlu perawatan",
  RUSAK: "Rusak",
  DIHAPUSKAN: "Dihapuskan",
};

const KATEGORI = ["PC", "JARINGAN", "PERIFERAL", "PERANGKAT_PENDUKUNG"];

const KATEGORI_LABEL: Record<string, string> = {
  PC: "PC",
  JARINGAN: "Jaringan",
  PERIFERAL: "Periferal",
  PERANGKAT_PENDUKUNG: "Perangkat Pendukung",
};

function parseCatatanAset(item: any) {
  const catatan = item?.catatan || "";
  const jumlahBaikMatch = catatan.match(/Jumlah Baik:\s*([^,\n|]+)/);
  const jumlahRusakMatch = catatan.match(/Jumlah Rusak:\s*([^,\n|]+)/);
  const jumlahMatch = catatan.match(/Jumlah:\s*([^,\n|]+)/);
  const lemariMatch = catatan.match(/Lemari\s*(\d+)/i);
  let jumlahBaik: string;
  let jumlahRusak: string;

  if (jumlahBaikMatch && jumlahRusakMatch) {
    jumlahBaik = jumlahBaikMatch[1]?.trim() || "0";
    jumlahRusak = jumlahRusakMatch[1]?.trim() || "0";
  } else if (jumlahMatch) {
    const rusakFromOld = catatan.match(/Rusak:\s*([^,\n|]+)/);
    if (rusakFromOld) {
      jumlahRusak = rusakFromOld[1]?.trim() || "0";
      jumlahBaik = jumlahMatch[1]?.trim() || "0";
    } else {
      const jumlah = jumlahMatch[1]?.trim() || "0";
      if (item?.kondisi === "RUSAK" || item?.kondisi === "DIHAPUSKAN") {
        jumlahBaik = "0";
        jumlahRusak = jumlah;
      } else {
        jumlahBaik = jumlah;
        jumlahRusak = "0";
      }
    }
  } else if (item?.kondisi === "RUSAK" || item?.kondisi === "DIHAPUSKAN") {
    jumlahBaik = "0";
    jumlahRusak = "1";
  } else {
    jumlahBaik = "1";
    jumlahRusak = "0";
  }

  return {
    jumlahBaik,
    jumlahRusak,
    lemari: lemariMatch ? lemariMatch[1]?.trim() || "-" : "-",
  };
}

function kondisiClass(kondisi: string) {
  return `inv-status-${String(kondisi || "").toLowerCase().replace(/_/g, "-")}`;
}

function labDisplayName(nama: string) {
  return String(nama || "").replace(/^DAFTAR INVENTARIS RUANG\s*\/?\s*/, "").trim() || "Lab tidak diketahui";
}

type LocationGroup = {
  id: string;
  kode: string;
  nama: string;
  kapasitas: number | null;
  total: number;
  baik: number;
  perawatan: number;
  rusak: number;
};

export default function InventoryPage() {
  const [items, setItems] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [selectedLabId, setSelectedLabId] = useState("");
  const [filterKondisi, setFilterKondisi] = useState("");
  const [filterKategori, setFilterKategori] = useState("");
  const [search, setSearch] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailItem, setDetailItem] = useState<any>(null);
  const [editItem, setEditItem] = useState<any>(null);
  const [editJumlahBaik, setEditJumlahBaik] = useState(0);
  const [editJumlahRusak, setEditJumlahRusak] = useState(0);
  const [editLemari, setEditLemari] = useState("");
  const [saving, setSaving] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const canManageInventory = ["ADMIN_SYSTEM", "COORDINATOR"].includes(me?.role || "");
  const isDekan = me?.role === "DEKAN";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({});
      const params = new URLSearchParams(per as Record<string, string>);
      const [list, labList, meRes] = await Promise.all([
        api<any[]>(`/inventory?${params.toString()}`),
        api<any[]>("/labs"),
        api<{ user: any }>("/auth/me"),
      ]);
      setItems(list);
      setLabs(labList);
      setMe(meRes.user);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const labId = new URLSearchParams(window.location.search).get("labId");
    if (labId) setSelectedLabId(labId);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<string, number> = { BAIK: 0, PERLU_PERAWATAN: 0, RUSAK: 0, DIHAPUSKAN: 0 };
    for (const it of items) base[it.kondisi] = (base[it.kondisi] || 0) + 1;
    return base;
  }, [items]);

  const locationGroups = useMemo<LocationGroup[]>(() => {
    const stats = new Map<string, { total: number; baik: number; perawatan: number; rusak: number }>();
    for (const it of items) {
      const key = it.labId || "no-lab";
      const next = stats.get(key) || { total: 0, baik: 0, perawatan: 0, rusak: 0 };
      next.total += 1;
      if (it.kondisi === "BAIK") next.baik += 1;
      else if (it.kondisi === "PERLU_PERAWATAN") next.perawatan += 1;
      else next.rusak += 1;
      stats.set(key, next);
    }
    const empty = { total: 0, baik: 0, perawatan: 0, rusak: 0 };
    const list: LocationGroup[] = labs.map((lab) => ({
      id: lab.id,
      kode: lab.kode || "-",
      nama: labDisplayName(lab.nama),
      kapasitas: lab.kapasitas ?? null,
      ...(stats.get(lab.id) || empty),
    }));
    for (const [id, stat] of stats) {
      if (!labs.some((lab) => lab.id === id)) {
        list.push({ id, kode: id, nama: "Lab tidak diketahui", kapasitas: null, ...stat });
      }
    }
    return list.sort((a, b) => a.kode.localeCompare(b.kode, "id-ID", { numeric: true }));
  }, [labs, items]);

  const selectedLocation = useMemo(
    () => locationGroups.find((g) => g.id === selectedLabId) || null,
    [locationGroups, selectedLabId]
  );

  const locationItems = useMemo(() => {
    if (!selectedLabId) return [];
    return items.filter((it) => (it.labId || "no-lab") === selectedLabId);
  }, [items, selectedLabId]);

  const filteredVisible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locationItems.filter((it) => {
      if (filterKondisi && it.kondisi !== filterKondisi) return false;
      if (filterKategori && it.kategori !== filterKategori) return false;
      if (!q) return true;
      return (
        it.kodeAset?.toLowerCase().includes(q) ||
        it.nama?.toLowerCase().includes(q) ||
        it.lab?.kode?.toLowerCase().includes(q) ||
        (it.catatan || "").toLowerCase().includes(q)
      );
    });
  }, [locationItems, search, filterKondisi, filterKategori]);

  const visible = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVisible.slice(start, start + pageSize);
  }, [filteredVisible, page, pageSize]);

  // Reset page when filters atau lokasi berubah.
  useEffect(() => {
    setPage(1);
  }, [search, selectedLabId, filterKondisi, filterKategori]);

  function openLocation(labId: string) {
    setSelectedLabId(labId);
    setSearch("");
    setFilterKondisi("");
    setFilterKategori("");
    setPage(1);
  }

  function closeLocation() {
    setSelectedLabId("");
    setSearch("");
    setFilterKondisi("");
    setFilterKategori("");
    setPage(1);
  }

  async function remove(item: any) {
    const ok = await confirm({
      title: "Hapus aset",
      message: `Hapus ${item.kodeAset} - ${item.nama} dari inventaris?`,
      confirmLabel: "Hapus aset",
    });
    if (!ok) return;
    try {
      await api(`/inventory/${item.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: "Item dihapus dari daftar aktif." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function saveItem() {
    if (!editItem) return;
    try {
      const catatan = `Jumlah Baik: ${editJumlahBaik}, Jumlah Rusak: ${editJumlahRusak}${editLemari ? ', Lemari ' + editLemari : ''}`;
      await api(`/inventory/${editItem.id}`, {
        method: "PUT",
        body: { kondisi: editItem.kondisi, catatan },
      });
      setMsg({ type: "success", text: "Data aset diperbarui." });
      setEditItem(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  const hasFilters = Boolean(filterKondisi || filterKategori || search.trim());

  function clearFilters() {
    setFilterKondisi("");
    setFilterKategori("");
    setSearch("");
  }

  const exportVisible = () => {
    const rows = selectedLocation ? filteredVisible : items;
    const suffix = selectedLocation ? `-${selectedLocation.kode}` : "-lab";
    downloadCsv(
      `inventaris${suffix}.csv`,
      rows.map((it) => {
        const { jumlahBaik, jumlahRusak, lemari } = parseCatatanAset(it);
        return {
          kodeAset: it.kodeAset,
          nama: it.nama,
          kategori: KATEGORI_LABEL[it.kategori] || it.kategori,
          lab: it.lab?.kode,
          kondisi: KONDISI_LABEL[it.kondisi] || it.kondisi,
          jumlahBaik,
          jumlahRusak,
          lemari,
          catatan: it.catatan || "",
        };
      })
    );
  };

  const visibleLocations = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return locationGroups;
    return locationGroups.filter(
      (g) => g.nama.toLowerCase().includes(q) || g.kode.toLowerCase().includes(q)
    );
  }, [locationGroups, locationSearch]);

  return (
    <div>
      {/* Header - konsisten dengan halaman lain */}
      <div className="page-header reveal">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>Aset dan ruang laboratorium</p>
          <h1 className="page-title">Inventaris Lab</h1>
          <p className="page-subtitle">
            {isDekan
              ? "Pantau aset dan kondisi perangkat di seluruh laboratorium (baca-saja)."
              : "Kelola aset per laboratorium, pantau kondisi perangkat, dan catat mutasi antar-ruang."}
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-secondary btn-sm" onClick={exportVisible} title="Ekspor data yang sedang ditampilkan">
            <Icon name="report" size={14} /> Ekspor CSV
          </button>
          {!isDekan && canManageInventory && (
            <button className="btn btn-sm" onClick={() => setDetailItem("NEW")}>
              <Icon name="plus" size={14} /> Tambah aset
            </button>
          )}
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
            <Icon name="inventory" size={14} /> Total aset
          </span>
          <span className="ops-stat-value">{items.length}</span>
          <span className="ops-stat-note">seluruh lab</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="check" size={14} /> Kondisi baik
          </span>
          <span className="ops-stat-value">{counts.BAIK}</span>
          <span className="ops-stat-note">siap digunakan</span>
        </div>
        <div className={`ops-stat ${counts.PERLU_PERAWATAN > 0 ? "is-alert" : ""}`}>
          <span className="ops-stat-label">
            <Icon name="refresh" size={14} /> Perlu perawatan
          </span>
          <span className="ops-stat-value">{counts.PERLU_PERAWATAN}</span>
          <span className="ops-stat-note">jadwalkan pemeriksaan</span>
        </div>
        <div className={`ops-stat ${counts.RUSAK > 0 ? "is-danger" : ""}`}>
          <span className="ops-stat-label">
            <Icon name="alert" size={14} /> Rusak
          </span>
          <span className="ops-stat-value">{counts.RUSAK}</span>
          <span className="ops-stat-note">perlu perbaikan</span>
        </div>
      </div>

      {isDekan && (
        <div className="chart-grid" style={{ marginBottom: 20 }}>
          <ChartCard title="Kondisi aset lintas lab" note="Distribusi kondisi aset di seluruh laboratorium.">
            <DonutGauge
              segments={assetConditionSegments(counts as { BAIK: number; PERLU_PERAWATAN: number; RUSAK: number; DIHAPUSKAN: number })}
              label="Kondisi aset"
              centerValue={String(items.length)}
              centerLabel="aset"
            />
          </ChartCard>
        </div>
      )}

      {!selectedLocation ? (
        <section className="inv-locations">
          <div className="card-head inv-loc-head">
            <div>
              <h2 className="card-title">Data lokasi ({visibleLocations.length})</h2>
              <p className="card-note">Pilih lokasi untuk melihat daftar aset di dalamnya.</p>
            </div>
            <div className="inv-loc-search">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={locationSearch}
                onChange={(e) => setLocationSearch(e.target.value)}
                placeholder="Cari kode atau nama lokasi"
                aria-label="Cari lokasi"
              />
            </div>
          </div>

          {loading ? (
            <div className="inv-loc-grid">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="inv-loc-card inv-loc-skeleton">
                  <div className="skeleton" style={{ width: "35%", height: 14 }} />
                  <div className="skeleton" style={{ width: "75%", height: 18, marginTop: 14 }} />
                  <div className="skeleton" style={{ width: "55%", height: 12, marginTop: 12 }} />
                  <div className="skeleton" style={{ width: "100%", height: 26, marginTop: 18 }} />
                </div>
              ))}
            </div>
          ) : visibleLocations.length === 0 ? (
            <div className="card">
              <div className="empty">
                <Icon name="inventory" size={24} />
                <p className="empty-title">Lokasi tidak ditemukan</p>
                <p className="empty-text">Coba kata kunci lain atau kosongkan pencarian lokasi.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 12 }}
                  onClick={() => setLocationSearch("")}
                >
                  Reset pencarian
                </button>
              </div>
            </div>
          ) : (
            <div className="inv-loc-grid">
              {visibleLocations.map((g) => (
                <article
                  key={g.id}
                  className="inv-loc-card"
                  role="button"
                  tabIndex={0}
                  aria-label={`Lihat aset ${g.nama}`}
                  onClick={() => openLocation(g.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openLocation(g.id);
                    }
                  }}
                >
                  <div className="inv-loc-card-head">
                    <span className="inv-loc-code">{g.kode}</span>
                    <span className="badge badge-plain">{g.total} aset</span>
                  </div>
                  <h3 className="inv-loc-card-title">{g.nama}</h3>
                  <p className="inv-loc-card-meta">
                    {g.kapasitas ? `Kapasitas ${g.kapasitas} orang` : "Kapasitas belum diisi"}
                  </p>
                  <div className="inv-loc-counts">
                    <span className="inv-loc-count inv-status-baik">{g.baik} baik</span>
                    <span className="inv-loc-count inv-status-perlu-perawatan">{g.perawatan} perawatan</span>
                    <span className="inv-loc-count inv-status-rusak">{g.rusak} rusak</span>
                  </div>
                  <span className="inv-loc-link">
                    Lihat aset <Icon name="chevron" size={14} />
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="rec-detail-bar">
            <button type="button" className="btn btn-secondary btn-sm" onClick={closeLocation}>
              <Icon name="chevron" size={14} className="rec-back-icon" /> Kembali ke daftar lokasi
            </button>
            <span className="rec-detail-crumb">Inventaris / {selectedLocation.kode}</span>
          </div>

          <section className="card card-flush">
            <div className="rec-detail-head">
              <div className="rec-detail-identity">
                <span className="inv-loc-code">{selectedLocation.kode}</span>
                <h2 className="rec-detail-title">{selectedLocation.nama}</h2>
                <div className="rec-detail-meta">
                  <span className="badge badge-plain">{selectedLocation.total} aset</span>
                  <span>
                    {selectedLocation.kapasitas
                      ? `kapasitas ${selectedLocation.kapasitas} orang`
                      : "kapasitas belum diisi"}
                  </span>
                  <span className="app-group-counts" aria-label="Distribusi kondisi aset">
                    <span className="inv-loc-count inv-status-baik">Baik {selectedLocation.baik}</span>
                    <span className="inv-loc-count inv-status-perlu-perawatan">
                      Perawatan {selectedLocation.perawatan}
                    </span>
                    <span className="inv-loc-count inv-status-rusak">Rusak {selectedLocation.rusak}</span>
                  </span>
                </div>
              </div>
              <div className="page-actions">
                {!isDekan && canManageInventory && (
                  <button className="btn btn-secondary btn-sm" onClick={() => setDetailItem("NEW")}>
                    <Icon name="plus" size={14} /> Tambah aset
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={exportVisible}>
                  <Icon name="report" size={14} /> Export CSV
                </button>
              </div>
            </div>

            <div className="card-head rec-manage-head rec-app-toolbar-head">
              <div>
                <h3 className="card-title">Data aset</h3>
                <p className="card-note">
                  {hasFilters
                    ? `Menampilkan ${filteredVisible.length} dari ${locationItems.length} aset`
                    : `${locationItems.length} aset terdaftar di lokasi ini`}
                </p>
              </div>
              <div className="rec-toolbar">
                <div className="rec-search">
                  <Icon name="search" size={14} />
                  <input
                    id="inv-asset-search"
                    type="search"
                    placeholder="Cari kode, nama, atau keterangan"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Cari aset"
                  />
                </div>
                <select
                  id="inv-filter-kategori"
                  value={filterKategori}
                  onChange={(e) => setFilterKategori(e.target.value)}
                  aria-label="Filter kategori"
                >
                  <option value="">Semua kategori</option>
                  {KATEGORI.map((k) => (
                    <option key={k} value={k}>{KATEGORI_LABEL[k]}</option>
                  ))}
                </select>
                <select
                  id="inv-filter-kondisi"
                  value={filterKondisi}
                  onChange={(e) => setFilterKondisi(e.target.value)}
                  aria-label="Filter kondisi"
                >
                  <option value="">Semua kondisi</option>
                  {KONDISI.map((k) => (
                    <option key={k} value={k}>{KONDISI_LABEL[k]}</option>
                  ))}
                </select>
                <span className="rec-toolbar-count">
                  {hasFilters ? `${filteredVisible.length} dari ${locationItems.length}` : `${locationItems.length} aset`}
                </span>
                {hasFilters && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                    Reset
                  </button>
                )}
              </div>
            </div>

            {filteredVisible.length === 0 ? (
              <div className="empty inv-detail-empty">
                <Icon name="inventory" size={24} />
                <p className="empty-title">
                  {hasFilters ? "Tidak ada aset yang cocok" : "Belum ada aset di lokasi ini"}
                </p>
                <p className="empty-text">
                  {hasFilters
                    ? "Longgarkan filter atau kata kunci pencarian."
                    : "Tambahkan aset baru untuk lokasi ini."}
                </p>
                {hasFilters ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 12 }}
                    onClick={clearFilters}
                  >
                    Reset filter
                  </button>
                ) : !isDekan && canManageInventory ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 12 }}
                    onClick={() => setDetailItem("NEW")}
                  >
                    <Icon name="plus" size={14} /> Tambah aset
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="table-wrap" style={{ border: "none", borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Kode aset</th>
                      <th>Nama barang</th>
                      <th>Kategori</th>
                      <th>Kondisi</th>
                      <th className="num">Jumlah Baik</th>
                      <th className="num">Jumlah Rusak</th>
                      <th className="num">Lemari</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((it) => {
                      const { jumlahBaik, jumlahRusak, lemari } = parseCatatanAset(it);
                      return (
                        <tr key={it.id}>
                          <td className="inventory-code">{it.kodeAset}</td>
                          <td>
                            <div className="inventory-item-name">{it.nama}</div>
                            {it.catatan && (
                              <div className="inventory-item-note">
                                {it.catatan.length > 80 ? `${it.catatan.slice(0, 80)}…` : it.catatan}
                              </div>
                            )}
                          </td>
                          <td className="inventory-category">{KATEGORI_LABEL[it.kategori] || it.kategori}</td>
                          <td>
                            <span className={`badge ${kondisiClass(it.kondisi)}`}>
                              {KONDISI_LABEL[it.kondisi] || it.kondisi}
                            </span>
                          </td>
                          <td className="num inv-count-baik">{jumlahBaik}</td>
                          <td className="num inv-count-rusak">{jumlahRusak}</td>
                          <td className="num">
                            <span className="inventory-lemari">Lemari {lemari}</span>
                          </td>
                          <td>
                            {!isDekan && canManageInventory && (
                              <div className="table-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  aria-label={`Edit ${it.kodeAset}`}
                                  onClick={() => {
                                    setEditItem(it);
                                    setEditJumlahBaik(Number(jumlahBaik) || 0);
                                    setEditJumlahRusak(Number(jumlahRusak) || 0);
                                    setEditLemari(lemari === "-" ? "" : lemari);
                                  }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  aria-label={`Hapus ${it.kodeAset}`}
                                  onClick={() => remove(it)}
                                >
                                  Hapus
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredVisible.length > pageSize && (
              <div className="inv-detail-foot">
                <Pagination
                  total={filteredVisible.length}
                  page={page}
                  pageSize={pageSize}
                  onChange={(nextPage, nextSize) => {
                    setPage(nextPage);
                    setPageSize(nextSize);
                  }}
                />
              </div>
            )}
          </section>
        </>
      )}

      {/* Modal tambah/ubah */}
      {detailItem && (
        <Modal
          open
          onClose={() => setDetailItem(null)}
          title={detailItem === "NEW" ? "Tambah Aset Baru" : "Edit Aset"}
          eyebrow="Inventaris"
          subtitle={detailItem === "NEW" ? "Masukkan data aset baru ke inventaris." : `Ubah data untuk ${detailItem.kodeAset}.`}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDetailItem(null)}>
                Batal
              </button>
              <button type="submit" form="asset-form" className="btn" disabled={saving}>
                {saving ? "Menyimpan…" : detailItem === "NEW" ? "Simpan aset" : "Perbarui aset"}
              </button>
            </>
          }
        >
          <form
            id="asset-form"
            onSubmit={(e) => {
              e.preventDefault();
              setSaving(true);
              const formData = new FormData(e.target as HTMLFormElement);
              const body: any = {
                kodeAset: formData.get("kodeAset"),
                nama: formData.get("nama"),
                kategori: formData.get("kategori"),
                labId: formData.get("labId"),
                kondisi: formData.get("kondisi"),
                catatan: formData.get("catatan") || undefined,
                tanggalPerolehan: formData.get("tanggalPerolehan") || undefined,
              };
              const url = detailItem === "NEW" ? "/inventory" : `/inventory/${detailItem.id}`;
              const method = detailItem === "NEW" ? "POST" : "PUT";
              api(url, { method, body })
                .then(() => {
                  setMsg({ type: "success", text: `Aset ${detailItem === "NEW" ? "ditambahkan" : "diperbarui"}.` });
                  setDetailItem(null);
                  load();
                })
                .catch((err: any) => setMsg({ type: "danger", text: err.message }))
                .finally(() => setSaving(false));
            }}
          >
            <div className="mk-form-grid" style={{ gap: 16 }}>
              <div className="mk-field">
                <label className="mk-field-label">Kode aset</label>
                <input data-autofocus className="mk-input" name="kodeAset" required defaultValue={detailItem === "NEW" ? "" : detailItem.kodeAset} />
              </div>
              <div className="mk-field">
                <label className="mk-field-label">Nama aset</label>
                <input className="mk-input" name="nama" required defaultValue={detailItem === "NEW" ? "" : detailItem.nama} />
              </div>
              <div className="mk-field">
                <label className="mk-field-label">Kategori</label>
                <select className="mk-input" name="kategori" required defaultValue={detailItem === "NEW" ? "" : detailItem.kategori}>
                  <option value="" disabled>Pilih kategori</option>
                  {KATEGORI.map((k) => (
                    <option key={k} value={k}>{KATEGORI_LABEL[k]}</option>
                  ))}
                </select>
              </div>
              <div className="mk-field">
                <label className="mk-field-label">Lab</label>
                <select className="mk-input" name="labId" required defaultValue={detailItem === "NEW" ? selectedLabId : detailItem.labId}>
                  <option value="" disabled>Pilih lab</option>
                  {labs.map((l) => (
                    <option key={l.id} value={l.id}>{l.kode}</option>
                  ))}
                </select>
              </div>
              <div className="mk-field">
                <label className="mk-field-label">Kondisi</label>
                <select className="mk-input" name="kondisi" required defaultValue={detailItem === "NEW" ? "" : detailItem.kondisi}>
                  <option value="" disabled>Pilih kondisi</option>
                  {KONDISI.map((k) => (
                    <option key={k} value={k}>{KONDISI_LABEL[k]}</option>
                  ))}
                </select>
              </div>
              <div className="mk-field">
                <label className="mk-field-label">Tanggal perolehan</label>
                <input className="mk-input" type="date" name="tanggalPerolehan" defaultValue={detailItem === "NEW" ? "" : (detailItem.tanggalPerolehan || "").slice(0, 10)} />
              </div>
              <div className="mk-field" style={{ gridColumn: "1 / -1" }}>
                <label className="mk-field-label">Catatan</label>
                <input
                  className="mk-input"
                  name="catatan"
                  placeholder="Jumlah, satuan, keterangan… (mis. Jumlah: 5 Unit)"
                  defaultValue={detailItem === "NEW" ? "" : detailItem.catatan || ""}
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal edit jumlah baik & rusak per item */}
      {editItem && (
        <Modal
          open
          onClose={() => setEditItem(null)}
          title="Edit Aset"
          eyebrow="Jumlah & penyimpanan"
          subtitle={`${editItem.kodeAset} - ${editItem.nama}`}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditItem(null)}>
                Batal
              </button>
              <button type="button" className="btn" onClick={saveItem} disabled={saving}>
                {saving ? "Menyimpan…" : "Simpan perubahan"}
              </button>
            </>
          }
        >
          <div className="ui-modal-section">
            <span className="ui-modal-section-title">Data aset</span>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-kode">Kode aset</label>
              <input id="inv-edit-kode" className="ui-modal-input" value={editItem.kodeAset} readOnly />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-nama">Nama barang</label>
              <input id="inv-edit-nama" className="ui-modal-input" value={editItem.nama} readOnly />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-kategori">Kategori</label>
              <input id="inv-edit-kategori" className="ui-modal-input" value={KATEGORI_LABEL[editItem.kategori] || editItem.kategori} readOnly />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-baik">Jumlah Baik</label>
              <input
                id="inv-edit-baik"
                data-autofocus
                className="ui-modal-input"
                type="number"
                min={0}
                value={editJumlahBaik}
                onChange={(e) => setEditJumlahBaik(Number(e.target.value) || 0)}
                placeholder="Contoh: 5"
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-rusak">Jumlah Rusak</label>
              <input
                id="inv-edit-rusak"
                className="ui-modal-input"
                type="number"
                min={0}
                value={editJumlahRusak}
                onChange={(e) => setEditJumlahRusak(Number(e.target.value) || 0)}
                placeholder="Contoh: 1"
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="inv-edit-lemari">Lemari</label>
              <input
                id="inv-edit-lemari"
                className="ui-modal-input"
                type="number"
                min={1}
                max={4}
                value={editLemari}
                onChange={(e) => setEditLemari(e.target.value)}
                placeholder="Contoh: 1"
              />
            </div>
          </div>
        </Modal>
      )}
      {confirmDialog}
    </div>
  );
}
