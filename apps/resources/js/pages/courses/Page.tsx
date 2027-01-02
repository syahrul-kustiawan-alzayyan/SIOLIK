"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { Modal, useConfirm } from "@/components/Modal";
import { labDisplayName, labRoom } from "@/lib/lab-label";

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

type Team = { dosenNama: string; instrukturId: string; asistenNama: string };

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
  dosenNama: "",
  instrukturId: "",
  asistenNama: "",
};

/** Halaman manajemen mata kuliah: CRUD, tim pengajar, dan tugas prodi. */
export default function CoursesPage() {
  const [courses, setCourses] = useState<any[]>([]);
  const [labs, setLabs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [dosenList, setDosenList] = useState<any[]>([]);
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
  const [editKelasRows, setEditKelasRows] = useState<Array<{
    id: string | null;
    form: KelasForm;
  }>>([]);

  const [detailCourse, setDetailCourse] = useState<any>(null);

  const [kelasEditor, setKelasEditor] = useState<
    null | { mode: "create"; course: any } | { mode: "edit"; course: any; scheduleId: string; form: KelasForm }
  >(null);
  const [kelasForm, setKelasForm] = useState<KelasForm>(emptyKelas());
  const [saving, setSaving] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  // Hanya admin sistem dan koordinator yang boleh mengelola mata kuliah.
  // Kaprodi hanya membaca mata kuliah prodi sendiri (juga dibatasi di API).
  const canManage = me && ["ADMIN_SYSTEM", "COORDINATOR"].includes(me.role);
  const isKaprodi = me?.role === "KAPRODI";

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
      const canListProdi = ["ADMIN_SYSTEM", "COORDINATOR"].includes(meRes.user.role);
      const prodiList = canListProdi ? await api<any[]>("/prodi").catch(() => []) : [];
      const dosenData = await api<any[]>("/dosen").catch(() => []);
      setCourses(courseList);
      setLabs(labList);
      setProdis(Array.isArray(prodiList) ? prodiList : []);
      setDosenList(Array.isArray(dosenData) ? dosenData : []);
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
        c.dosenNama?.toLowerCase().includes(q) ||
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
      (c) => c.dosenNama && c.instruktur && (c.asisten?.length || 0) > 0 && (c.kelas?.length || 0) > 0,
    ).length;
    const labIds = new Set<string>();
    for (const c of courses) for (const k of c.kelas || []) if (k.labId) labIds.add(k.labId);
    return { totalKelas, lengkap, labTerpakai: labIds.size };
  }, [courses]);

  function teamFrom(source: any): Team {
    let asisten: string[];
    if (Array.isArray(source.asistenNama)) {
      asisten = source.asistenNama;
    } else if (typeof source.asistenNama === "string") {
      asisten = splitNames(source.asistenNama);
    } else {
      asisten = (source.asisten || []).map((a: any) => a?.nama).filter(Boolean);
    }
    return {
      dosenNama: source.dosenNama || "",
      instrukturId: source.instrukturId || "",
      asistenNama: asisten.join(", "),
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
          dosenNama: form.dosenNama || undefined,
          asistenNama: splitNames(form.asistenNama),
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
    const rows = (course.kelas || []).map((k: any) => ({
      id: k.id,
      form: {
        nama: k.kelas,
        labId: k.labId || "",
        hari: k.hari,
        jamMulai: k.jamMulai,
        jamSelesai: k.jamSelesai,
        tanggalMulai: String(k.tanggalMulai).slice(0, 10),
        tanggalSelesai: String(k.tanggalSelesai).slice(0, 10),
        semester: k.semester,
      },
    }));
    setEditKelasRows(rows);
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
          dosenNama: editForm.dosenNama || undefined,
          asistenNama: splitNames(editForm.asistenNama),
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

  function updateEditKelasForm(index: number, patch: Partial<KelasForm>) {
    setEditKelasRows((rows) =>
      rows.map((row, i) =>
        i === index ? { ...row, form: { ...row.form, ...patch } } : row
      )
    );
  }

  async function saveEditKelas(index: number) {
    const row = editKelasRows[index];
    const course = editCourse;
    if (!row || !course) return;
    setSaving(true);
    setMsg(null);
    try {
      if (row.id) {
        await api(`/courses/${course.id}/kelas/${row.id}`, {
          method: "PUT",
          body: row.form,
        });
        setMsg({ type: "success", text: `Kelas ${row.form.nama} diperbarui.` });
      } else {
        const created = await api<any>(`/courses/${course.id}/kelas`, {
          method: "POST",
          body: row.form,
        });
        setMsg({ type: "success", text: `Kelas ${row.form.nama} ditambahkan.` });
        if (created?.id) {
          setEditKelasRows((rows) =>
            rows.map((r, i) => (i === index ? { ...r, id: created.id } : r))
          );
        }
      }
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function addEditKelasRow() {
    setEditKelasRows((rows) => [
      ...rows,
      {
        id: null,
        form: emptyKelas(nextKelasName(rows.map((r) => r.form.nama))),
      },
    ]);
  }

  async function removeEditKelasRow(index: number) {
    const row = editKelasRows[index];
    const course = editCourse;
    if (!row || !row.id || !course) return;
    const ok = await confirm({
      title: "Hapus kelas",
      message: `Hapus kelas ${row.form.nama}?`,
      confirmLabel: "Hapus kelas",
    });
    if (!ok) return;
    setSaving(true);
    try {
      await api(`/courses/${course.id}/kelas/${row.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `Kelas ${row.form.nama} dihapus.` });
      setEditKelasRows((rows) => rows.filter((_, i) => i !== index));
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormKelas([emptyKelas()]);
    setEditCourse(null);
    setKelasEditor(null);
    setMsg(null);
    setShowForm(true);
  }

  function closeCreate() {
    setShowForm(false);
    setMsg((current) => (current?.type === "danger" ? null : current));
  }

  async function remove(course: any): Promise<boolean> {
    if (!course) return false;
    const ok = await confirm({
      title: "Hapus mata kuliah",
      message: `Hapus ${course.nama}? Seluruh kelas dan jadwalnya ikut dibatalkan.`,
      confirmLabel: "Hapus mata kuliah",
    });
    if (!ok) return false;
    try {
      await api(`/courses/${course.id}`, { method: "DELETE" });
      setMsg({ type: "success", text: `${course.nama} dihapus.` });
      setEditCourse(null);
      if (detailCourse?.id === course.id) setDetailCourse(null);
      load();
      return true;
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
      return false;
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
    const next: KelasForm = {
      nama: kelas.kelas,
      labId: kelas.labId,
      hari: kelas.hari,
      jamMulai: kelas.jamMulai,
      jamSelesai: kelas.jamSelesai,
      tanggalMulai: String(kelas.tanggalMulai).slice(0, 10),
      tanggalSelesai: String(kelas.tanggalSelesai).slice(0, 10),
      semester: kelas.semester,
    };
    setKelasForm(next);
    setKelasEditor({ mode: "edit", course, scheduleId: kelas.id, form: next });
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
            {isKaprodi
              ? "Mata kuliah praktikum beserta kelasnya yang menjadi tanggung jawab prodi Anda."
              : "Kelola mata kuliah praktikum, dosen pengampu, instruktur, asisten dosen, dan jadwal kelasnya."}
          </p>
        </div>
        <div className="page-actions">
          {canManage && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> Tambah mata kuliah
            </button>
          )}
        </div>
      </div>

      {msg && !showForm && !editCourse && !kelasEditor && (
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

      {/* ================= CREATE MODAL ================= */}
      {showForm && canManage && (
        <Modal
          open
          onClose={closeCreate}
          title="Tambah mata kuliah"
          eyebrow="Mata kuliah praktikum"
          subtitle="Isi data mata kuliah, tentukan tim pengajar, lalu tambahkan kelas beserta jadwalnya."
          size="xl"
          footer={
            <>
              <p className="course-form-foot-note">
                Jadwal kelas yang bentrok akan ditolak otomatis oleh sistem.
              </p>
              <button type="button" className="btn btn-secondary" onClick={closeCreate}>
                Batal
              </button>
              <button type="submit" form="course-create-form" className="btn" disabled={saving}>
                <Icon name="check" size={16} /> {saving ? "Menyimpan…" : "Simpan mata kuliah"}
              </button>
            </>
          }
        >
          {msg && (
            <div className={`alert alert-${msg.type}`} role="status" style={{ marginTop: 0, marginBottom: 14 }}>
              {msg.text}
            </div>
          )}
          <form id="course-create-form" onSubmit={create} className="course-form">
            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  1
                </span>
                <div>
                  <h3 className="course-form-section-title">Informasi mata kuliah</h3>
                  <p className="course-form-section-note">
                    Kode, nama, bobot SKS, program studi, dan deskripsi singkat.
                  </p>
                </div>
              </div>
              <div className="course-form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="course-create-kode">
                    Kode
                  </label>
                  <input
                    id="course-create-kode"
                    data-autofocus
                    className="input"
                    placeholder="IF2101"
                    value={form.kode}
                    onChange={(e) => setForm({ ...form, kode: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="course-create-nama">
                    Nama mata kuliah
                  </label>
                  <input
                    id="course-create-nama"
                    className="input"
                    placeholder="Praktikum Basis Data"
                    value={form.nama}
                    onChange={(e) => setForm({ ...form, nama: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="course-create-sks">
                    SKS
                  </label>
                  <input
                    id="course-create-sks"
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
                  <label className="field-label" htmlFor="course-create-semester">
                    Semester kurikulum
                  </label>
                  <input
                    id="course-create-semester"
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
                  <label className="field-label" htmlFor="course-create-prodi">
                    Program studi
                  </label>
                  <select
                    id="course-create-prodi"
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
                <div className="field">
                  <label className="field-label" htmlFor="course-create-deskripsi">
                    Deskripsi singkat
                  </label>
                  <input
                    id="course-create-deskripsi"
                    className="input"
                    placeholder="Topik praktikum dan catatan pelaksanaan"
                    value={form.deskripsi}
                    onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                  />
                </div>
              </div>
            </section>

            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  2
                </span>
                <div>
                  <h3 className="course-form-section-title">Tim pengajar</h3>
                  <p className="course-form-section-note">
                    Dosen dan asisten berupa data teks; instruktur dipilih dari akun pengguna.
                  </p>
                </div>
              </div>
              <TeamFields
                team={teamFrom(form)}
                users={users}
                dosenList={dosenList}
                onChange={(patch) => setForm({ ...form, ...patch })}
                onUsersChange={(next) => setUsers(next)}
              />
            </section>

            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  3
                </span>
                <div>
                  <h3 className="course-form-section-title">Kelas &amp; jadwal praktikum</h3>
                  <p className="course-form-section-note">
                    Satu kelas berisi satu sesi praktikum rutin pada lab dan jam tertentu.
                  </p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addKelasRow}>
                  <Icon name="plus" size={14} /> Tambah kelas
                </button>
              </div>
              <div className="course-kelas-list">
                {formKelas.map((row, index) => (
                  <div className="course-kelas-row" key={index}>
                    <div className="course-kelas-head">
                      <span className="course-form-index">Kelas {index + 1}</span>
                      {formKelas.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setFormKelas((rows) => rows.filter((_, i) => i !== index))}
                        >
                          <Icon name="trash" size={13} /> Hapus kelas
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
            </section>
          </form>
        </Modal>
      )}

      {/* ================= KELAS EDITOR MODAL ================= */}
      {kelasEditor && canManage && (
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
          {msg && (
            <div className={`alert alert-${msg.type}`} role="status" style={{ marginTop: 0, marginBottom: 14 }}>
              {msg.text}
            </div>
          )}
          <form id="kelas-edit-form" onSubmit={saveKelas}>
            <div className="course-kelas-row">
              <KelasFields
                value={kelasForm}
                labs={labs}
                idPrefix="kelas-edit"
                onChange={(patch) => setKelasForm({ ...kelasForm, ...patch })}
              />
            </div>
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
          {canManage && courses.length === 0 && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={14} /> Tambah Mata Kuliah
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="course-grid" style={{ marginTop: 16 }}>
            {visible.map((course, idx) => {
              const asistenCount = (course.asisten || []).length;
              const dosenNama = course.dosenNama || "Belum ditentukan";
              const instrukturNama = course.instruktur?.nama || "Belum ditentukan";
              const isAktif = course.status === "AKTIF";
              const kelasCount = (course.kelas?.length || 0);
              const labLabels = Array.from(
                new Set(
                  (course.kelas || [])
                    .map((k: any) => k.lab?.lokasi || k.lab?.nama || k.lab?.kode)
                    .filter(Boolean),
                ),
              );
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
                        {canManage && (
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
                      {labLabels.length > 0 ? ` · Lab: ${labLabels.join(", ")}` : ""}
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
          subtitle={`${detailCourse.sks} SKS · Semester ${detailCourse.semester}`}
          size="xl"
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setDetailCourse(null)}>
              Tutup
            </button>
          }
          headerRight={
            canManage && (
              <button
                type="button"
                className="btn btn-secondary btn-sm mk-edit-btn"
                onClick={() => openEdit(detailCourse)}
                aria-label="Edit data mata kuliah"
              >
                <Icon name="edit" size={13} />
                <span>Edit</span>
              </button>
            )
          }
        >
          <div className="mk-detail">
            <div className="mk-overview">
              <div className="mk-overview-item">
                <span className="mk-overview-icon" aria-hidden="true">
                  <Icon name="network" size={16} />
                </span>
                <div className="mk-overview-copy">
                  <div className="mk-overview-label">Program studi</div>
                  <div className="mk-overview-value">
                    {detailCourse.prodi
                      ? `${detailCourse.prodi.kode} - ${detailCourse.prodi.nama}`
                      : "Belum diatur"}
                  </div>
                </div>
              </div>
              {detailCourse.deskripsi && (
                <div className="mk-overview-item">
                  <span className="mk-overview-icon" aria-hidden="true">
                    <Icon name="book" size={16} />
                  </span>
                  <div className="mk-overview-copy">
                    <div className="mk-overview-label">Deskripsi</div>
                    <p className="mk-overview-text">{detailCourse.deskripsi}</p>
                  </div>
                </div>
              )}
            </div>

            <section className="mk-section">
              <div className="mk-section-head">
                <span className="mk-section-icon" aria-hidden="true">
                  <Icon name="staff" size={15} />
                </span>
                <div className="mk-section-heading">
                  <h3 className="mk-section-title">Tim pengajar</h3>
                  <p className="mk-section-note">Dosen pengampu, instruktur, dan asisten dosen.</p>
                </div>
              </div>
              <div className="mk-section-body">
                <div className="mk-team-grid">
                  <div className="mk-team-card">
                    <div
                      className="mk-team-avatar petrol"
                      aria-label={`Dosen: ${detailCourse.dosenNama || "Belum ditentukan"}`}
                    >
                      {initials(detailCourse.dosenNama)}
                    </div>
                    <div className="mk-team-info">
                      <div className="mk-team-label">Dosen pengampu</div>
                      <div className="mk-team-value">{detailCourse.dosenNama || "Belum ditentukan"}</div>
                    </div>
                  </div>
                  <div className="mk-team-card">
                    <div
                      className="mk-team-avatar signal"
                      aria-label={`Instruktur: ${detailCourse.instruktur?.nama || "Belum ditentukan"}`}
                    >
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
                        <span key={a.nama} className="mk-chip">
                          {a.nama}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {!detailCourse.dosenNama &&
                  !detailCourse.instruktur?.nama &&
                  (detailCourse.asisten || []).length === 0 && (
                    <div className="mk-empty-team">
                      <span className="mk-empty-team-icon" aria-hidden="true">
                        <Icon name="alert" size={13} />
                      </span>
                      Belum ada tim pengajar yang ditentukan.
                    </div>
                  )}
              </div>
            </section>

            <section className="mk-section">
              <div className="mk-section-head">
                <span className="mk-section-icon" aria-hidden="true">
                  <Icon name="calendar" size={15} />
                </span>
                <div className="mk-section-heading">
                  <h3 className="mk-section-title">Kelas &amp; jadwal</h3>
                  <p className="mk-section-note">
                    Satu kelas berisi satu sesi praktikum rutin pada lab dan jam tertentu.
                  </p>
                </div>
                {canManage && (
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
                      <Icon name="calendar" size={20} />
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
                            <span>
                              {HARI[kelas.hari]} · {kelas.jamMulai}–{kelas.jamSelesai}
                            </span>
                            <span className="mk-divider">·</span>
                            <span>{labRoom(kelas.lab?.nama, kelas.lab?.lokasi) || "Lab"}</span>
                            <span className="mk-divider">·</span>
                            <span>{kelas.semester}</span>
                          </div>
                        </div>
                        <div className="mk-kelas-range">
                          <Icon name="calendar" size={13} />
                          <span>
                            {new Date(kelas.tanggalMulai).toLocaleDateString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}{" "}
                            –{" "}
                            {new Date(kelas.tanggalSelesai).toLocaleDateString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                        {canManage && (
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
            </section>
          </div>

        </Modal>
      )}
      {editCourse && canManage && (
        <Modal
          open
          onClose={() => setEditCourse(null)}
          title="Edit data mata kuliah"
          eyebrow={`${editCourse.kode} · ${editCourse.status === "AKTIF" ? "Aktif" : "Nonaktif"}`}
          subtitle="Perbarui informasi mata kuliah, status, dan tim pengajarnya."
          size="xl"
          footer={
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm course-form-delete"
                disabled={saving}
                onClick={() => {
                  if (editCourse) void remove(editCourse);
                }}
              >
                <Icon name="trash" size={13} /> Hapus
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setEditCourse(null)}>
                Batal
              </button>
              <button className="btn" type="submit" form="course-edit-form" disabled={saving}>
                <Icon name="check" size={16} /> {saving ? "Menyimpan…" : "Simpan perubahan"}
              </button>
            </>
          }
        >
          {msg && (
            <div className={`alert alert-${msg.type}`} role="status" style={{ marginTop: 0, marginBottom: 14 }}>
              {msg.text}
            </div>
          )}
          <form id="course-edit-form" onSubmit={saveEdit} className="course-form">
            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  1
                </span>
                <div>
                  <h3 className="course-form-section-title">Informasi mata kuliah</h3>
                  <p className="course-form-section-note">
                    Kode, nama, program studi, bobot, dan status aktif mata kuliah.
                  </p>
                </div>
              </div>
              <div className="course-form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="edit-kode">
                    Kode
                  </label>
                  <input
                    id="edit-kode"
                    data-autofocus
                    className="input"
                    value={editForm.kode}
                    onChange={(e) => setEditForm({ ...editForm, kode: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="edit-nama">
                    Nama mata kuliah
                  </label>
                  <input
                    id="edit-nama"
                    className="input"
                    value={editForm.nama}
                    onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="edit-prodi">
                    Program studi
                  </label>
                  <select
                    id="edit-prodi"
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
                  <label className="field-label" htmlFor="edit-status">
                    Status
                  </label>
                  <select
                    id="edit-status"
                    className="input"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    <option value="AKTIF">Aktif</option>
                    <option value="NONAKTIF">Nonaktif</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="edit-sks">
                    SKS
                  </label>
                  <input
                    id="edit-sks"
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
                  <label className="field-label" htmlFor="edit-semester">
                    Semester kurikulum
                  </label>
                  <input
                    id="edit-semester"
                    className="input"
                    type="number"
                    min={1}
                    max={14}
                    value={editForm.semester}
                    onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                    required
                  />
                </div>
                <div className="field course-form-span-2">
                  <label className="field-label" htmlFor="edit-deskripsi">
                    Deskripsi singkat
                  </label>
                  <input
                    id="edit-deskripsi"
                    className="input"
                    value={editForm.deskripsi}
                    onChange={(e) => setEditForm({ ...editForm, deskripsi: e.target.value })}
                  />
                </div>
              </div>
            </section>

            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  2
                </span>
                <div>
                  <h3 className="course-form-section-title">Tim pengajar</h3>
                  <p className="course-form-section-note">
                    Dosen dan asisten berupa data teks; instruktur dipilih dari akun pengguna.
                  </p>
                </div>
              </div>
              <TeamFields
                team={teamFrom(editForm)}
                users={users}
                dosenList={dosenList}
                onChange={(patch) => setEditForm({ ...editForm, ...patch })}
                onUsersChange={(next) => setUsers(next)}
              />
            </section>

            <section className="course-form-section">
              <div className="course-form-section-head">
                <span className="course-form-step" aria-hidden="true">
                  3
                </span>
                <div>
                  <h3 className="course-form-section-title">Kelas &amp; jadwal praktikum</h3>
                  <p className="course-form-section-note">
                    Ubah lab, hari, jam, dan rentang tanggal setiap kelas. Tambah kelas baru jika
                    diperlukan.
                  </p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={addEditKelasRow}
                  >
                    <Icon name="plus" size={13} /> Tambah kelas
                  </button>
                )}
              </div>
              <div className="course-kelas-list">
                {editKelasRows.map((row, index) => (
                  <div
                    className="course-kelas-row"
                    key={row.id ?? `new-edit-${index}`}
                  >
                    <div className="course-kelas-head">
                      <span className="course-form-index">
                        Kelas {row.form.nama}
                      </span>
                      {row.id && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => removeEditKelasRow(index)}
                        >
                          <Icon name="trash" size={13} /> Hapus
                        </button>
                      )}
                    </div>
                    <KelasFields
                      value={row.form}
                      labs={labs}
                      idPrefix={`edit-course-${index}`}
                      onChange={(patch) => updateEditKelasForm(index, patch)}
                    />
                    <div className="course-kelas-save">
                      <button
                        type="button"
                        className="btn"
                        disabled={saving}
                        onClick={() => saveEditKelas(index)}
                      >
                        {saving
                          ? "Menyimpan…"
                          : row.id
                            ? "Simpan kelas"
                            : "Simpan kelas baru"}
                      </button>
                    </div>
                  </div>
                ))}
                {editKelasRows.length === 0 && (
                  <p className="field-hint">Belum ada kelas. Tambahkan kelas pertama.</p>
                )}
              </div>
            </section>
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

function splitNames(value: string): string[] {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function TeamFields({
  team,
  users,
  dosenList,
  onChange,
  onUsersChange,
}: {
  team: Team;
  users: any[];
  dosenList: any[];
  onChange: (patch: Partial<Team>) => void;
  onUsersChange: (next: any[]) => void;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const instruktur = users.filter((u) => u.role === "INSTRUKTUR");

  // Pisahkan dosen berdasarkan jenis agar dosen pengampu tidak muncul di dropdown asisten dan sebaliknya
  const dosenPengampu = dosenList.filter((d) => d.jenis === "PENGAMPU");
  const dosenAsisten = dosenList.filter((d) => d.jenis === "ASISTEN");

  async function addPersonel() {
    if (!nama.trim() || !email.trim()) {
      setError("Nama dan email instruktur wajib diisi.");
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const user = await api<any>("/courses/personel", {
        method: "POST",
        body: { nama: nama.trim(), email: email.trim(), tipe: "INSTRUKTUR" },
      });
      onUsersChange([user, ...users]);
      onChange({ instrukturId: user.id });
      setNama("");
      setEmail("");
      setOpen(false);
      setNote(`${user.nama} ditambahkan sebagai akun instruktur dengan kata sandi awal Labops123.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Opsi dosen pengampu: tetap tampilkan nama lama walau belum ada di data master
  // agar nilai yang sudah tersimpan tidak tampak kosong saat mengedit.
  const pengampuOptions =
    team.dosenNama && !dosenPengampu.some((d) => String(d.nama || "").trim() === team.dosenNama.trim())
      ? [{ id: `current-pengampu-${team.dosenNama}`, nama: team.dosenNama }, ...dosenPengampu]
      : dosenPengampu;

  // Asisten ditampilkan langsung dari teks yang tersimpan pada mata kuliah,
  // sehingga nama lama tetap terdeteksi meski belum ada di data master.
  const selectedAsistenNames = splitNames(team.asistenNama);

  const handleAsistenChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nama = e.target.value;
    if (!nama || selectedAsistenNames.includes(nama)) {
      e.target.value = "";
      return;
    }
    onChange({ asistenNama: [...selectedAsistenNames, nama].join(", ") });
    // Reset select ke kosong agar opsi sama dapat dipilih lagi
    e.target.value = "";
  };

  const removeAsisten = (nama: string) => {
    onChange({ asistenNama: selectedAsistenNames.filter((n) => n !== nama).join(", ") });
  };

  return (
    <div className="team-fields">
      <div className="course-form-grid">
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-dosen`}>
            Dosen pengampu
          </label>
          <select
            id={`${uid}-dosen`}
            className="input"
            value={team.dosenNama}
            onChange={(e) => onChange({ dosenNama: e.target.value })}
          >
            <option value="">Pilih dosen pengampu</option>
            {pengampuOptions.map((d) => (
              <option key={d.id} value={String(d.nama).trim()}>
                {d.nama}
              </option>
            ))}
          </select>
          <span className="field-hint">Data teks (nama dosen), bukan akun pengguna.</span>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-instruktur`}>
            Instruktur
          </label>
          <select
            id={`${uid}-instruktur`}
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
        <div className="field course-form-span-2">
          <label className="field-label" htmlFor={`${uid}-asisten`}>
            Asisten dosen
          </label>
          <div className="asisten-chips">
            {selectedAsistenNames.map((nama) => (
              <span key={nama} className="chip chip-removable">
                {nama}
                <button
                  type="button"
                  className="chip-remove"
                  onClick={() => removeAsisten(nama)}
                  aria-label={`Hapus asisten ${nama}`}
                >
                  ×
                </button>
              </span>
            ))}
            {selectedAsistenNames.length > 0 && (
              <span className="chip chip-info">
                {selectedAsistenNames.length} dipilih
              </span>
            )}
          </div>
          <select
            id={`${uid}-asisten`}
            className="input"
            value=""
            onChange={handleAsistenChange}
          >
            <option value="">Pilih asisten dosen</option>
            {dosenAsisten
              .filter((d) => !selectedAsistenNames.includes(d.nama))
              .map((d) => (
                <option key={d.id} value={d.nama}>
                  {d.nama}
                </option>
              ))}
          </select>
          <span className="field-hint">
            Pilih dosen dari daftar sebagai asisten. Nama akan otomatis terisi saat rekrutmen diterima.
          </span>
        </div>
      </div>

      <div className="course-personel">
        <div className="course-personel-head">
          <div>
            <p className="course-personel-title">Instruktur belum terdaftar?</p>
            <p className="course-personel-note">
              Buat akun instruktur baru langsung dari sini tanpa meninggalkan form.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={open}
            onClick={() => {
              setOpen((v) => !v);
              setError(null);
            }}
          >
            <Icon name={open ? "close" : "plus"} size={14} /> {open ? "Tutup" : "Tambah instruktur baru"}
          </button>
        </div>

        {open && (
          <div className="course-personel-panel">
            <div className="course-form-grid">
              <div className="field">
                <label className="field-label" htmlFor={`${uid}-personel-nama`}>
                  Nama
                </label>
                <input
                  id={`${uid}-personel-nama`}
                  className="input"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor={`${uid}-personel-email`}>
                  Email
                </label>
                <input
                  id={`${uid}-personel-email`}
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            <p className="field-hint">
              Akun dibuat dengan peran INSTRUKTUR dan kata sandi awal <strong>Labops123</strong>.
            </p>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <div className="course-personel-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
              >
                Batal
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={addPersonel} disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan instruktur"}
              </button>
            </div>
          </div>
        )}

        {note && !open && (
          <p className="course-personel-note course-personel-success" role="status">
            <Icon name="check" size={14} /> {note}
          </p>
        )}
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
  );
}
