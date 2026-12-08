"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, fileUrl, uploadFile, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { downloadCsv } from "@/lib/export";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { StaffRoleTables, type CourseStaffItem } from "@/components/StaffRoleTables";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

type Asisten = { id: string; nama: string; email: string; nim?: string | null };

type SesiRow = {
  instrukturId: string;
  instrukturNama: string;
  instrukturEmail: string;
  instrukturNim: string | null;
  courseId: string | null;
  dosenNama: string;
  dosenEmail: string;
  id: string;
  kode: string;
  nama: string;
  kelas: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
  labKode: string;
  labNama: string;
  asisten: Asisten[];
  status: string;
};

const UNASSIGNED = "__belum_ditugaskan__";

export default function StaffPage() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filterStaff, setFilterStaff] = useState("");
  const [loading, setLoading] = useState(true);

  /* Edit user (instruktur / asisten) popup */
  const [editUserOpen, setEditUserOpen] = useState(false);
  const [editUser, setEditUser] = useState<any>(null);
  const [editUserForm, setEditUserForm] = useState<{ nama: string; email: string; nim: string }>({ nama: "", email: "", nim: "" });

  const isCoord = !!me && ["ADMIN_SYSTEM", "COORDINATOR"].includes(me.role);
  const isInstruktur = !!me && !isCoord && (me.role === "INSTRUKTUR" || me.subRoles?.includes("INSTRUKTUR"));
  const isKaprodi = !!me && me.role === "KAPRODI";
  const isDekan = !!me && me.role === "DEKAN";
  const canManage = isCoord || isKaprodi;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({});
      const qs = new URLSearchParams(per as Record<string, string>).toString();
      const schedulesUrl = "/schedules" + (qs ? "?" + qs : "");
      const meRes = await api<{ user: any }>("/auth/me");
      const meUser = meRes.user;
      let schedRes: any[] = [];

      if (meUser?.role === "KAPRODI" && meUser?.prodiId) {
        // Kaprodi hanya melihat instruktur & asisten dari mata kuliah prodi miliknya.
        const [courses, schedules] = await Promise.all([
          api<any[]>(`/courses?prodiId=${meUser.prodiId}` + (qs ? "&" + qs : "")).catch(() => []),
          api<any[]>(schedulesUrl).catch(() => []),
        ]);
        const courseIds = new Set(courses.map((c) => c.id));
        schedRes = schedules.filter((s: any) => courseIds.has(s.course?.id));
      } else {
        schedRes = await api<any[]>(schedulesUrl).catch(() => []);
      }

      setMe(meUser);
      setSchedules(schedRes);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [getSelectedPeriodeId()]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  /** Satu baris = satu sesi jadwal. Instruktur diambil dari mata kuliah
   * (kolom "Instruktur" pada data rekrutmen), dosen pengampu ditampilkan
   * sebagai informasi pendamping. */
  const flatRows = useMemo<SesiRow[]>(() => {
    const rows: SesiRow[] = [];
    for (const s of schedules) {
      const inst = s.course?.instruktur;
      const dosen = s.course?.dosen;
      rows.push({
        instrukturId: inst?.id ?? UNASSIGNED,
        instrukturNama: inst?.nama ?? "Belum ada instruktur",
        instrukturEmail: inst?.email ?? "",
        instrukturNim: inst?.nim ?? null,
        courseId: s.course?.id ?? s.mataKuliahId ?? null,
        dosenNama: dosen?.nama ?? (s.pengampu?.id !== inst?.id ? s.pengampu?.nama ?? "" : ""),
        dosenEmail: dosen?.email ?? "",
        id: s.id,
        kode: s.course?.kode || "-",
        nama: s.course?.nama || s.mataKuliah || "-",
        kelas: s.kelas || "-",
        hari: s.hari ?? 0,
        jamMulai: s.jamMulai || "--:--",
        jamSelesai: s.jamSelesai || "--:--",
        labKode: s.lab?.kode || "-",
        labNama: s.lab?.nama ? (s.lab.nama.includes(" - ") ? s.lab.nama.split(" - ").slice(1).join(" - ") : s.lab.nama) : "",
        asisten: (s.asisten || []).map((a: any) => ({
          id: a.id,
          nama: a.nama,
          email: a.email,
          nim: a.nim ?? null,
        })),
        status: s.status,
      });
    }
    return rows;
  }, [schedules]);

  /** Kelompokkan per mata kuliah, lalu filter sesuai akses. */
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { id: string; nama: string; kode: string; rows: SesiRow[] }>();

    for (const r of flatRows) {
      if (r.instrukturId === UNASSIGNED && !canManage) continue;
      // Instruktur hanya melihat sesi yang menjadi pengajarnya (lewat mata kuliah)
      if (isInstruktur && r.instrukturId !== me?.id) continue;
      if (filterStaff && r.instrukturId !== filterStaff) continue;
      if (q) {
        const hit =
          r.instrukturNama.toLowerCase().includes(q) ||
          r.instrukturEmail.toLowerCase().includes(q) ||
          (r.instrukturNim || "").toLowerCase().includes(q) ||
          r.nama.toLowerCase().includes(q) ||
          r.dosenNama.toLowerCase().includes(q) ||
          r.kode.toLowerCase().includes(q) ||
          r.kelas.toLowerCase().includes(q) ||
          r.labKode.toLowerCase().includes(q) ||
          r.asisten.some((a) => a.nama.toLowerCase().includes(q) || (a.nim || "").toLowerCase().includes(q));
        if (!hit) continue;
      }
      const key = r.kode;
      if (!map.has(key)) {
        map.set(key, { id: r.kode, nama: r.nama, kode: r.kode, rows: [] });
      }
      map.get(key)!.rows.push(r);
    }

    const list = [...map.values()];
    for (const g of list) {
      g.rows.sort((a, b) => a.hari - b.hari || a.jamMulai.localeCompare(b.jamMulai));
    }
    return list.sort((a, b) => a.nama.localeCompare(b.nama));
  }, [flatRows, search, filterStaff, canManage, isInstruktur, me?.id]);

  const instrukturOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of flatRows) {
      if (r.instrukturId !== UNASSIGNED) map.set(r.instrukturId, r.instrukturNama);
    }
    return [...map.entries()]
      .map(([id, nama]) => ({ id, nama }))
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }, [flatRows]);

  const uniqueInstruktur = new Set(flatRows.filter((r) => r.instrukturId !== UNASSIGNED).map((r) => r.instrukturId)).size;
  const totalSesi = flatRows.length;
  const totalAsisten = new Set(flatRows.flatMap((r) => r.asisten.map((a) => a.id))).size;
  const unassigned = flatRows.filter((r) => r.instrukturId === UNASSIGNED).length;
  const staffItems = useMemo<CourseStaffItem[]>(
    () =>
      groups.map((course) => {
        const first = course.rows[0];
        const asistenMap = new Map<string, Asisten>();
        for (const row of course.rows) {
          for (const asisten of row.asisten) asistenMap.set(asisten.id, asisten);
        }
        return {
          id: course.id,
          kode: course.kode,
          nama: course.nama,
          status: first?.status || null,
          instruktur:
            first && first.instrukturId !== UNASSIGNED
              ? { id: first.instrukturId, nama: first.instrukturNama, nim: first.instrukturNim }
              : null,
          dosen: first?.dosenNama ? { nama: first.dosenNama } : null,
          kelas: course.rows.map((row) => ({
            id: row.id,
            nama: row.kelas,
            hari: row.hari,
            jamMulai: row.jamMulai,
            jamSelesai: row.jamSelesai,
            lab: row.labKode,
          })),
          asisten: [...asistenMap.values()].map((asisten) => ({
            id: asisten.id,
            nama: asisten.nama,
            nim: asisten.nim,
          })),
        };
      }),
    [groups],
  );

  /* ---------- Export data ke Excel/CSV ---------- */

  function exportStaffData() {
    if (groups.length === 0) return;
    const rows = groups.flatMap((inst) =>
      inst.rows.map((r) => ({
        "Instruktur": r.instrukturId === UNASSIGNED ? "" : r.instrukturNama,
        "Mata Kuliah": r.nama,
        "Kode MK": r.kode,
        "Kelas": r.kelas,
        "Hari": HARI[r.hari] || "-",
        "Jam": `${r.jamMulai}-${r.jamSelesai}`,
        "Lab Kode": r.labKode,
        "Lab Nama": r.labNama || "",
        "Asisten": r.asisten.map((a) => a.nama).join(", ") || "-",
        "NIM Asisten": r.asisten.map((a) => a.nim).filter(Boolean).join(", ") || "-",
        "Dosen Pengampu": r.dosenNama || "",
        "Status": r.status || "",
      }))
    );
    downloadCsv("instruktur-dan-asisten.csv", rows);
    setMsg({ type: "success", text: "Data diekspor ke file CSV." });
  }

  /* ---------- Edit user (instruktur / asisten) via popup ---------- */

  function openEditUser(u: any) {
    setEditUser(u);
    setEditUserForm({ nama: u.nama || "", email: u.email || "", nim: u.nim || "" });
    setEditUserOpen(true);
  }

  async function saveEditUser() {
    if (!editUser) return;
    try {
      await api(`/users/${editUser.id}`, {
        method: "PUT",
        body: {
          nama: editUserForm.nama || undefined,
          email: editUserForm.email || undefined,
          nim: editUserForm.nim || null,
        },
      });
      setMsg({ type: "success", text: "Data pengguna disimpan." });
      setEditUserOpen(false);
      setEditUser(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  return (
    <>
      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Manajemen data · Tim pengajar
          </p>
          <h1 className="page-title">Instruktur &amp; Asisten Dosen</h1>
          <p className="page-subtitle">
            {isDekan
              ? "Pantau instruktur, asisten, dan jadwal kelas di seluruh program studi (baca-saja)."
              : "Susunan instruktur pengampu, jadwal kelas, dan asisten dosen untuk setiap mata kuliah pada\n            periode aktif."}
          </p>
        </div>
        {!isDekan && isCoord && (
          <div className="page-actions">
            <Link href="/courses" className="btn btn-secondary">
              <Icon name="book" size={15} /> Kelola mata kuliah
            </Link>
            <Link href="/recruitment?tab=kelola" className="btn">
              <Icon name="recruitment" size={15} /> Kelola rekrutmen
            </Link>
          </div>
        )}
      </div>

      {/* Section: Ringkasan */}
      <div className="staff-section-head reveal">
        <div>
          <h2 className="staff-section-title">Ringkasan Tim Pengajar</h2>
          <p className="staff-section-note">
            Jumlah instruktur, sesi jadwal, dan asisten dosen yang terdaftar pada periode aktif.
          </p>
        </div>
      </div>

      <div className="ops-strip reveal reveal-2">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="staff" size={14} /> Instruktur
          </span>
          <span className="ops-stat-value">{uniqueInstruktur}</span>
          <span className="ops-stat-note">memegang sesi praktikum</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Sesi jadwal
          </span>
          <span className="ops-stat-value">{totalSesi}</span>
          <span className="ops-stat-note">periode aktif</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="users" size={14} /> Asisten dosen
          </span>
          <span className="ops-stat-value">{totalAsisten}</span>
          <span className="ops-stat-note">terdaftar pada jadwal</span>
        </div>
        <div className={`ops-stat ${unassigned ? "is-alert" : ""}`}>
          <span className="ops-stat-label">
            <Icon name="alert" size={14} /> Tanpa instruktur
          </span>
          <span className="ops-stat-value">{unassigned}</span>
          <span className="ops-stat-note">{unassigned ? "perlu ditugaskan" : "semua terisi"}</span>
        </div>
      </div>

      {isDekan && (
        <div className="chart-grid" style={{ marginBottom: 20 }}>
          <ChartCard title="Instruktur per mata kuliah" note="Jumlah instruktur yang mengampu tiap mata kuliah.">
            <BarChart
              items={staffItems.map((s) => ({ key: s.kode, label: s.kode, value: s.instruktur ? 1 : 0, color: "var(--petrol-600)" }))}
              label="Instruktur per mata kuliah"
            />
          </ChartCard>
        </div>
      )}

      {/* Section: Tabel */}
      <section className="card staff-workspace reveal reveal-3" aria-labelledby="staff-workspace-title">
        <div className="staff-section-head">
          <div>
            <h2 className="staff-section-title" id="staff-workspace-title">
              Tim Pengajar &amp; Kelas per Mata Kuliah
            </h2>
            <p className="staff-section-note">
              Tim pengajar diurutkan berdasarkan nama. Mata kuliah yang diampu tampil pada baris
              yang sama, sedangkan kelas, hari, jam, dan lab ada pada kolom Kelas &amp; Jadwal.
            </p>
          </div>
          {!isDekan && canManage && (
            <div className="staff-table-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={exportStaffData}
                disabled={groups.length === 0}
              >
                <Icon name="report" size={14} /> Export CSV
              </button>
            </div>
          )}
        </div>

        <div className="staff-filter-row">
          <div className="staff-filter-field staff-filter-grow">
            <label className="staff-filter-label" htmlFor="staff-search">
              Cari
            </label>
            <div className="staff-search-wrap">
              <Icon name="search" size={15} />
              <input
                id="staff-search"
                className="input staff-search-input"
                placeholder="Instruktur, matkul, kelas, lab, NIM…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          {!isDekan && canManage && (
            <div className="staff-filter-field">
              <label className="staff-filter-label" htmlFor="staff-filter">
                Instruktur
              </label>
              <select id="staff-filter" value={filterStaff} onChange={(e) => setFilterStaff(e.target.value)}>
                <option value="">Semua instruktur</option>
                {instrukturOptions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nama}
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="staff-result-count" aria-live="polite">
            {groups.length} mata kuliah · {flatRows.length} sesi
          </span>
        </div>

        {loading ? (
          <div style={{ padding: "8px 0" }}>
            <div className="skeleton" style={{ height: 160 }} />
          </div>
        ) : (
          <StaffRoleTables
            items={staffItems}
            emptyTitle="Belum ada data instruktur & jadwal"
            emptyText="Setujui lamaran rekrutmen dan buat jadwal praktikum agar muncul di sini."
            renderInstructorAction={
              !isDekan && canManage
                ? (instruktur) => {
                    const source = flatRows.find((row) => row.instrukturId === instruktur.id);
                    return (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          openEditUser({
                            id: instruktur.id,
                            nama: instruktur.nama,
                            email: source?.instrukturEmail || "",
                            nim: instruktur.nim,
                            subRoles: ["INSTRUKTUR"],
                          })
                        }
                        aria-label={`Edit instruktur ${instruktur.nama}`}
                      >
                        <Icon name="edit" size={13} /> Edit
                      </button>
                    );
                  }
                : undefined
            }
            renderAsistenAction={
              !isDekan && canManage
                ? (asisten) => {
                    const source = flatRows.flatMap((row) => row.asisten).find((item) => item.id === asisten.id);
                    return (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          openEditUser({
                            id: asisten.id,
                            nama: asisten.nama,
                            email: source?.email || "",
                            nim: asisten.nim,
                            subRoles: ["ASISTEN_DOSEN"],
                          })
                        }
                        aria-label={`Edit ${asisten.nama}`}
                      >
                        <Icon name="edit" size={13} /> Edit
                      </button>
                    );
                  }
                : undefined
            }
          />
        )}
      </section>

      {/* Popup: edit data instruktur / asisten dosen */}
      {editUserOpen && editUser && (
        <Modal
          open
          onClose={() => setEditUserOpen(false)}
          title={`Edit Data ${editUser.subRoles?.includes("ASISTEN_DOSEN") ? "Asisten Dosen" : "Instruktur"}`}
          eyebrow="Data staf"
          subtitle={editUser.email}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditUserOpen(false)}>
                Batal
              </button>
              <button type="button" className="btn" onClick={saveEditUser}>
                Simpan
              </button>
            </>
          }
        >
          <div className="ui-modal-section">
            <span className="ui-modal-section-title">Data Diri</span>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="edit-nama">Nama Lengkap</label>
              <input
                id="edit-nama"
                data-autofocus
                className="ui-modal-input"
                value={editUserForm.nama}
                onChange={(e) => setEditUserForm({ ...editUserForm, nama: e.target.value })}
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="edit-email">Email</label>
              <input
                id="edit-email"
                className="ui-modal-input"
                type="email"
                value={editUserForm.email}
                onChange={(e) => setEditUserForm({ ...editUserForm, email: e.target.value })}
              />
            </div>
          </div>
          {editUser.subRoles?.includes("ASISTEN_DOSEN") && (
            <div className="ui-modal-section">
              <span className="ui-modal-section-title">NIM Asisten</span>
              <div className="ui-modal-field">
                <label className="ui-modal-label" htmlFor="edit-nim">NIM (Nomor Induk Mahasiswa)</label>
                <input
                  id="edit-nim"
                  className="ui-modal-input"
                  placeholder="Contoh: 2306114"
                  value={editUserForm.nim}
                  onChange={(e) => setEditUserForm({ ...editUserForm, nim: e.target.value })}
                />
                <p className="ui-modal-hint">
                  NIM digunakan untuk identifikasi asisten dosen pada jadwal praktikum.
                </p>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
