"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { RoleBadge } from "@/components/RoleBadge";
import { sortPengajar } from "@/lib/sort-pengajar";
import QRCode from "qrcode";

const STATUS_OPTIONS = [
  { value: "HADIR", label: "Hadir" },
  { value: "TIDAK_HADIR", label: "Tidak hadir" },
];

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

type Member = {
  id: string;
  nama: string;
  email: string;
  peran: "INSTRUKTUR" | "ASISTEN_DOSEN";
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

function initials(name: string) {
  return name
    .replace(/[^\p{L}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function formatTanggal(dateStr: string | null) {
  if (!dateStr) return "-";
  return new Date(`${dateStr.slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function dateParts(dateStr: string | null) {
  if (!dateStr) return { day: "-", month: "" };
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { day: "-", month: "" };
  return {
    day: d.toLocaleDateString("id-ID", { day: "2-digit" }),
    month: d.toLocaleDateString("id-ID", { month: "short" }),
  };
}

/** Ganti em dash dari data lama agar tampilan konsisten memakai tanda hubung. */
function cleanText(value: string | null | undefined) {
  return (value ?? "").replace(/\u2014/g, "-");
}

export default function InstrukturClassAttendance({
  courseId,
  kelas,
}: {
  courseId: string;
  kelas: string;
}) {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [history, setHistory] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [pertemuanKe, setPertemuanKe] = useState(1);
  const [materi, setMateri] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrResult, setQrResult] = useState<any>(null);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [editing, setEditing] = useState<SessionItem | null>(null);
  const [editStatus, setEditStatus] = useState<Record<string, string>>({});
  const [editMateri, setEditMateri] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [qrLoadingKey, setQrLoadingKey] = useState<string | null>(null);
  const deepLinkDone = useRef(false);
  const pertemuanInit = useRef(false);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const course = courses.find((c) => c.id === courseId) ?? null;
  const isInstruktur = !!me?.subRoles?.includes("INSTRUKTUR");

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
  }, [load]);

  useEffect(() => {
    if (me && !["INSTRUKTUR", "ASISTEN_DOSEN"].includes(me?.role)) {
      const role = me?.role;
      router.replace(
        role === "KAPRODI"
          ? "/kaprodi?denied=1"
          : role === "DEKAN"
            ? "/dekan?denied=1"
            : "/dashboard?denied=1",
      );
    }
  }, [me, router]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    const handler = () => loadHistory();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [loadHistory]);

  const classHistory = useMemo(() => {
    if (!course) return [];
    return history.filter(
      (h) =>
        h.kelas === kelas &&
        (h.mataKuliahId === course.id ||
          (!h.mataKuliahId && h.mataKuliah === course.nama)),
    );
  }, [history, course, kelas]);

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

  // Pastikan instruktur yang login selalu ada di daftar tim.
  useEffect(() => {
    if (!course || !me || !isInstruktur) return;
    const teamMap = new Map<string, Member>();
    for (const t of course.team) {
      teamMap.set(t.id, { id: t.id, nama: t.nama, email: t.email, peran: t.peran });
    }
    if (me.id && !teamMap.has(me.id)) {
      teamMap.set(me.id, {
        id: me.id,
        nama: me.nama,
        email: me.email,
        peran: "INSTRUKTUR",
      });
    }
    const memberList = sortPengajar([...teamMap.values()]);
    setMembers(memberList);
  }, [course, me, isInstruktur]);

  function nextPertemuan() {
    if (!course) return 1;
    const max = classHistory
      .filter(
        (h) =>
          h.mataKuliahId === course.id ||
          (!h.mataKuliahId && h.mataKuliah === course.nama),
      )
      .reduce((acc, h) => Math.max(acc, h.pertemuanKe ?? 0), 0);
    return max + 1;
  }

  useEffect(() => {
    if (pertemuanInit.current || historyLoading || !course) return;
    setPertemuanKe(nextPertemuan());
    pertemuanInit.current = true;
  }, [historyLoading, course, classHistory]);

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
    window.history.replaceState(
      {},
      "",
      `/attendance/class/${courseId}/${encodeURIComponent(kelas)}`,
    );
  }, [historyLoading, classHistory, course, courseId, kelas]);

  function setMemberStatus(userId: string, status: string) {
    setDrafts((prev) => ({ ...prev, [userId]: status }));
  }

  async function generateQr() {
    if (!course || !kelas || !me) return;
    setSaving(true);
    setMsg(null);
    try {
      const records = members.map((m) => ({
        userId: m.id,
        status: drafts[m.id] || "HADIR",
      }));
      const data = await api<any>("/attendance/instruktur/session", {
        method: "POST",
        body: {
          mataKuliahId: course.id,
          kelas,
          tanggal: date || today,
          pertemuanKe,
          materi: materi || null,
          records,
        },
      });
      setQrResult(data);
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
      const validateUrl = `${baseUrl}/attendance/validate?token=${encodeURIComponent(data.qrToken)}`;
      const dataUrl = await QRCode.toDataURL(validateUrl, {
        width: 300,
        margin: 2,
        color: { dark: "#071F4D", light: "#ffffff" },
      });
      setQrDataUrl(dataUrl);
      setMsg({
        type: "success",
        text: "QR code berhasil dibuat. Tampilkan di layar lab untuk dipindai KM kelas.",
      });
      await loadHistory();
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setSaving(false);
    }
  }

  async function showSessionQr(session: SessionItem) {
    setQrLoadingKey(session.key);
    setMsg(null);
    try {
      const data = await api<any>(`/attendance/instruktur/sessions/${session.sesiId}/qr`, {
        method: "POST",
        body: { tanggal: session.tanggal, pertemuanKe: session.pertemuanKe },
      });
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
      const validateUrl = `${baseUrl}/attendance/validate?token=${encodeURIComponent(data.qrToken)}`;
      const dataUrl = await QRCode.toDataURL(validateUrl, {
        width: 300,
        margin: 2,
        color: { dark: "#071F4D", light: "#ffffff" },
      });
      setQrResult(data);
      setQrDataUrl(dataUrl);
      setMsg({
        type: "success",
        text: "QR code sesi ditampilkan ulang. Berlaku 15 menit untuk validasi KM kelas.",
      });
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

  async function downloadQr() {
    if (!qrDataUrl || !course) return;
    const link = document.createElement("a");
    link.download = `qr-absensi-${course.kode}-${kelas}.png`;
    link.href = qrDataUrl;
    link.click();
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
  const waiting = classHistory.filter((h) => h.validated === 0).length;
  const hadirDraft = members.filter((m) => (drafts[m.id] || "HADIR") === "HADIR").length;
  const tidakDraft = members.length - hadirDraft;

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
              <Icon name="clock" size={13} /> Periode aktif mengikuti sidebar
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
          <strong className="class-stat-value">{members.length}</strong>
          <span className="class-stat-note">Instruktur dan asisten</span>
        </div>
      </div>

      <div className="split-narrow class-workspace">
        <div className="card class-form-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Buat sesi absensi</h2>
              <p className="card-note">
                Tandai kehadiran tim pengajar, lalu buat QR untuk KM kelas.
              </p>
            </div>
          </div>

          <div className="class-form-grid">
            <div className="field">
              <label htmlFor="instruktur-date">Tanggal pertemuan</label>
              <input
                id="instruktur-date"
                type="date"
                className="input"
                value={date || today}
                max={today}
                onChange={(e) => setDate(e.target.value || today)}
              />
            </div>
            <div className="field">
              <label htmlFor="instruktur-pertemuan-ke">Pertemuan ke-</label>
              <input
                id="instruktur-pertemuan-ke"
                type="number"
                className="input"
                min="1"
                max="50"
                value={pertemuanKe}
                onChange={(e) =>
                  setPertemuanKe(Math.max(1, parseInt(e.target.value) || 1))
                }
              />
            </div>
          </div>
          <p className="field-hint class-form-hint">
            Pertemuan terisi otomatis dari sesi terakhir kelas ini. Ubah bila perlu
            mengoreksi sesi yang sudah ada.
          </p>

          {(date || today) === today &&
            (todaySchedule ? (
              <div className="class-form-schedule">
                <Icon name="calendar" size={14} />
                <span>
                  Jadwal hari ini {todaySchedule.jamMulai}-{todaySchedule.jamSelesai}
                  {todaySchedule.labKode ? ` · ${todaySchedule.labKode}` : ""}
                </span>
              </div>
            ) : (
              <div className="alert alert-warning class-form-warning">
                Tidak ada jadwal kelas ini hari ini. Pilih tanggal yang sesuai jadwal
                praktikum.
              </div>
            ))}

          <div className="field">
            <label htmlFor="instruktur-materi">Materi ajar</label>
            <textarea
              id="instruktur-materi"
              className="input"
              rows={3}
              value={materi}
              onChange={(e) => setMateri(e.target.value)}
              placeholder="Deskripsi materi atau tautan ke materi ajar"
            />
          </div>

          <div className="class-form-team">
            <div className="class-form-team-head">
              <h3>Tim pengajar</h3>
              <span>
                {hadirDraft} hadir · {tidakDraft} tidak hadir
              </span>
            </div>
            <div className="team-member-list">
              {members.map((m) => (
                <div key={m.id} className="team-member-row">
                  <span className="team-avatar" aria-hidden="true">
                    {initials(m.nama)}
                  </span>
                  <div className="team-member-info">
                    <strong>{m.nama}</strong>
                    <RoleBadge peran={m.peran} />
                  </div>
                  <select
                    className="input team-status-select"
                    aria-label={`Status ${m.nama}`}
                    value={drafts[m.id] || "HADIR"}
                    onChange={(e) => setMemberStatus(m.id, e.target.value)}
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
          </div>

          <button
            className="btn btn-full class-generate"
            onClick={generateQr}
            disabled={saving || members.length === 0}
          >
            <Icon name="qr" size={15} />
            {saving ? "Membuat sesi..." : "Generate QR Code"}
          </button>
        </div>

        <div className="card card-flush class-result-card">
          {qrResult && qrDataUrl ? (
            <>
              <div className="class-result-head">
                <div>
                  <h2 className="card-title">QR code sesi</h2>
                  <p className="card-note">
                    Tampilkan di layar lab untuk dipindai KM kelas.
                  </p>
                </div>
                <span className="badge badge-success">Aktif</span>
              </div>
              <div className="qr-panel class-qr-panel">
                <div className="qr-wrapper">
                  <img src={qrDataUrl} alt="QR code absensi" className="class-qr-image" />
                </div>
                <div className="qr-info" style={{ marginTop: 14 }}>
                  <p>
                    <strong>{cleanText(qrResult.sesi.mataKuliah)}</strong> · Kelas{" "}
                    {qrResult.sesi.kelas}
                  </p>
                  <p>
                    {qrResult.sesi.jamMulai}-{qrResult.sesi.jamSelesai} ·{" "}
                    {qrResult.sesi.lab?.kode || "Lab"}
                  </p>
                  <p style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                    Berlaku sampai{" "}
                    {new Date(qrResult.qrExpiresAt).toLocaleString("id-ID", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  {qrResult.materi && (
                    <p style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      <strong>Materi:</strong> {cleanText(qrResult.materi)}
                    </p>
                  )}
                  <p style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                    {qrResult.marked} anggota tim telah ditandai
                  </p>
                </div>
                <div className="class-qr-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={downloadQr}
                    disabled={!qrDataUrl}
                  >
                    <Icon name="external" size={13} /> Unduh QR
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setQrDataUrl(null);
                      setQrResult(null);
                      setMsg(null);
                      setPertemuanKe(nextPertemuan());
                      loadHistory();
                    }}
                  >
                    <Icon name="close" size={13} /> Buat baru
                  </button>
                </div>
                <div className="qr-hint class-qr-hint">
                  <Icon name="info" size={14} />
                  KM kelas memindai QR ini dengan kamera ponsel untuk membuka halaman
                  validasi.
                </div>
              </div>
            </>
          ) : (
            <>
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
                                  <strong>
                                    Koreksi pertemuan {s.pertemuanKe ?? "-"}
                                  </strong>
                                  <span>{formatTanggal(s.tanggal)}</span>
                                </div>
                                <span className="badge badge-warning">
                                  Menunggu KM
                                </span>
                              </div>
                              <div className="field">
                                <label htmlFor={`edit-materi-${s.key}`}>
                                  Materi ajar
                                </label>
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
                                  <div
                                    key={m.attendanceId}
                                    className="team-member-row"
                                  >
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
                                  <strong>
                                    Pertemuan {s.pertemuanKe ?? "-"}
                                  </strong>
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
                                {s.materi
                                  ? cleanText(s.materi)
                                  : "Materi belum diisi"}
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
                                      <RoleBadge
                                        peran={m.peran}
                                        className="class-member-role"
                                      />
                                    )}
                                  </span>
                                ))}
                              </div>
                              <div className="class-session-footer">
                                <span className="class-session-count">
                                  <Icon name="check" size={13} /> {s.hadir}/{s.total}{" "}
                                  hadir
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
                                      {qrLoadingKey === s.key
                                        ? "Memuat..."
                                        : "Tampilkan QR"}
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
