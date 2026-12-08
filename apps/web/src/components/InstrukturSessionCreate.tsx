"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, getSelectedPeriodeId, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { RoleBadge } from "@/components/RoleBadge";
import { sortPengajar } from "@/lib/sort-pengajar";
import QRCode from "qrcode";

const STATUS_OPTIONS = [
  { value: "HADIR", label: "Hadir" },
  { value: "TIDAK_HADIR", label: "Tidak hadir" },
];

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

/** Ganti em dash dari data lama agar tampilan konsisten memakai tanda hubung. */
function cleanText(value: string | null | undefined) {
  return (value ?? "").replace(/\u2014/g, "-");
}

type CourseOption = {
  id: string;
  kode: string;
  nama: string;
  instrukturId: string | null;
  asistenIds: string[];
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

type ClassSessionItemProps = {
  s: SessionItem;
  editing: SessionItem | null;
  setEditing: (s: SessionItem | null) => void;
  editMateri: string;
  setEditMateri: (v: string) => void;
  editStatusMap: Record<string, string>;
  setEditStatusMap: (m: Record<string, string>) => void;
  editSaving: boolean;
  setEditSaving: (v: boolean) => void;
  qrLoadingKey: string | null;
  showSessionQr: (s: SessionItem) => void;
};

function ClassSessionItem({
  s,
  editing,
  setEditing,
  editMateri,
  setEditMateri,
  editStatusMap,
  setEditStatusMap,
  editSaving,
  setEditSaving,
  qrLoadingKey,
  showSessionQr,
}: ClassSessionItemProps) {
  const fullyValidated = s.total > 0 && s.validated >= s.total;
  const partiallyValidated = s.validated > 0 && !fullyValidated;
  const canEdit = s.canEdit ?? s.validated === 0;
  const isEditing = editing?.key === s.key;

  return (
    <article
      key={s.key}
      className={`class-session${isEditing ? " is-editing" : ""}`}
    >
      <div className="class-session-date">
        <strong>
          {s.tanggal
            ? new Date(`${s.tanggal.slice(0, 10)}T00:00:00`).toLocaleDateString(
                "id-ID",
                { day: "2-digit" },
              )
            : "-"
          }</strong>
        <span>
          {s.tanggal
            ? new Date(`${s.tanggal.slice(0, 10)}T00:00:00`).toLocaleDateString(
                "id-ID",
                { month: "short" },
              )
            : ""
          }</span>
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
                    value={editStatusMap[m.attendanceId] || m.status}
                    onChange={(e) => {
                      setEditStatusMap({
                        ...editStatusMap,
                        [m.attendanceId]: e.target.value,
                      });
                    }}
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
                onClick={() => setEditing(null)}
                disabled={editSaving}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setEditSaving(true);
                }}
                disabled={editSaving}
              >
                {editSaving ? "Menyimpan…" : "Simpan perubahan"}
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
                    onClick={() => setEditing(s)}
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
                    {qrLoadingKey === s.key ? "Memuat…" : "Tampilkan QR"}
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
}

export default function InstrukturAttendance() {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [history, setHistory] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [editing, setEditing] = useState<SessionItem | null>(null);
  const [editStatusMap, setEditStatusMap] = useState<Record<string, string>>({});
  const [editMateri, setEditMateri] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrResult, setQrResult] = useState<any>(null);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [qrLoadingKey, setQrLoadingKey] = useState<string | null>(null);
  const deepLinkDone = useRef(false);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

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
      const per = withPeriode({});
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

  // Tautan lama dari dasbor memakai /attendance?editSesi=... atau ?qrSesi=...
  // Arahkan ke halaman kelas yang sesuai agar bookmark lama tetap bekerja.
  useEffect(() => {
    if (deepLinkDone.current || historyLoading || !courses.length) return;
    const params = new URLSearchParams(window.location.search);
    const sesiId = params.get("editSesi") || params.get("qrSesi");
    if (!sesiId) return;
    const target = history.find((h) => h.sesiId === sesiId);
    if (!target?.mataKuliahId) return;
    router.replace(
      `/attendance/class/${target.mataKuliahId}/${encodeURIComponent(target.kelas)}?${params.toString()}`,
    );
  }, [historyLoading, courses.length, history, router]);

  const isInstruktur = !!me?.subRoles?.includes("INSTRUKTUR");

  useEffect(() => {
    // Hanya redirect jika user sudah teridentifikasi tapi bukan instruktur.
    // Jika me masih null (sesi belum terbaca), biarkan loading berjalan.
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

  const classCards = useMemo(() => {
    return courses
      .flatMap((course) =>
        course.kelas.map((kelas) => ({ key: `${course.id}|${kelas}`, course, kelas })),
      )
      .sort((a, b) => {
        const aToday = a.course.jadwalHariIni.some((j) => j.kelas === a.kelas);
        const bToday = b.course.jadwalHariIni.some((j) => j.kelas === b.kelas);
        if (aToday !== bToday) return aToday ? -1 : 1;
        return (
          a.course.nama.localeCompare(b.course.nama) ||
          a.kelas.localeCompare(b.kelas)
        );
      });
  }, [courses]);

  const sessionsForClass = (course: CourseOption, kelas: string) => {
    return history.filter(
      (h) =>
        h.kelas === kelas &&
        (h.mataKuliahId === course.id ||
          (!h.mataKuliahId && h.mataKuliah === course.nama)),
    );
  };

  const totalHadir = history.reduce((sum, h) => sum + h.hadir, 0);
  const totalCatatan = history.reduce((sum, h) => sum + h.total, 0);
  const todayClasses = classCards.filter((c) =>
    c.course.jadwalHariIni.some((j) => j.kelas === c.kelas),
  ).length;

  function downloadQr() {
    if (!qrDataUrl || !qrResult?.sesi) return;
    const link = document.createElement("a");
    link.download = `qr-absensi-${qrResult.sesi.mataKuliah}-${qrResult.sesi.kelas}.png`;
    link.href = qrDataUrl;
    link.click();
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
      const validateUrl = `${baseUrl}/attendance/validate?token=${encodeURIComponent(
        data.qrToken,
      )}`;
      const dataUrl = await QRCode.toDataURL(validateUrl, {
        width: 300,
        margin: 2,
        color: { dark: "#0f4c4c", light: "#ffffff" },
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

  return (
    <div className="instruktur-attendance">
      <div className="page-header">
        <div>
          <p className="hero-eyebrow class-eyebrow">SIOLIK / Operasi lab</p>
          <h1 className="page-title">Absensi Instruktur</h1>
          <p className="page-subtitle">
            Pilih kelas untuk mencatat kehadiran tim pengajar dan membuat QR absensi.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/schedules" className="btn btn-secondary">
            <Icon name="calendar" size={14} /> Lihat Jadwal
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="ops-strip">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon">
              <Icon name="book" size={14} />
            </span>
            Kelas Diampu
          </span>
          <span className="ops-stat-value">{classCards.length}</span>
          <span className="ops-stat-note">
            {courses.length} mata kuliah · {todayClasses} kelas hari ini
          </span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon">
              <Icon name="attendance" size={14} />
            </span>
            Sesi Tercatat
          </span>
          <span className="ops-stat-value">{history.length}</span>
          <span className="ops-stat-note">Sesi absensi tim pengajar</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon">
              <Icon name="check" size={14} />
            </span>
            Kehadiran Tim
          </span>
          <span className="ops-stat-value">
            {totalHadir}
            <span className="ops-stat-fraction">/{totalCatatan}</span>
          </span>
          <span className="ops-stat-note">Hadir dari total catatan anggota</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon">
              <Icon name="qr" size={14} />
            </span>
            Menunggu Validasi
          </span>
          <span className="ops-stat-value">
            {history.filter((h) => h.validated === 0).length}
          </span>
          <span className="ops-stat-note">Masih dapat dikoreksi sebelum KM</span>
        </div>
      </div>

      <section className="class-picker">
        <div className="class-picker-head">
          <div>
            <h2 className="class-picker-title">Pilih kelas</h2>
            <p className="class-picker-note">
              Setiap kartu membuka halaman kerja kelas: buat sesi baru dan lihat riwayatnya.
            </p>
          </div>
          <span className="class-picker-count">{classCards.length} kelas</span>
        </div>

        {loading ? (
          <div className="class-card-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="class-card skeleton" style={{ height: 128 }} />
            ))}
          </div>
        ) : classCards.length === 0 ? (
          <div className="empty" style={{ padding: 36, textAlign: "center" }}>
            <Icon name="book" size={22} />
            <p className="empty-title">Belum ada kelas</p>
            <p className="empty-text">
              Kelas akan muncul setelah Anda ditugaskan pada mata kuliah.
            </p>
          </div>
        ) : (
          <div className="class-card-grid">
            {classCards.map(({ key, course, kelas }) => {
              const sessions = sessionsForClass(course, kelas);
              const last = sessions[0];
              const todaySchedule = course.jadwalHariIni.find((j) => j.kelas === kelas);
              const href = `/attendance/class/${course.id}/${encodeURIComponent(kelas)}`;
              return (
                <Link
                  key={key}
                  href={href}
                  className="class-card"
                  aria-label={`Buka kelas ${kelas} ${cleanText(course.nama)}`}
                >
                  <span className="class-card-body">
                    <span className="class-card-top">
                      <span className="class-card-badge">{kelas}</span>
                      <span className="class-card-code">{cleanText(course.kode)}</span>
                    </span>
                    <strong className="class-card-title">{cleanText(course.nama)}</strong>
                    <span className="class-card-meta">
                      <span>
                        <Icon name="attendance" size={13} /> {sessions.length} sesi
                      </span>
                      <span>
                        <Icon name="users" size={13} /> {course.team.length} pengajar
                      </span>
                    </span>
                    <span className="class-card-foot">
                      {todaySchedule ? (
                        <span className="class-card-schedule">
                          <Icon name="clock" size={13} />
                          {todaySchedule.jamMulai}-{todaySchedule.jamSelesai}
                          {todaySchedule.labKode ? ` · ${todaySchedule.labKode}` : ""}
                        </span>
                      ) : (
                        <span className="class-card-schedule is-muted">
                          {last
                            ? `Sesi terakhir ${formatTanggal(last.tanggal)}`
                            : "Belum ada sesi"}
                        </span>
                      )}
                    </span>
                    <span className="class-card-go">
                      <Icon name="chevron" size={15} />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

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
                  {qrResult.sesi.jamMulai}–{qrResult.sesi.jamSelesai} ·{" "}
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
                  {history.length} sesi tercatat untuk kelas ini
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
            ) : history.length === 0 ? (
              <div className="empty" style={{ padding: 34, textAlign: "center" }}>
                <Icon name="attendance" size={22} />
                <p className="empty-title">Belum ada sesi</p>
                <p className="empty-text">
                  Sesi absensi untuk kelas ini akan muncul di sini.
                </p>
              </div>
            ) : (
              <div className="class-history-list">
                {history.map((s) => (
                  <ClassSessionItem
                    key={s.key}
                    s={s}
                    editing={editing}
                    setEditing={setEditing}
                    editMateri={editMateri}
                    setEditMateri={setEditMateri}
                    editStatusMap={editStatusMap}
                    setEditStatusMap={setEditStatusMap}
                    editSaving={editSaving}
                    setEditSaving={setEditSaving}
                    qrLoadingKey={qrLoadingKey}
                    showSessionQr={showSessionQr}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
