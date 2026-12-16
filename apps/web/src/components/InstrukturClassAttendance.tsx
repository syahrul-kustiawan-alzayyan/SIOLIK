"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { RoleBadge } from "@/components/RoleBadge";
import { SessionQrModal, type SessionQrData } from "@/components/SessionQrModal";
import { Modal, useConfirm } from "@/components/Modal";
import { sortPengajar } from "@/lib/sort-pengajar";
import { cleanText, formatTanggal, initials } from "@/lib/format";
import QRCode from "qrcode";

const STATUS_OPTIONS = [
  { value: "HADIR", label: "Hadir" },
  { value: "TIDAK_HADIR", label: "Tidak hadir" },
];

const HARI_NAMA = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Ringkasan hari dari tanggal berformat YYYY-MM-DD (zona lokal). */
function dayNameFromDate(dateStr: string) {
  if (!dateStr) return "-";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "-";
  return HARI_NAMA[d.getDay()];
}

type CourseOption = {
  id: string;
  kode: string;
  nama: string;
  kelas: string[];
  jadwalHariIni: Array<{
    kelas: string;
    jamMulai: string;
    jamSelesai: string;
    labKode: string | null;
  }>;
  asistenCount: number;
  team: Array<{
    id: string;
    nama: string;
    email: string;
    peran: "INSTRUKTUR" | "ASISTEN_DOSEN";
  }>;
};

type SessionItem = {
  key: string;
  sesiId: string;
  mataKuliahId: string | null;
  mataKuliah: string;
  kelas: string;
  labKode: string | null;
  jamMulai: string;
  jamSelesai: string;
  tanggal: string | null;
  pertemuanKe: number | null;
  materi: string | null;
  total: number;
  hadir: number;
  validated: number;
  canEdit?: boolean;
  members: Array<{
    id: string;
    attendanceId: string;
    nama: string;
    peran?: "INSTRUKTUR" | "ASISTEN_DOSEN" | null;
    status: string;
    validated: boolean;
  }>;
};

function dateParts(dateStr: string | null) {
  if (!dateStr) return { day: "-", month: "" };
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { day: "-", month: "" };
  return {
    day: d.toLocaleDateString("id-ID", { day: "2-digit" }),
    month: d.toLocaleDateString("id-ID", { month: "short" }),
  };
}

/**
 * Halaman kerja satu kelas absensi: ringkasan kehadiran, tombol menuju
 * halaman pembuatan sesi, dan riwayat pertemuan yang sudah tercatat.
 */
export default function InstrukturClassAttendance({
  courseId,
  kelas,
}: {
  courseId: string;
  kelas: string;
}) {
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [history, setHistory] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [editing, setEditing] = useState<SessionItem | null>(null);
  const [editStatus, setEditStatus] = useState<Record<string, string>>({});
  const [editMateri, setEditMateri] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [qrLoadingKey, setQrLoadingKey] = useState<string | null>(null);
  const [qrData, setQrData] = useState<SessionQrData | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  // Modal ajukan jadwal tambahan (kelas & mata kuliah terisi otomatis).
  const [jtOpen, setJtOpen] = useState(false);
  const [jtLabs, setJtLabs] = useState<any[]>([]);
  const [jtSaving, setJtSaving] = useState(false);
  const [jtForm, setJtForm] = useState({
    labId: "",
    jamMulai: "08:00",
    jamSelesai: "10:00",
    tanggal: "",
    pertemuanKe: "",
    keterangan: "",
  });
  const { confirm, dialog: confirmDialog } = useConfirm();
  const deepLinkDone = useRef(false);

  const baseHref = `/attendance/class/${courseId}/${encodeURIComponent(kelas)}`;
  const course = courses.find((c) => c.id === courseId) ?? null;
  const canCreate =
    me?.role === "INSTRUKTUR" ||
    me?.role === "ADMIN_SYSTEM" ||
    !!me?.subRoles?.includes("INSTRUKTUR");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, cs] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<CourseOption[]>("/attendance/instruktur/courses"),
      ]);
      setMe(m.user);
      setCourses(cs);
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const per = withPeriode({ limit: "500" });
      const url =
        "/attendance/instruktur/sessions" +
        (Object.keys(per).length
          ? "?" + new URLSearchParams(per as Record<string, string>).toString()
          : "");
      setHistory(await api<SessionItem[]>(url));
    } catch {
      /* riwayat bersifat pelengkap */
    } finally {
      setHistoryLoading(false);
    }
  }, [getSelectedPeriodeId()]);

  useEffect(() => {
    load();
    loadHistory();
  }, [load, loadHistory]);

  useEffect(() => {
    const handler = () => loadHistory();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [loadHistory]);

  useEffect(() => {
    // Halaman ini hanya untuk instruktur/asisten. Peran lain diarahkan keluar.
    if (me && !["INSTRUKTUR", "ASISTEN_DOSEN"].includes(me?.role)) {
      setError("Halaman ini hanya dapat diakses instruktur atau asisten dosen.");
    }
  }, [me]);

  const classHistory = useMemo(() => {
    if (!course) return [];
    return history.filter(
      (h) =>
        h.kelas === kelas &&
        (h.mataKuliahId === course.id ||
          (!h.mataKuliahId && h.mataKuliah === course.nama)),
    );
  }, [history, course, kelas]);

  const teamMembers = useMemo(() => {
    if (!course) return [];
    const map = new Map<string, CourseOption["team"][number]>();
    for (const t of course.team) map.set(t.id, t);
    if (me?.id && canCreate && !map.has(me.id)) {
      map.set(me.id, {
        id: me.id,
        nama: me.nama,
        email: me.email,
        peran: "INSTRUKTUR",
      });
    }
    return sortPengajar([...map.values()]);
  }, [course, me, canCreate]);

  const historyTotalPages = Math.max(
    1,
    Math.ceil(classHistory.length / historyPageSize),
  );
  const currentHistoryPage = Math.min(historyPage, historyTotalPages);
  const visibleClassHistory = useMemo(
    () =>
      classHistory.slice(
        (currentHistoryPage - 1) * historyPageSize,
        currentHistoryPage * historyPageSize,
      ),
    [classHistory, currentHistoryPage, historyPageSize],
  );

  useEffect(() => {
    setHistoryPage(1);
  }, [courseId, kelas]);

  useEffect(() => {
    if (historyPage > historyTotalPages) setHistoryPage(historyTotalPages);
  }, [historyPage, historyTotalPages]);

  const nextPertemuan = useMemo(() => {
    const max = classHistory.reduce(
      (acc, h) => Math.max(acc, h.pertemuanKe ?? 0),
      0,
    );
    return max + 1;
  }, [classHistory]);

  // Pesan singkat setelah kembali dari halaman pembuatan sesi.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("validated") === "1") {
      setMsg({
        type: "success",
        text: "Sesi absensi sudah divalidasi KM dan terkunci. Catatannya tersimpan di riwayat kelas.",
      });
      window.history.replaceState({}, "", baseHref);
    } else if (params.get("created") === "1") {
      setMsg({
        type: "success",
        text: "Sesi absensi tersimpan. QR sesi masih dapat ditampilkan dari riwayat di bawah.",
      });
      window.history.replaceState({}, "", baseHref);
    }
  }, [baseHref]);

  // Tautan Edit/QR dari dasbor membuka halaman ini dengan query.
  useEffect(() => {
    if (deepLinkDone.current || historyLoading || !course) return;
    const params = new URLSearchParams(window.location.search);
    const editSesi = params.get("editSesi");
    const qrSesi = params.get("qrSesi");
    const sesiId = editSesi || qrSesi;
    if (!sesiId) {
      deepLinkDone.current = true;
      return;
    }
    const target = classHistory.find((h) => h.sesiId === sesiId);
    if (!target) {
      deepLinkDone.current = true;
      return;
    }
    deepLinkDone.current = true;
    if (editSesi) {
      startEdit(target);
    } else {
      void showSessionQr(target);
    }
    window.history.replaceState({}, "", baseHref);
  }, [historyLoading, classHistory, course, baseHref]);

  async function showSessionQr(session: SessionItem) {
    setQrLoadingKey(session.key);
    setMsg(null);
    try {
      const data = await api<SessionQrData>(`/attendance/instruktur/sessions/${session.sesiId}/qr`, {
        method: "POST",
        body: { tanggal: session.tanggal, pertemuanKe: session.pertemuanKe },
      });
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
      const validateUrl = `${baseUrl}/attendance/validate?token=${encodeURIComponent(data.qrToken)}`;
      const dataUrl = await QRCode.toDataURL(validateUrl, {
        width: 320,
        margin: 2,
        color: { dark: "#071F4D", light: "#ffffff" },
      });
      setQrData(data);
      setQrDataUrl(dataUrl);
      setQrOpen(true);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setQrLoadingKey(null);
    }
  }

  function startEdit(session: SessionItem) {
    setEditing(session);
    setEditMateri(cleanText(session.materi));
    setEditStatus(
      Object.fromEntries(session.members.map((m) => [m.attendanceId, m.status])),
    );
    setMsg(null);
  }

  function cancelEdit() {
    setEditing(null);
    setEditStatus({});
    setEditMateri("");
  }

  async function saveEdit() {
    if (!editing) return;
    setEditSaving(true);
    setMsg(null);
    try {
      await api(`/attendance/instruktur/sessions/${editing.sesiId}`, {
        method: "PATCH",
        body: {
          tanggal: editing.tanggal,
          pertemuanKe: editing.pertemuanKe,
          materi: editMateri.trim() || null,
          records: editing.members.map((m) => ({
            id: m.attendanceId,
            status: editStatus[m.attendanceId] || m.status,
          })),
        },
      });
      setMsg({
        type: "success",
        text: "Data absensi diperbarui. Perubahan masih dapat dilakukan sampai KM memvalidasi.",
      });
      cancelEdit();
      await loadHistory();
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setEditSaving(false);
    }
  }

  /** Buka modal ajukan jadwal tambahan dengan kelas/mata kuliah terisi otomatis. */
  async function openJadwalTambahan() {
    setMsg(null);
    setJtForm({
      labId: "",
      jamMulai: "08:00",
      jamSelesai: "10:00",
      tanggal: "",
      pertemuanKe: "",
      keterangan: "",
    });
    setJtOpen(true);
    try {
      const labs = await api<any[]>("/labs");
      setJtLabs(labs);
      // Isi awal lab dan jam dari jadwal kelas hari ini bila ada.
      const sched = course?.jadwalHariIni.find((j) => j.kelas === kelas);
      const lab = sched?.labKode ? labs.find((l) => l.kode === sched.labKode) : undefined;
      setJtForm({
        labId: lab?.id ?? "",
        jamMulai: sched?.jamMulai ?? "08:00",
        jamSelesai: sched?.jamSelesai ?? "10:00",
        tanggal: "",
        pertemuanKe: String(nextPertemuan),
        keterangan: "",
      });
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    }
  }

  async function submitJadwalTambahan(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    if (!jtForm.tanggal) {
      setMsg({ type: "danger", text: "Tanggal pelaksanaan wajib diisi." });
      return;
    }
    if (!jtForm.pertemuanKe) {
      setMsg({ type: "danger", text: "Pertemuan ke wajib diisi." });
      return;
    }
    setJtSaving(true);
    setMsg(null);
    try {
      await api(`/jadwal-tambahan?${new URLSearchParams(withPeriode({}) as Record<string, string>).toString()}`, {
        method: "POST",
        body: {
          mataKuliah: course.nama,
          mataKuliahId: course.id,
          kelas,
          labId: jtForm.labId,
          jamMulai: jtForm.jamMulai,
          jamSelesai: jtForm.jamSelesai,
          tanggal: jtForm.tanggal,
          pertemuanKe: Number(jtForm.pertemuanKe),
          keterangan: jtForm.keterangan.trim(),
        },
      });
      setJtOpen(false);
      setMsg({
        type: "success",
        text: "Ajukan jadwal tambahan terkirim. Koordinator akan meninjaunya.",
      });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setJtSaving(false);
    }
  }

  async function deleteSession(session: SessionItem) {
    const ok = await confirm({
      title: "Hapus sesi absensi?",
      message: `Hapus semua catatan absensi pertemuan ${session.pertemuanKe ?? "-"} (${formatTanggal(
        session.tanggal || "",
      )}) untuk kelas ${session.kelas}?`,
      detail:
        "Tindakan tidak dapat dibatalkan. Hanya sesi yang belum divalidasi KM yang dapat dihapus.",
      confirmLabel: "Hapus",
      cancelLabel: "Batal",
      tone: "danger",
    });
    if (!ok) return;
    setDeletingKey(session.key);
    setMsg(null);
    try {
      const params = new URLSearchParams();
      if (session.tanggal) params.set("tanggal", session.tanggal);
      if (session.pertemuanKe != null) params.set("pertemuanKe", String(session.pertemuanKe));
      await api(`/attendance/instruktur/sessions/${session.sesiId}?${params.toString()}`, {
        method: "DELETE",
      });
      setMsg({
        type: "success",
        text: "Sesi absensi dihapus. Catatan absensi untuk pertemuan ini telah dibersihkan.",
      });
      await loadHistory();
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message || "Gagal menghapus sesi absensi." });
    } finally {
      setDeletingKey(null);
    }
  }

  if (loading) {
    return (
      <div className="instruktur-attendance">
        <div className="class-page-skeleton">
          <div className="skeleton" style={{ height: 150, borderRadius: 14 }} />
          <div className="skeleton" style={{ height: 88, borderRadius: 14 }} />
          <div className="skeleton" style={{ height: 340, borderRadius: 14 }} />
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="instruktur-attendance">
        <div className="empty" style={{ padding: 48, textAlign: "center" }}>
          <Icon name="book" size={24} />
          <p className="empty-title">Kelas tidak ditemukan</p>
          <p className="empty-text">
            Kelas ini tidak termasuk mata kuliah yang Anda ampu pada periode aktif.
          </p>
          <Link href="/attendance" className="btn btn-secondary" style={{ marginTop: 14 }}>
            <Icon name="chevron" size={14} /> Kembali ke daftar kelas
          </Link>
        </div>
      </div>
    );
  }

  const todaySchedule = course.jadwalHariIni.find((j) => j.kelas === kelas);
  const totalHadir = classHistory.reduce((sum, h) => sum + h.hadir, 0);
  const totalCatatan = classHistory.reduce((sum, h) => sum + h.total, 0);
  const waiting = classHistory.filter((h) => h.total > h.validated).length;

  return (
    <div className="instruktur-attendance class-page">
      <nav className="class-breadcrumb" aria-label="Breadcrumb">
        <Link href="/attendance">Absensi Instruktur</Link>
        <Icon name="chevron" size={12} />
        <span>Kelas {kelas}</span>
      </nav>

      <section className="class-hero">
        <div className="class-hero-letter" aria-hidden="true">
          {kelas}
        </div>
        <div className="class-hero-main">
          <span className="class-hero-code">{cleanText(course.kode)}</span>
          <h1 className="page-title">{cleanText(course.nama)}</h1>
          <p className="page-subtitle">
            Kelas {kelas} · {course.team.length} anggota tim pengajar
            {course.asistenCount > 0 ? ` · ${course.asistenCount} asisten dosen` : ""}
          </p>
          <div className="class-hero-meta">
            {todaySchedule ? (
              <span className="class-hero-chip is-live">
                <span className="class-card-live" />
                Hari ini {todaySchedule.jamMulai}-{todaySchedule.jamSelesai}
                {todaySchedule.labKode ? ` · ${todaySchedule.labKode}` : ""}
              </span>
            ) : (
              <span className="class-hero-chip">
                <Icon name="calendar" size={13} /> Tidak ada jadwal hari ini
              </span>
            )}
            <span className="class-hero-chip">
              <Icon name="clock" size={13} /> Periode aktif
            </span>
          </div>
        </div>
        <Link href="/attendance" className="btn btn-secondary btn-sm class-hero-back">
          <Icon name="chevron" size={13} /> Daftar kelas
        </Link>
      </section>

      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="class-stat-strip">
        <div className="class-stat">
          <span className="class-stat-label">Sesi kelas</span>
          <strong className="class-stat-value">{classHistory.length}</strong>
          <span className="class-stat-note">Pertemuan tercatat</span>
        </div>
        <div className="class-stat">
          <span className="class-stat-label">Kehadiran tim</span>
          <strong className="class-stat-value">
            {totalHadir}
            <span className="class-stat-fraction">/{totalCatatan}</span>
          </strong>
          <span className="class-stat-note">Hadir dari total catatan</span>
        </div>
        <div className="class-stat">
          <span className="class-stat-label">Menunggu validasi</span>
          <strong className="class-stat-value">{waiting}</strong>
          <span className="class-stat-note">Masih dapat dikoreksi</span>
        </div>
        <div className="class-stat">
          <span className="class-stat-label">Anggota tim</span>
          <strong className="class-stat-value">{teamMembers.length}</strong>
          <span className="class-stat-note">Instruktur dan asisten</span>
        </div>
      </div>

      <div className="split-narrow class-workspace">
        <div className="card class-form-card class-session-cta">
          <div className="card-head">
            <div>
              <h2 className="card-title">Buat sesi absensi</h2>
              <p className="card-note">
                Sesi dibuat di halaman terpisah agar QR mudah ditampilkan ke KM kelas.
              </p>
            </div>
          </div>

          <div className="class-session-cta-body">
            <span className="class-session-cta-icon" aria-hidden="true">
              <Icon name="qr" size={22} />
            </span>
            <div>
              <strong>Pertemuan {nextPertemuan}</strong>
              <p className="class-session-cta-note">
                Catat kehadiran {teamMembers.length} anggota tim, lalu tampilkan QR
                dalam dialog. Halaman kembali otomatis setelah KM memvalidasi.
              </p>
            </div>
          </div>

          <div className="class-session-cta-team">
            {teamMembers.map((m) => (
              <span key={m.id} className="class-team-chip">
                <span className="team-avatar" aria-hidden="true">
                  {initials(m.nama)}
                </span>
                <span className="class-team-chip-name">{m.nama.split(" ")[0]}</span>
                <RoleBadge peran={m.peran} />
              </span>
            ))}
          </div>

          {canCreate ? (
            <>
              <Link href={`${baseHref}/sesi`} className="btn btn-full class-generate">
                <Icon name="qr" size={15} /> Buat sesi absensi
              </Link>
              <button
                type="button"
                className="btn btn-full btn-secondary class-jadwal-tambahan-btn"
                onClick={openJadwalTambahan}
              >
                <Icon name="calendar" size={15} /> Ajukan jadwal tambahan
              </button>
            </>
          ) : (
            <div className="alert alert-warning class-form-warning">
              Hanya instruktur pengampu yang dapat membuat sesi absensi untuk kelas ini.
            </div>
          )}
        </div>

        <div className="card card-flush class-result-card">
          <div className="class-result-head">
            <div>
              <h2 className="card-title">Riwayat kelas</h2>
              <p className="card-note">
                {classHistory.length} sesi tercatat untuk kelas ini
              </p>
            </div>
          </div>

          {historyLoading ? (
            <div style={{ padding: 16 }}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="skeleton"
                  style={{ height: 88, marginBottom: 12, borderRadius: 10 }}
                />
              ))}
            </div>
          ) : classHistory.length === 0 ? (
            <div className="empty" style={{ padding: 34, textAlign: "center" }}>
              <Icon name="attendance" size={22} />
              <p className="empty-title">Belum ada sesi</p>
              <p className="empty-text">
                Sesi absensi untuk kelas ini akan muncul di sini.
              </p>
            </div>
          ) : (
            <div className="class-history-list">
              {visibleClassHistory.map((s) => {
                const fullyValidated = s.total > 0 && s.validated >= s.total;
                const partiallyValidated = s.validated > 0 && !fullyValidated;
                const canEdit = s.canEdit ?? s.validated === 0;
                const isEditing = editing?.key === s.key;
                const parts = dateParts(s.tanggal);
                return (
                  <article
                    key={s.key}
                    className={`class-session${isEditing ? " is-editing" : ""}`}
                  >
                    <div className="class-session-date">
                      <strong>{parts.day}</strong>
                      <span>{parts.month}</span>
                    </div>
                    <div className="class-session-body">
                      {isEditing ? (
                        <div className="class-session-editor">
                          <div className="class-session-editor-head">
                            <div>
                              <strong>Koreksi pertemuan {s.pertemuanKe ?? "-"}</strong>
                              <span>{formatTanggal(s.tanggal)}</span>
                            </div>
                            <span className="badge badge-warning">Menunggu KM</span>
                          </div>
                          <div className="field">
                            <label htmlFor={`edit-materi-${s.key}`}>Materi ajar</label>
                            <textarea
                              id={`edit-materi-${s.key}`}
                              className="input"
                              rows={2}
                              value={editMateri}
                              onChange={(e) => setEditMateri(e.target.value)}
                              placeholder="Materi yang dibahas pada pertemuan ini"
                            />
                          </div>
                          <div className="team-member-list">
                            {sortPengajar(s.members).map((m) => (
                              <div key={m.attendanceId} className="team-member-row">
                                <span className="team-avatar" aria-hidden="true">
                                  {initials(m.nama)}
                                </span>
                                <div className="team-member-info">
                                  <strong>{m.nama}</strong>
                                  <span>Status kehadiran</span>
                                </div>
                                <select
                                  className="input team-status-select"
                                  aria-label={`Status ${m.nama}`}
                                  value={editStatus[m.attendanceId] || m.status}
                                  onChange={(e) =>
                                    setEditStatus((prev) => ({
                                      ...prev,
                                      [m.attendanceId]: e.target.value,
                                    }))
                                  }
                                >
                                  {STATUS_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                          <div className="class-session-editor-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={cancelEdit}
                              disabled={editSaving}
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={saveEdit}
                              disabled={editSaving}
                            >
                              {editSaving ? "Menyimpan..." : "Simpan perubahan"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="class-session-head">
                            <div className="class-session-title">
                              <strong>Pertemuan {s.pertemuanKe ?? "-"}</strong>
                              <span>
                                {s.jamMulai}-{s.jamSelesai}
                                {s.labKode ? ` · ${s.labKode}` : ""}
                              </span>
                            </div>
                            <span
                              className={`badge ${
                                fullyValidated
                                  ? "badge-success"
                                  : partiallyValidated
                                    ? "badge-warning"
                                    : "badge-plain"
                              }`}
                            >
                              {fullyValidated
                                ? "Tervalidasi KM"
                                : partiallyValidated
                                  ? "Sebagian tervalidasi"
                                  : "Menunggu KM"}
                            </span>
                          </div>
                          <p className="class-session-materi">
                            {s.materi ? cleanText(s.materi) : "Materi belum diisi"}
                          </p>
                          <div className="class-session-members">
                            {sortPengajar(s.members).map((m) => (
                              <span
                                key={m.id}
                                className={`class-member ${
                                  m.status === "HADIR" ? "is-present" : "is-absent"
                                }`}
                                title={`${m.nama} · ${
                                  m.status === "HADIR" ? "Hadir" : "Tidak hadir"
                                }`}
                              >
                                <span className="class-member-dot" />
                                <span className="class-member-name">
                                  {m.nama.split(" ")[0]}
                                </span>
                                {m.peran && (
                                  <RoleBadge peran={m.peran} className="class-member-role" />
                                )}
                              </span>
                            ))}
                          </div>
                          <div className="class-session-footer">
                            <span className="class-session-count">
                              <Icon name="check" size={13} /> {s.hadir}/{s.total} hadir
                            </span>
                            {canEdit ? (
                              <div className="class-session-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => startEdit(s)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => showSessionQr(s)}
                                  disabled={qrLoadingKey === s.key}
                                >
                                  <Icon name="qr" size={13} />{" "}
                                  {qrLoadingKey === s.key ? "Memuat..." : "Tampilkan QR"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={deletingKey === s.key}
                                  onClick={() => deleteSession(s)}
                                >
                                  <Icon name="trash" size={13} />{" "}
                                  {deletingKey === s.key ? "Menghapus..." : "Hapus"}
                                </button>
                              </div>
                            ) : (
                              <span className="class-session-locked">
                                Hanya dapat dilihat
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {classHistory.length > historyPageSize && (
            <Pagination
              total={classHistory.length}
              page={currentHistoryPage}
              pageSize={historyPageSize}
              onChange={(nextPage, nextSize) => {
                setHistoryPage(nextPage);
                setHistoryPageSize(nextSize);
              }}
              className="class-history-pagination"
            />
          )}
        </div>
      </div>

      <SessionQrModal
        open={qrOpen}
        data={qrData}
        dataUrl={qrDataUrl}
        onClose={() => setQrOpen(false)}
        note="QR berlaku 15 menit. Tampilkan ulang dari riwayat selama sesi belum divalidasi KM."
      />

      {/* Modal ajukan jadwal tambahan: kelas & mata kuliah terisi otomatis dari halaman ini. */}
      <Modal
        open={jtOpen}
        onClose={() => setJtOpen(false)}
        eyebrow={
          course
            ? `${cleanText(course.kode)} · Kelas ${kelas}`
            : "Ajukan jadwal tambahan"
        }
        title="Ajukan jadwal tambahan"
        subtitle={
          course
            ? `${cleanText(course.nama)} · Kelas ${kelas}`
            : "Ajukan jadwal praktikum tambahan di luar jadwal rutin."
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setJtOpen(false)}
              disabled={jtSaving}
            >
              Batal
            </button>
            <button
              type="submit"
              form="jt-form"
              className="btn btn-primary"
              disabled={jtSaving}
            >
              {jtSaving ? "Mengirim..." : "Kirim ajukan"}
            </button>
          </>
        }
      >
        <form id="jt-form" onSubmit={submitJadwalTambahan} className="ui-modal-form">
          <div className="ui-modal-grid">
            <div className="ui-modal-field">
              <label className="ui-modal-label">Mata kuliah</label>
              <input className="ui-modal-input" value={course ? cleanText(course.nama) : ""} readOnly />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label">Kelas</label>
              <input className="ui-modal-input" value={kelas} readOnly />
            </div>
          </div>

          <div className="ui-modal-grid">
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="jt-lab-modal">
                Lab
              </label>
              <select
                id="jt-lab-modal"
                className="ui-modal-input"
                value={jtForm.labId}
                onChange={(e) => setJtForm({ ...jtForm, labId: e.target.value })}
                required
              >
                <option value="">Pilih lab</option>
                {jtLabs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.kode} - {l.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="ui-modal-field">
              <span className="ui-modal-label">Hari</span>
              <input
                className="ui-modal-input"
                value={dayNameFromDate(jtForm.tanggal)}
                readOnly
                title="Hari ditentukan otomatis dari tanggal"
              />
            </div>
          </div>

          <div className="ui-modal-grid">
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="jt-mulai-modal">
                Jam mulai
              </label>
              <input
                id="jt-mulai-modal"
                className="ui-modal-input"
                type="time"
                value={jtForm.jamMulai}
                onChange={(e) => setJtForm({ ...jtForm, jamMulai: e.target.value })}
                required
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="jt-selesai-modal">
                Jam selesai
              </label>
              <input
                id="jt-selesai-modal"
                className="ui-modal-input"
                type="time"
                value={jtForm.jamSelesai}
                onChange={(e) => setJtForm({ ...jtForm, jamSelesai: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="ui-modal-grid">
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="jt-tanggal-modal">
                Tanggal
              </label>
              <input
                id="jt-tanggal-modal"
                className="ui-modal-input"
                type="date"
                value={jtForm.tanggal}
                onChange={(e) => setJtForm({ ...jtForm, tanggal: e.target.value })}
                required
              />
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="jt-pertemuan-modal">
                Pertemuan ke
              </label>
              <input
                id="jt-pertemuan-modal"
                className="ui-modal-input"
                type="number"
                min={1}
                value={jtForm.pertemuanKe}
                onChange={(e) => setJtForm({ ...jtForm, pertemuanKe: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="ui-modal-field">
            <label className="ui-modal-label" htmlFor="jt-keterangan-modal">
              Keterangan / alasan
            </label>
            <textarea
              id="jt-keterangan-modal"
              className="ui-modal-input"
              rows={3}
              value={jtForm.keterangan}
              onChange={(e) => setJtForm({ ...jtForm, keterangan: e.target.value })}
              placeholder="Jelaskan mengapa membutuhkan jadwal tambahan ini"
              required
            />
          </div>

          <p className="ui-modal-hint">
            Jadwal tambahan bersifat <strong>sekali pakai</strong> (tidak berulang). Setelah
            disetujui koordinator, Anda dapat membuat absensi pada tanggal yang diajukan.
          </p>
        </form>
      </Modal>

      {confirmDialog}
    </div>
  );
}
