"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { Modal, useConfirm } from "@/components/Modal";
import { labDisplayName } from "@/lib/lab-label";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

type KelasForm = {
  nama: string;
  labId: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  semester: string;
};

type Team = { dosenId: string; instrukturId: string; asistenIds: string[] };

function currentTerm() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 9) return `${year}/${year + 1} Ganjil`;
  if (month >= 2) return `${year - 1}/${year} Genap`;
  return `${year - 1}/${year} Ganjil`;
}

function termRange(term: string) {
  const year = Number(term.slice(0, 4)) || new Date().getFullYear();
  if (/genap/i.test(term)) return { mulai: `${year}-02-01`, selesai: `${year}-06-30` };
  return { mulai: `${year}-09-01`, selesai: `${year + 1}-01-31` };
}

function emptyKelas(nama = "A"): KelasForm {
  const term = currentTerm();
  const range = termRange(term);
  return {
    nama,
    labId: "",
    hari: 1,
    jamMulai: "08:00",
    jamSelesai: "10:50",
    tanggalMulai: range.mulai,
    tanggalSelesai: range.selesai,
    semester: term,
  };
}

/** Nama kelas berikutnya yang belum dipakai (A, B, C, ...). */
function nextKelasName(existing: string[]): string {
  const used = new Set(existing.map((n) => String(n || "").trim().toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    if (!used.has(letter)) return letter;
  }
  let i = 1;
  while (used.has(`K${i}`)) i += 1;
  return `K${i}`;
}

const EMPTY_FORM = {
  kode: "",
  nama: "",
  sks: 3,
  semester: 1,
  deskripsi: "",
  prodiId: "",
  dosenId: "",
  instrukturId: "",
  asistenIds: [] as string[],
};

export default function CoursesPage() {
  const [courses, setCourses] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [prodis, setProdis] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [prodiFilter, setProdiFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(EMPTY_FORM);
  const [formKelas, setFormKelas] = useState<KelasForm[]>([emptyKelas()]);

  const [editCourse, setEditCourse] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>(EMPTY_FORM);
  const [editStatus, setEditStatus] = useState("AKTIF");

  const [detailCourse, setDetailCourse] = useState<any>(null);

  const [kelasEditor, setKelasEditor] = useState<
    null | { mode: "create"; course: any } | { mode: "edit"; course: any; scheduleId: string; form: KelasForm }
  >(null);
  const [kelasForm, setKelasForm] = useState<KelasForm>(emptyKelas());
  const [saving, setSaving] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const canManage = me && ["ADMIN_SYSTEM", "COORDINATOR", "KAPRODI"].includes(me.role);
  const isKaprodi = me?.role === "KAPRODI";
  const isDekan = me?.role === "DEKAN";

  // Modal menangani Escape/stack/focus; hanya form edit inline yang perlu ditutup di sini.
  useEffect(() => {
    if (!editCourse || detailCourse || kelasEditor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditCourse(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editCourse, detailCourse, kelasEditor]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await api<{ user: any }>("/auth/me");
      setMe(meRes.user);
      const courseUrl = "/courses" + (Object.keys(withPeriode({})).length ? "?" + new URLSearchParams(withPeriode({}) as Record<string, string>).toString() : "");
      // Fetch independen: satu gagal tidak boleh membatalkan data lain
      const courseList = await api<any[]>(courseUrl).catch(() => []);
      const labList = await api<any[]>("/labs").catch(() => []);
      // Kaprodi tidak perlu daftar semua prodi: datanya sudah dibatasi server.
      const prodiList = meRes.user.role === "KAPRODI" ? [] : await api<any[]>("/prodi").catch(() => []);
      setCourses(courseList);
      setLabs(labList);
      setProdis(Array.isArray(prodiList) ? prodiList : []);
      // Jaga modal detail tetap sinkron setelah data dimuat ulang
      setDetailCourse((prev: any) => {
        if (!prev) return prev;
        return courseList.find((c) => c.id === prev.id) || null;
      });
      if (["ADMIN_SYSTEM", "COORDINATOR"].includes(meRes.user.role)) {
        setUsers(await api<any[]>("/users?pageSize=100").catch(() => []));
      }
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Muat ulang data saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const NO_PRODI = "__none__";

  const filteredVisible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (prodiFilter === NO_PRODI) {
        if (c.prodiId) return false;
      } else if (prodiFilter && c.prodiId !== prodiFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.kode?.toLowerCase().includes(q) ||
        c.nama?.toLowerCase().includes(q) ||
        c.dosen?.nama?.toLowerCase().includes(q) ||
        c.instruktur?.nama?.toLowerCase().includes(q) ||
        c.prodi?.nama?.toLowerCase().includes(q) ||
        c.prodi?.kode?.toLowerCase().includes(q) ||
        (c.asisten || []).some((a: any) => a.nama?.toLowerCase().includes(q)) ||
        (c.kelas || []).some((k: any) => `${k.nama || k.kelas || ""} ${k.lab?.kode || ""}`.toLowerCase().includes(q))
      );
    });
  }, [courses, search, statusFilter, prodiFilter]);

  const visible = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVisible.slice(start, start + pageSize);
  }, [filteredVisible, page, pageSize]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, prodiFilter]);

  const stats = useMemo(() => {
    const totalKelas = courses.reduce((sum, c) => sum + (c.kelas?.length || 0), 0);
    const lengkap = courses.filter(
      (c) => c.dosen && c.instruktur && (c.asisten?.length || 0) > 0 && (c.kelas?.length || 0) > 0,
    ).length;
    const labIds = new Set<string>();
    for (const c of courses) for (const k of c.kelas || []) if (k.labId) labIds.add(k.labId);
    return { totalKelas, lengkap, labTerpakai: labIds.size };
  }, [courses]);

  const prodiCourseCount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of courses) {
      const p = c.prodi?.kode || "Tanpa prodi";
      counts[p] = (counts[p] || 0) + 1;
    }
    return counts;
  }, [courses]);

  function teamFrom(source: any): Team {
    return {
      dosenId: source.dosenId || "",
      instrukturId: source.instrukturId || "",
      asistenIds: source.asistenIds || [],
    };
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await api("/courses", {
        method: "POST",
        body: {
          ...form,
          prodiId: form.prodiId || undefined,
          sks: Number(form.sks),
          semester: Number(form.semester),
          kelas: formKelas,
        },
      });
      setMsg({ type: "success", text: `Mata kuliah ${form.nama} beserta ${formKelas.length} kelas dibuat.` });
      setForm(EMPTY_FORM);
      setFormKelas([emptyKelas()]);
      setShowForm(false);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function openEdit(course: any) {
    setEditCourse(course);
    setEditForm({
      ...teamFrom(course),
      kode: course.kode,
      nama: course.nama,
      sks: course.sks,
      semester: course.semester,
      deskripsi: course.deskripsi || "",
      prodiId: course.prodiId || "",
    });
    setEditStatus(course.status);
    setShowForm(false);
    setKelasEditor(null);
    setMsg(null);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editCourse) return;
    setSaving(true);
    setMsg(null);
    try {
      await api(`/courses/${editCourse.id}`, {
        method: "PUT",
        body: {
          ...editForm,
          prodiId: editForm.prodiId || undefined,
          sks: Number(editForm.sks),
          semester: Number(editForm.semester),
          status: editStatus,
        },
      });
      setMsg({ type: "success", text: `Mata kuliah ${editForm.nama} diperbarui.` });
      setEditCourse(null);
      setDetailCourse(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function quickSetProdi(course: any, prodiId: string) {
    try {
      await api(`/courses/${course.id}`, { method: "PUT", body: { prodiId: prodiId || null } });
      const prodi = prodis.find((p) => p.id === prodiId) || null;
      setDetailCourse((prev: any) =>
        prev && prev.id === course.id ? { ...prev, prodiId: prodiId || null, prodi } : prev,
      );
      setMsg({
        type: "success",
        text: prodi ? `${course.nama} ·+' ${prodi.kode} - ${prodi.nama}` : `Prodi ${course.nama} dikosongkan.`,
      });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function toggleStatus(course: any) {
    const next = course.status === "AKTIF" ? "NONAKTIF" : "AKTIF";
    const ok = await confirm({
      title: next === "AKTIF" ? "Aktifkan mata kuliah" : "Nonaktifkan mata kuliah",
      message: `${next === "AKTIF" ? "Aktifkan" : "Nonaktifkan"} ${course.nama}?`,
      confirmLabel: next === "AKTIF" ? "Aktifkan" : "Nonaktifkan",
      tone: next === "AKTIF" ? "default" : "danger",
    });
    if (!ok) return;
    try {
      await api(`/courses/${course.id}`, { method: "PUT", body: { status: next } });
      setMsg({
        type: "success",
        text: `${course.nama} ${next === "AKTIF" ? "diaktifkan" : "dinonaktifkan"}.`,
      });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function remove(course: any) {
    const ok = await confirm({
      title: "Hapus mata kuliah",
      message: `Hapus ${course.nama}? Seluruh kelas dan jadwalnya ikut dibatalkan.`,
      confirmLabel: "Hapus mata kuliah",
    });
    if (!ok) return;
    try {
      await api(`/courses/${course.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `${course.nama} dihapus.` });
      setEditCourse(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  function openCreateKelas(course: any) {
    const nextName = nextKelasName((course.kelas || []).map((k: any) => k.kelas));
    const row = emptyKelas(nextName);
    setKelasForm(row);
    setKelasEditor({ mode: "create", course });
    setEditCourse(null);
    setMsg(null);
  }

  function openEditKelas(course: any, kelas: any) {
    setKelasForm({
      nama: kelas.kelas,
      labId: kelas.labId,
      hari: kelas.hari,
      jamMulai: kelas.jamMulai,
      jamSelesai: kelas.jamSelesai,
      tanggalMulai: String(kelas.tanggalMulai).slice(0, 10),
      tanggalSelesai: String(kelas.tanggalSelesai).slice(0, 10),
      semester: kelas.semester,
    });
    setKelasEditor({ mode: "edit", course, scheduleId: kelas.id, form: kelasForm });
    setEditCourse(null);
    setMsg(null);
  }

  async function saveKelas(e: React.FormEvent) {
    e.preventDefault();
    if (!kelasEditor) return;
    setSaving(true);
    setMsg(null);
    try {
      if (kelasEditor.mode === "create") {
        await api(`/courses/${kelasEditor.course.id}/kelas`, { method: "POST", body: kelasForm });
        setMsg({ type: "success", text: `Kelas ${kelasForm.nama} ditambahkan.` });
      } else {
        await api(`/courses/${kelasEditor.course.id}/kelas/${kelasEditor.scheduleId}`, {
          method: "PUT",
          body: kelasForm,
        });
        setMsg({ type: "success", text: `Kelas ${kelasForm.nama} diperbarui.` });
      }
      setKelasEditor(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function removeKelas(course: any, kelas: any) {
    const ok = await confirm({
      title: "Hapus kelas",
      message: `Hapus kelas ${kelas.kelas} dari ${course.nama}?`,
      confirmLabel: "Hapus kelas",
    });
    if (!ok) return;
    try {
      await api(`/courses/${course.id}/kelas/${kelas.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `Kelas ${kelas.kelas} dihapus.` });
      if (kelasEditor?.mode === "edit" && kelasEditor.scheduleId === kelas.id) setKelasEditor(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  function addKelasRow() {
    setFormKelas((rows) => [...rows, emptyKelas(nextKelasName(rows.map((r) => r.nama)))]);
  }

  function updateKelasRow(index: number, patch: Partial<KelasForm>) {
    setFormKelas((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  return (
    <>
      {/* ================= HEADER ================= */}
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            {isKaprodi ? "Data program studi Anda" : "Data mata kuliah praktikum"}
          </p>
          <h1 className="page-title">{isKaprodi ? "Mata Kuliah Prodi" : "Kelola Mata Kuliah"}</h1>
          <p className="page-subtitle">
            {isDekan
              ? "Pantau mata kuliah praktikum di seluruh program studi (baca-saja)."
              : isKaprodi
                ? "Mata kuliah praktikum beserta kelasnya yang menjadi tanggung jawab prodi Anda."
                : "Kelola mata kuliah praktikum, dosen pengampu, instruktur, asisten dosen, dan jadwal kelasnya."}
          </p>
        </div>
        <div className="page-actions">
          {!isDekan && canManage && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setShowForm((v) => !v);
                setEditCourse(null);
                setKelasEditor(null);
              }}
            >
              <Icon name={showForm ? "close" : "plus"} size={16} />{" "}
              {showForm ? "Tutup form" : "Tambah mata kuliah"}
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      {/* ================= STATS ================= */}
      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="book" size={14} /> Mata kuliah
          </span>
          <span className="ops-stat-value">{courses.length}</span>
          <span className="ops-stat-note">{isKaprodi ? "praktikum prodi Anda" : "praktikum terdaftar"}</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="calendar" size={14} /> Kelas terjadwal
          </span>
          <span className="ops-stat-value">{stats.totalKelas}</span>
          <span className="ops-stat-note">sesi praktikum rutin</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="staff" size={14} /> Tim lengkap
          </span>
          <span className="ops-stat-value">{stats.lengkap}</span>
          <span className="ops-stat-note">dosen, instruktur, asisten</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="lab" size={14} /> Lab terpakai
          </span>
          <span className="ops-stat-value">{stats.labTerpakai}</span>
          <span className="ops-stat-note">ruang praktikum</span>
        </div>
      </div>

      {isDekan && (
        <div className="chart-grid" style={{ marginBottom: 20 }}>
          <ChartCard title="Mata kuliah per prodi" note="Jumlah mata kuliah praktikum di setiap program studi.">
            <BarChart items={Object.entries(prodiCourseCount).map(([prodi, count]) => ({ key: prodi, label: prodi, value: count, color: "var(--petrol-600)" }))} label="Jumlah mata kuliah per prodi" />
          </ChartCard>
        </div>
      )}

      {/* ================= CREATE FORM (card) ================= */}
      {!isDekan && showForm && canManage && (
        <div className="card card-flush reveal" style={{ marginTop: 16 }}>
          <div className="card-head">
            <div className="card-title-row">
              <span className="badge badge-petrol">Baru</span>
              <h2 className="card-title">Mata kuliah praktikum baru</h2>
            </div>
            <p className="card-note">
              Isi data mata kuliah, tentukan tim pengajar, lalu tambahkan kelas beserta jadwalnya.
            </p>
          </div>

          <form onSubmit={create}>
            <div className="form-grid">
              <div className="field">
                <label className="field-label">Kode</label>
                <input
                  className="input"
                  placeholder="IF2101"
                  value={form.kode}
                  onChange={(e) => setForm({ ...form, kode: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Nama mata kuliah</label>
                <input
                  className="input"
                  placeholder="Praktikum Basis Data"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">SKS</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={12}
                  value={form.sks}
                  onChange={(e) => setForm({ ...form, sks: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Semester kurikulum</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={14}
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Program studi</label>
                <select
                  className="input"
                  value={form.prodiId}
                  onChange={(e) => setForm({ ...form, prodiId: e.target.value })}
                  required
                >
                  <option value="">Pilih program studi</option>
                  {prodis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.kode} - {p.nama}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <label className="field-label">Deskripsi singkat</label>
              <input
                className="input"
                placeholder="Topik praktikum dan catatan pelaksanaan"
                value={form.deskripsi}
                onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              />
            </div>

            <TeamFields
              team={teamFrom(form)}
              users={users}
              onChange={(patch) => setForm({ ...form, ...patch })}
              onUsersChange={(next) => setUsers(next)}
            />

            <div className="staff-section-head" style={{ marginTop: 22 }}>
              <div className="card-title-row">
                <h3 className="btn btn-primary" style={{ margin: 0 }}>
                  Kelas &amp; jadwal praktikum
                </h3>
                <p className="card-note">
                  Satu kelas berisi satu sesi praktikum rutin pada lab dan jam tertentu.
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addKelasRow}>
                <Icon name="plus" size={14} /> Tambah kelas
              </button>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {formKelas.map((row, index) => (
                <div className="card card-flush reveal staff-section-head" key={index}>
                  <div className="card-head">
                    <span className="badge badge-plain">Kelas {index + 1}</span>
                    {formKelas.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setFormKelas((rows) => rows.filter((_, i) => i !== index))}
                      >
                        Hapus baris
                      </button>
                    )}
                  </div>
                  <KelasFields
                    value={row}
                    labs={labs}
                    idPrefix={`new-${index}`}
                    onChange={(patch) => updateKelasRow(index, patch)}
                  />
                </div>
              ))}
            </div>

            <div className="card-actions" style={{ marginTop: 18 }}>
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan mata kuliah"}
              </button>
              <p className="field-hint">
                Sistem menolak kelas yang bentrok dengan jadwal praktikum atau peminjaman lain pada lab dan jam yang
                sama.
              </p>
            </div>
          </form>
        </div>
      )}

      {/* ================= KELAS EDITOR MODAL ================= */}
      {!isDekan && kelasEditor && canManage && (
        <Modal
          open
          onClose={() => setKelasEditor(null)}
          title={`${kelasEditor.mode === "create" ? "Tambah kelas" : "Ubah kelas"} - ${kelasEditor.course.nama}`}
          eyebrow="Kelas & jadwal"
          subtitle="Kelas otomatis memakai dosen dan asisten dari mata kuliah. Perubahan jadwal dicek bentroknya."
          size="lg"
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setKelasEditor(null)}>
                Batal
              </button>
              <button type="submit" form="kelas-edit-form" className="btn" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan kelas"}
              </button>
            </>
          }
        >
          <form id="kelas-edit-form" onSubmit={saveKelas}>
            <KelasFields
              value={kelasForm}
              labs={labs}
              idPrefix="kelas-edit"
              onChange={(patch) => setKelasForm({ ...kelasForm, ...patch })}
            />
          </form>
        </Modal>
      )}

      {/* ================= FILTERS ================= */}
      <div className="card card-flush" style={{ marginTop: 16, padding: "14px 16px" }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "1 1 260px", maxWidth: 420 }}>
            <label className="field-label">Cari</label>
            <input
              className="input"
              placeholder="Kode, nama, dosen, atau kelas"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: "0 0 180px" }}>
            <label className="field-label">Status</label>
            <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Semua status</option>
              <option value="AKTIF">Aktif</option>
              <option value="NONAKTIF">Nonaktif</option>
            </select>
          </div>
          {!isKaprodi && (
            <div className="field" style={{ flex: "0 0 220px" }}>
              <label className="field-label">Program studi</label>
              <select className="input" value={prodiFilter} onChange={(e) => setProdiFilter(e.target.value)}>
                <option value="">Semua prodi</option>
                {prodis.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.kode} - {p.nama}
                  </option>
                ))}
                <option value={NO_PRODI}>Tanpa prodi</option>
              </select>
            </div>
          )}
          <span className="badge badge-muted" style={{ marginLeft: "auto", marginBottom: 10 }}>
            {visible.length} dari {courses.length} mata kuliah
          </span>
        </div>
      </div>

      {/* ================= COURSES CARDS ================= */}
      {loading ? (
        <div className="course-grid" style={{ marginTop: 16 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <article
              className="course-card-enhanced is-skeleton"
              key={i}
              style={{ animationDelay: `${i * 120}ms` }}
            >
              <div className="course-card-header-enhanced">
                <div>
                  <span className="course-kode-badge">IF2101</span>
                  <span className="course-status-badge course-status-aktif">Aktif</span>
                </div>
                <h2 className="course-name-enhanced">Praktikum Basis Data</h2>
              </div>
              <div className="course-card-body-enhanced">
                <div className="course-meta-enhanced">
                  <span>3 SKS · Semester 4</span>
                  <span className="meta-divider"></span>
                  <span>IF · Ilmu Komputer</span>
                </div>
                <div className="course-team-enhanced">
                  <div className="course-team-member">
                    <span className="team-member-label">Dosen</span>
                    <div className="team-member-avatar dosen">D</div>
                    <span className="team-member-value">Belum ditentukan</span>
                  </div>
                  <div className="course-team-member">
                    <span className="team-member-label">Instruktur</span>
                    <div className="team-member-avatar instruktur">I</div>
                    <span className="team-member-value">Belum ditentukan</span>
                  </div>
                  <div className="course-team-member">
                    <span className="team-member-label">Asisten</span>
                    <div className="team-member-avatar asisten">+0</div>
                    <span className="team-member-value">Belum ada</span>
                  </div>
                </div>
              </div>
              <div className="course-detail-footer">
                <span className="course-kelas-pill">0 kelas</span>
                <button
                  type="button"
                  className="course-detail-btn"
                  onClick={(e) => e.stopPropagation()}
                >
                  Lihat detail
                  <Icon name="chevron" size={12} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="course-empty-enhanced" style={{ marginTop: 16 }}>
          <div className="course-empty-icon">
            <Icon name="book" size={32} />
          </div>
          <h2 className="course-empty-title">Belum ada mata kuliah yang cocok</h2>
          <p className="course-empty-text">
            {courses.length === 0
              ? isKaprodi
                ? "Belum ada mata kuliah yang ditetapkan untuk prodi Anda."
                : "Tambahkan mata kuliah praktikum beserta dosen, instruktur, asisten, dan kelas jadwalnya."
              : "Ubah kata kunci atau filter status untuk melihat mata kuliah lain."}
          </p>
          {!isDekan && canManage && courses.length === 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setShowForm((v) => !v);
                setEditCourse(null);
                setKelasEditor(null);
              }}
            >
              <Icon name="plus" size={14} /> Tambah Mata Kuliah
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="course-grid" style={{ marginTop: 16 }}>
            {visible.map((course, idx) => {
              const asistenCount = (course.asisten || []).length;
              const dosenNama = course.dosen?.nama || "Belum ditentukan";
              const instrukturNama = course.instruktur?.nama || "Belum ditentukan";
              const isAktif = course.status === "AKTIF";
              const kelasCount = (course.kelas?.length || 0);
              return (
                <article
                  className={`course-card-enhanced ${isAktif ? "" : "status-nonaktif"}`}
                  key={course.id}
                  style={{ animationDelay: `${idx * 80}ms` }}
                >
                  <div className="course-card-header-enhanced">
                    <div className="course-card-header-top">
                      <div className="course-card-header-left">
                        <span className="course-kode-badge">{course.kode}</span>
                        <span className={`course-status-badge ${isAktif ? "course-status-aktif" : "course-status-nonaktif-badge"}`}>
                          {isAktif ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>
                      <div className="course-actions-overlay">
                        {!isDekan && canManage && (
                          <>
                            <button
                              type="button"
                              className="course-icon-btn"
                              onClick={(e) => { e.stopPropagation(); openEdit(course); }}
                              aria-label="Edit mata kuliah"
                            >
                              <Icon name="edit" size={13} />
                            </button>
                            <button
                              type="button"
                              className="course-icon-btn btn-danger"
                              onClick={(e) => { e.stopPropagation(); remove(course); }}
                              aria-label="Hapus mata kuliah"
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <h2 className="course-name-enhanced">{course.nama}</h2>
                    <p className="course-card-summary">
                      {kelasCount} kelas · {asistenCount} asisten
                      {course.prodi ? ` · ${course.prodi.kode} - ${course.prodi.nama}` : ""}
                    </p>
                  </div>
                  <div className="course-card-body-enhanced">
                    <div className="course-meta-enhanced">
                      <span>{course.sks} SKS · Semester {course.semester}</span>
                      <span className="meta-divider"></span>
                      {course.prodi && (
                        <span>{course.prodi.kode} · {course.prodi.nama}</span>
                      )}
                    </div>
                    <div className="course-team-enhanced">
                      <div className="course-team-member">
                        <span className="team-member-label">Dosen</span>
                        <div className="team-member-avatar dosen" title={dosenNama} aria-label={`Dosen: ${dosenNama}`}>
                          {initials(dosenNama)}
                        </div>
                        <span className="team-member-value">{dosenNama}</span>
                      </div>
                      <div className="course-team-member">
                        <span className="team-member-label">Instruktur</span>
                        <div className="team-member-avatar instruktur" title={instrukturNama} aria-label={`Instruktur: ${instrukturNama}`}>
                          {initials(instrukturNama)}
                        </div>
                        <span className="team-member-value">{instrukturNama}</span>
                      </div>
                      <div className="course-team-member">
                        <span className="team-member-label">Asisten</span>
                        <div className="team-member-avatar asisten" title={`${asistenCount} asisten dosen`} aria-label={`${asistenCount} asisten dosen`}>
                          +{asistenCount}
                        </div>
                        <span className="team-member-value">
                          {asistenCount > 0 ? `${asistenCount} orang` : "Belum ada"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="course-detail-footer">
                    <span className="course-kelas-pill">{kelasCount} kelas</span>
                    <button
                      type="button"
                      className="course-detail-btn"
                      onClick={(e) => { e.stopPropagation(); setDetailCourse(course); }}
                    >
                      Lihat detail
                      <Icon name="chevron" size={12} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {filteredVisible.length > pageSize && (
            <Pagination
              total={filteredVisible.length}
              page={page}
              pageSize={pageSize}
              onChange={(nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              }}
            />
          )}
        </>
      )}

      {/* ================= DETAIL MODAL ================= */}
      {detailCourse && (
        <Modal
          open
          onClose={() => setDetailCourse(null)}
          title={detailCourse.nama}
          eyebrow={`${detailCourse.kode} · ${detailCourse.status === "AKTIF" ? "Aktif" : "Nonaktif"}`}
          subtitle={`${detailCourse.sks} SKS · Semester ${detailCourse.semester}${detailCourse.prodi ? ` · ${detailCourse.prodi.kode} - ${detailCourse.prodi.nama}` : ""}`}
          size="xl"
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setDetailCourse(null)}>
              Tutup
            </button>
          }
          headerRight={
            !isDekan && canManage && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => openEdit(detailCourse)}
                aria-label="Edit data mata kuliah"
              >
                <Icon name="edit" size={13} />
              </button>
            )
          }
        >
          <div className="mk-section">
            <div className="mk-section-head">
                    <span className="mk-section-icon" aria-hidden="true">
                      <Icon name="network" size={14} />
                    </span>
                    <div>
                      <div className="mk-section-title">Program studi</div>
                      <div className="mk-section-note">Informasi program studi. Edit melalui form edit di bagian bawah.</div>
                    </div>
                  </div>
                  <div className="mk-section-body">
                    <div className="mk-prodi-value">
                      {detailCourse.prodi
                        ? `${detailCourse.prodi.kode} - ${detailCourse.prodi.nama}`
                        : "Belum diatur"}
                    </div>
                  </div>
                </div>

                {detailCourse.deskripsi && (
                  <div className="mk-section">
                    <div className="mk-section-head">
                      <span className="mk-section-icon" aria-hidden="true">
                        <Icon name="book" size={14} />
                      </span>
                      <div>
                        <div className="mk-section-title">Deskripsi</div>
                        <div className="mk-section-note">Topik praktikum dan catatan pelaksanaan.</div>
                      </div>
                    </div>
                    <div className="mk-section-body">
                      <p className="mk-desc">{detailCourse.deskripsi}</p>
                    </div>
                  </div>
                )}

                <div className="mk-section">
                  <div className="mk-section-head">
                    <span className="mk-section-icon" aria-hidden="true">
                      <Icon name="staff" size={14} />
                    </span>
                    <div>
                      <div className="mk-section-title">Tim pengajar</div>
                      <div className="mk-section-note">Dosen, instruktur, dan asisten dosen.</div>
                    </div>
                  </div>
                  <div className="mk-section-body">
                    <div className="mk-team-grid">
                      <div className="mk-team-card">
                        <div className="mk-team-avatar petrol" aria-label={`Dosen: ${detailCourse.dosen?.nama || "Belum ditentukan"}`}>
                          {initials(detailCourse.dosen?.nama)}
                        </div>
                        <div className="mk-team-info">
                          <div className="mk-team-label">Dosen pengampu</div>
                          <div className="mk-team-value">{detailCourse.dosen?.nama || "Belum ditentukan"}</div>
                        </div>
                      </div>
                      <div className="mk-team-card">
                        <div className="mk-team-avatar signal" aria-label={`Instruktur: ${detailCourse.instruktur?.nama || "Belum ditentukan"}`}>
                          {initials(detailCourse.instruktur?.nama)}
                        </div>
                        <div className="mk-team-info">
                          <div className="mk-team-label">Instruktur</div>
                          <div className="mk-team-value">{detailCourse.instruktur?.nama || "Belum ditentukan"}</div>
                        </div>
                      </div>
                    </div>
                    {(detailCourse.asisten || []).length > 0 && (
                      <div className="mk-asisten-group">
                        <div className="mk-team-label mk-sub-label">Asisten dosen</div>
                        <div className="mk-chip-row">
                          {(detailCourse.asisten || []).map((a: any) => (
                            <span key={a.id} className="mk-chip">
                              {a.nim ? `${a.nim} - ` : ""}{a.nama}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {!detailCourse.dosen?.nama && !detailCourse.instruktur?.nama && (detailCourse.asisten || []).length === 0 && (
                      <div className="mk-empty-team">
                        <span className="mk-empty-team-icon" aria-hidden="true">
                          <Icon name="alert" size={12} />
                        </span>
                        Belum ada tim pengajar yang ditentukan.
                      </div>
                    )}
                  </div>
                </div>

                <div className="mk-section">
                  <div className="mk-section-head">
                    <span className="mk-section-icon" aria-hidden="true">
                      <Icon name="calendar" size={14} />
                    </span>
                    <div>
                      <div className="mk-section-title">Kelas &amp; jadwal</div>
                      <div className="mk-section-note">Satu kelas berisi satu sesi praktikum rutin pada lab dan jam tertentu.</div>
                    </div>
                    {!isDekan && canManage && (
                      <button
                        type="button"
                        className="mk-add-kelas"
                        onClick={() => openCreateKelas(detailCourse)}
                      >
                        <Icon name="plus" size={13} /> Tambah kelas
                      </button>
                    )}
                  </div>
                  <div className="mk-section-body">
                    {(detailCourse.kelas || []).length === 0 ? (
                      <div className="mk-empty-kelas">
                        <span className="mk-empty-calendar">
                          <Icon name="calendar" size={24} />
                        </span>
                        <p className="mk-empty-title">Belum ada kelas</p>
                        <p className="mk-empty-text">Tambahkan kelas beserta lab dan jadwalnya.</p>
                      </div>
                    ) : (
                      <div className="mk-kelas-list">
                        {(detailCourse.kelas || []).map((kelas: any) => (
                          <div key={kelas.id} className="mk-kelas-row">
                            <div className="mk-kelas-info">
                              <div className="mk-kelas-nama">Kelas {kelas.kelas}</div>
                              <div className="mk-kelas-meta">
                                <span>{HARI[kelas.hari]} · {kelas.jamMulai}–{kelas.jamSelesai}</span>
                                <span className="mk-divider">·</span>
                                <span>{kelas.lab?.kode || "Lab"}</span>
                                <span className="mk-divider">·</span>
                                <span>{kelas.semester}</span>
                              </div>
                            </div>
                            <div className="mk-kelas-range">
                              {new Date(kelas.tanggalMulai).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })} –{" "}
                              {new Date(kelas.tanggalSelesai).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </div>
                            {!isDekan && canManage && (
                              <div className="mk-kelas-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => openEditKelas(detailCourse, kelas)}
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removeKelas(detailCourse, kelas)}
                                >
                                  Hapus
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

        </Modal>
      )}
      {editCourse && (
        <Modal
          open
          onClose={() => setEditCourse(null)}
          title="Edit data mata kuliah"
          eyebrow="Edit"
          size="lg"
          footer={
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditCourse(null)}>
                Batal
              </button>
              <button className="btn btn-primary" type="submit" form="course-edit-form" disabled={saving}>
                {saving ? "Menyimpan…" : "Simpan perubahan"}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => { remove(detailCourse); setEditCourse(null); setDetailCourse(null); }}
              >
                Hapus
              </button>
            </>
          }
        >
          <form id="course-edit-form" onSubmit={saveEdit}>
            <div className="mk-form-grid">
              <div className="field">
                <label className="field-label">Kode</label>
                <input
                  className="input"
                  value={editForm.kode}
                  onChange={(e) => setEditForm({ ...editForm, kode: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Nama mata kuliah</label>
                <input
                  className="input"
                  value={editForm.nama}
                  onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Program studi</label>
                <select
                  className="input"
                  value={editForm.prodiId}
                  onChange={(e) => setEditForm({ ...editForm, prodiId: e.target.value })}
                  required
                >
                  <option value="">Pilih program studi</option>
                  {prodis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.kode} - {p.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label">SKS</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={12}
                  value={editForm.sks}
                  onChange={(e) => setEditForm({ ...editForm, sks: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label">Semester kurikulum</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={14}
                  value={editForm.semester}
                  onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <label className="field-label">Deskripsi singkat</label>
              <input
                className="input"
                value={editForm.deskripsi}
                onChange={(e) => setEditForm({ ...editForm, deskripsi: e.target.value })}
              />
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <label className="field-label">Status</label>
              <select
                className="input"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
              >
                <option value="AKTIF">Aktif</option>
                <option value="NONAKTIF">Nonaktif</option>
              </select>
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <TeamFields
                team={teamFrom(editForm)}
                users={users}
                onChange={(patch) => setEditForm({ ...editForm, ...patch })}
                onUsersChange={(next) => setUsers(next)}
              />
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}

/* --------------------------------------------------------------- subkomponen */

function initials(name?: string) {
  if (!name || /^belum /i.test(name)) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

function TeamFields({
  team,
  users,
  onChange,
  onUsersChange,
}: {
  team: Team;
  users: any[];
  onChange: (patch: Partial<Team>) => void;
  onUsersChange: (next: any[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tipe, setTipe] = useState("DOSEN");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const dosen = users.filter(
    (u) => u.subRoles?.includes("DOSEN") || ["COORDINATOR", "ADMIN_SYSTEM"].includes(u.role),
  );
  const instruktur = users.filter(
    (u) => u.role === "INSTRUKTUR" || u.subRoles?.includes("INSTRUKTUR"),
  );
  const asisten = users.filter(
    (u) => u.role === "ASISTEN_DOSEN" || u.subRoles?.includes("ASISTEN_DOSEN"),
  );

  function toggleAsisten(id: string) {
    onChange({
      asistenIds: team.asistenIds.includes(id)
        ? team.asistenIds.filter((x) => x !== id)
        : [...team.asistenIds, id],
    });
  }

  async function addPersonel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const user = await api<any>("/courses/personel", {
        method: "POST",
        body: { nama, email, tipe },
      });
      onUsersChange([user, ...users]);
      if (tipe === "DOSEN") onChange({ dosenId: user.id });
      else if (tipe === "INSTRUKTUR") onChange({ instrukturId: user.id });
      else onChange({ asistenIds: [...team.asistenIds, user.id] });
      setNama("");
      setEmail("");
      setNote(`${user.nama} ditambahkan dengan kata sandi awal Labops123.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="team-fields">
      <div className="form-row" style={{ marginTop: 16 }}>
        <div className="field">
          <label className="field-label">Dosen pengampu</label>
          <select className="input" value={team.dosenId} onChange={(e) => onChange({ dosenId: e.target.value })}>
            <option value="">Belum ditentukan</option>
            {dosen.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label">Instruktur</label>
          <select
            className="input"
            value={team.instrukturId}
            onChange={(e) => onChange({ instrukturId: e.target.value })}
          >
            <option value="">Belum ditentukan</option>
            {instruktur.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama}
              </option>
            ))}
          </select>
          {instruktur.length === 0 && <span className="field-hint">Belum ada instruktur terdaftar.</span>}
        </div>
      </div>

      <div className="field" style={{ marginTop: 16 }}>
        <label className="field-label">Asisten dosen</label>
        {asisten.length === 0 ? (
          <span className="field-hint">Belum ada asisten dosen terdaftar.</span>
        ) : (
          <div className="chip-row">
            {asisten.map((u) => (
              <button
                type="button"
                key={u.id}
                className={`chip ${team.asistenIds.includes(u.id) ? "is-active" : ""}`}
                onClick={() => toggleAsisten(u.id)}
                aria-pressed={team.asistenIds.includes(u.id)}
              >
                {u.nama}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="personel-box">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen((v) => !v)}>
          <Icon name={open ? "close" : "plus"} size={14} /> {open ? "Tutup personel baru" : "Tambah personel baru"}
        </button>
        {open && (
          <form className="personel-form" onSubmit={addPersonel}>
            <div className="field">
              <label className="field-label">Tipe</label>
              <select className="input" value={tipe} onChange={(e) => setTipe(e.target.value)}>
                <option value="DOSEN">Dosen</option>
                <option value="INSTRUKTUR">Instruktur</option>
                <option value="ASISTEN_DOSEN">Asisten dosen</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label">Nama</label>
              <input
                className="input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label className="field-label">Email</label>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Menyimpan..." : "Simpan personel"}
              </button>
            </div>
          </form>
        )}
        <p className="field-hint">
          Personel baru dibuat sebagai akun pengguna dengan sub-peran sesuai tipe dan kata sandi awal Labops123.
        </p>
        {note && <p className="field-hint">{note}</p>}
        {error && <p className="field-error">{error}</p>}
      </div>
    </div>
  );
}

function KelasFields({
  value,
  onChange,
  labs,
  idPrefix,
}: {
  value: KelasForm;
  onChange: (patch: Partial<KelasForm>) => void;
  labs: any[];
  idPrefix: string;
}) {
  return (
    <div className="kelas-form-box">
      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-nama`}>
            Kelas
          </label>
          <input
            id={`${idPrefix}-nama`}
            className="input"
            placeholder="A"
            value={value.nama}
            onChange={(e) => onChange({ nama: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-lab`}>
            Lab
          </label>
          <select
            id={`${idPrefix}-lab`}
            className="input"
            value={value.labId}
            onChange={(e) => onChange({ labId: e.target.value })}
          >
            <option value="">Pilih lab</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.kode} - {labDisplayName(lab.nama, lab.kode)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-hari`}>
            Hari
          </label>
          <select
            id={`${idPrefix}-hari`}
            className="input"
            value={value.hari}
            onChange={(e) => onChange({ hari: Number(e.target.value) })}
          >
            {HARI.map((hari, index) => (
              <option key={hari} value={index}>
                {hari}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-mulai`}>
            Jam mulai
          </label>
          <input
            id={`${idPrefix}-mulai`}
            className="input"
            type="time"
            value={value.jamMulai}
            onChange={(e) => onChange({ jamMulai: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-selesai`}>
            Jam selesai
          </label>
          <input
            id={`${idPrefix}-selesai`}
            className="input"
            type="time"
            value={value.jamSelesai}
            onChange={(e) => onChange({ jamSelesai: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-tanggal-mulai`}>
            Tanggal mulai
          </label>
          <input
            id={`${idPrefix}-tanggal-mulai`}
            className="input"
            type="date"
            value={value.tanggalMulai}
            onChange={(e) => onChange({ tanggalMulai: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-tanggal-selesai`}>
            Tanggal selesai
          </label>
          <input
            id={`${idPrefix}-tanggal-selesai`}
            className="input"
            type="date"
            value={value.tanggalSelesai}
            onChange={(e) => onChange({ tanggalSelesai: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-semester`}>
            Semester akademik
          </label>
          <input
            id={`${idPrefix}-semester`}
            className="input"
            placeholder="2026/2027 Ganjil"
            value={value.semester}
            onChange={(e) => onChange({ semester: e.target.value })}
            required
          />
        </div>
      </div>
    </div>
  );
}
