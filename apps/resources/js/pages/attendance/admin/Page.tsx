"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { initials } from "@/lib/format";
import { Link } from "@inertiajs/react";

const PERAN_LABEL: Record<string, string> = {
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten dosen",
};

/** Tanggal sesi dalam format Indonesia tanpa pergeseran zona waktu. */
function formatTanggal(dateStr: string | null) {
  if (!dateStr) return "-";
  return new Date(dateStr).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

type SessionMember = {
  attendanceId: string;
  id: string;
  nama: string;
  peran: string;
  status: string;
  validated: boolean;
  validatedAt?: string | null;
  kaprodiValidated: boolean;
  kaprodiValidatedAt?: string | null;
};

type SessionGroup = {
  key: string;
  sesiId: string;
  tanggal: string | null;
  pertemuanKe: number | null;
  kelas?: string | null;
  labKode?: string | null;
  jamMulai?: string | null;
  jamSelesai?: string | null;
  materi?: string | null;
  members: SessionMember[];
};

/**
 * Panel cadangan admin: mengubah status dan menandai validasi KM/kaprodi
 * ketika pengguna berwenang tidak sempat melakukannya. Alasan wajib diisi
 * agar setiap perubahan memiliki jejak audit.
 */
function SessionEditor({
  session,
  onSaved,
}: {
  session: SessionGroup;
  onSaved: () => void;
}) {
  const [statuses, setStatuses] = useState<Record<string, string>>(() =>
    Object.fromEntries(session.members.map((member) => [member.attendanceId, member.status])),
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setStatuses(
      Object.fromEntries(session.members.map((member) => [member.attendanceId, member.status])),
    );
  }, [session.key]);

  async function send(extra: Record<string, unknown>) {
    if (!reason.trim()) {
      setError("Alasan koreksi/validasi wajib diisi.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/attendance/admin/adjust", {
        method: "POST",
        body: {
          sesiId: session.sesiId,
          tanggal: session.tanggal,
          pertemuanKe: session.pertemuanKe,
          reason: reason.trim(),
          ...extra,
        },
      });
      setReason("");
      onSaved();
      // Validasi/batal validasi kaprodi mengubah hitungan insentif; beri tahu
      // halaman insentif agar memuat ulang datanya.
      if ("validateKaprodi" in extra) {
        try {
          window.dispatchEvent(new CustomEvent("labops:insentif-updated"));
        } catch {
          /* abaikan */
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function saveCorrection() {
    send({
      records: session.members.map((member) => ({
        id: member.attendanceId,
        status: statuses[member.attendanceId] ?? member.status,
      })),
    });
  }

  const anyKm = session.members.some((member) => member.validated);
  const anyKaprodi = session.members.some((member) => member.kaprodiValidated);
  const hadirCount = session.members.filter(
    (member) => (statuses[member.attendanceId] ?? member.status) === "HADIR",
  ).length;

  return (
    <div className="adm-session-editor">
      <div className="adm-session-head">
        <p className="adm-session-sub">
          {[session.kelas, session.labKode ? `Lab ${session.labKode}` : null, session.jamMulai && session.jamSelesai ? `${session.jamMulai}-${session.jamSelesai}` : null]
            .filter(Boolean)
            .join(" · ") || "Sesi absensi"}
          {session.materi ? ` · ${session.materi}` : ""}
        </p>
        <div className="adm-pill-row">
          {anyKm ? <span className="badge badge-success">KM tervalidasi</span> : <span className="badge badge-muted">Belum validasi KM</span>}
          {anyKaprodi ? <span className="badge badge-success">Kaprodi tervalidasi</span> : <span className="badge badge-muted">Belum validasi kaprodi</span>}
        </div>
      </div>

      <div className="adm-session-table">
        <div className="table-wrap" style={{ border: "none" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Pengajar</th>
                <th>Peran</th>
                <th>Status kehadiran</th>
                <th>Validasi</th>
              </tr>
            </thead>
            <tbody>
              {session.members.map((member) => (
                <tr key={member.attendanceId}>
                  <td>
                    <div className="team-member-row" style={{ padding: 0 }}>
                      <span className="team-avatar" style={{ width: 24, height: 24, fontSize: 10 }} aria-hidden="true">
                        {initials(member.nama)}
                      </span>
                      <span style={{ marginLeft: 6 }}>{member.nama}</span>
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${member.peran === "INSTRUKTUR" ? "badge-info" : "badge-warning"}`}>
                      {PERAN_LABEL[member.peran] || member.peran}
                    </span>
                  </td>
                  <td>
                    <select
                      className="input"
                      style={{ minHeight: 32, padding: "4px 8px", width: "auto", minWidth: 130 }}
                      value={statuses[member.attendanceId] ?? member.status}
                      onChange={(e) =>
                        setStatuses((prev) => ({ ...prev, [member.attendanceId]: e.target.value }))
                      }
                      aria-label={`Status ${member.nama}`}
                    >
                      <option value="HADIR">Hadir</option>
                      <option value="TIDAK_HADIR">Tidak hadir</option>
                    </select>
                  </td>
                  <td>
                    <div className="adm-pill-row">
                      <span className={`badge ${member.validated ? "badge-success" : "badge-muted"}`}>KM</span>
                      <span className={`badge ${member.kaprodiValidated ? "badge-success" : "badge-muted"}`}>Kaprodi</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ margin: 0 }}>
          {error}
        </div>
      )}

      <div style={{ display: "grid", gap: 8 }}>
        <input
          className="input"
          placeholder="Alasan koreksi atau validasi (wajib)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="Alasan koreksi atau validasi"
        />
        <div className="adm-session-actions">
          <button className="btn btn-secondary btn-sm" onClick={saveCorrection} disabled={busy}>
            <Icon name="check" size={13} /> Simpan koreksi
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => send({ validateKm: true })} disabled={busy || hadirCount === 0}>
            <Icon name="shield" size={13} /> Validasi KM
          </button>
          {anyKm && (
            <button className="btn btn-ghost btn-sm" onClick={() => send({ validateKm: false })} disabled={busy}>
              Batalkan KM
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => send({ validateKaprodi: true })} disabled={busy || hadirCount === 0}>
            <Icon name="check" size={13} /> Validasi kaprodi
          </button>
          {anyKaprodi && (
            <button className="btn btn-ghost btn-sm" onClick={() => send({ validateKaprodi: false })} disabled={busy}>
              Batalkan kaprodi
            </button>
          )}
        </div>
        <p className="adm-session-note">
          Validasi kaprodi hanya berlaku untuk pengajar hadir yang sudah divalidasi KM. Tindakan ini tercatat di jejak audit.
        </p>
      </div>
    </div>
  );
}

/** Halaman admin untuk memantau kehadiran instruktur dan asisten dosen per mata kuliah. */
export default function AdminAttendancePage() {
  const [stats, setStats] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [courseDetail, setCourseDetail] = useState<any>(null);
  const [courseQuery, setCourseQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const per = withPeriode({});
      const query = Object.keys(per).length
        ? "?" + new URLSearchParams(per as Record<string, string>).toString()
        : "";
      const [st, cs] = await Promise.all([
        api<any>("/attendance/admin/stats" + query),
        api<any[]>("/attendance/admin/courses" + query),
      ]);
      setStats(st);
      setCourses(cs);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  async function openCourse(course: any) {
    setSelectedCourse(course);
    setMsg(null);
    try {
      const per = withPeriode({});
      const query = Object.keys(per).length
        ? "?" + new URLSearchParams(per as Record<string, string>).toString()
        : "";
      const detail = await api<any>(`/attendance/admin/courses/${course.id}${query}`);
      setCourseDetail(detail);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    }
  }

  const filteredCourses = useMemo(() => {
    const q = courseQuery.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((course) => `${course.kode} ${course.nama}`.toLowerCase().includes(q));
  }, [courses, courseQuery]);

  if (loading) {
    return (
      <>
        <div className="page-header">
          <div>
            <p className="hero-eyebrow">Wawasan kehadiran</p>
            <h1 className="page-title">Admin Absensi</h1>
            <p className="page-subtitle">Dashboard kehadiran instruktur dan asisten dosen per mata kuliah.</p>
          </div>
        </div>
        <div className="empty" style={{ padding: 60, textAlign: "center" }}>
          <div className="skeleton" style={{ height: 300, borderRadius: 14, margin: "0 auto", maxWidth: 400 }} />
        </div>
      </>
    );
  }

  if (msg) {
    return (
      <>
        <div className="page-header">
          <div>
            <p className="hero-eyebrow">Wawasan kehadiran</p>
            <h1 className="page-title">Admin Absensi</h1>
          </div>
        </div>
        <div className={`alert alert-${msg.type}`}>{msg.text}</div>
      </>
    );
  }

  // If a course is selected, show detail view
  if (selectedCourse && courseDetail) {
    const riwayat: SessionGroup[] = courseDetail.riwayat || [];
    const riwayatByPertemuan = new Map<number, SessionGroup>();
    for (const session of riwayat) {
      if (session.pertemuanKe != null) riwayatByPertemuan.set(session.pertemuanKe, session);
    }
    const sesiKm = riwayat.filter((session) => session.members.some((member) => member.validated)).length;
    const sesiKaprodi = riwayat.filter((session) => session.members.some((member) => member.kaprodiValidated)).length;
    const totalHadir = courseDetail.pertemuan.reduce((sum: number, p: any) => sum + p.hadir, 0);
    const totalAbsensi = courseDetail.pertemuan.reduce((sum: number, p: any) => sum + p.total, 0);
    const totalPengajar = new Set(
      courseDetail.pertemuan.flatMap((p: any) => [...p.instruktur, ...p.asdos].map((member: any) => member.id)),
    ).size;
    const sesiTotal = riwayat.length;

    return (
      <>
        <div className="page-header">
          <div>
            <p className="hero-eyebrow">Wawasan kehadiran</p>
            <h1 className="page-title">Detail Absensi</h1>
            <p className="page-subtitle">
              Kehadiran instruktur dan asisten dosen per pertemuan untuk <strong>{courseDetail.nama}</strong>.
            </p>
          </div>
          <div className="page-actions">
            <Link href="/attendance/admin" className="btn btn-ghost">
              <span style={{ display: "inline-flex", alignItems: "center", transform: "rotate(-90deg)" }}><Icon name="chevron" size={14} /></span> Kembali
            </Link>
          </div>
        </div>

        {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

        <div className="ops-strip">
          <div className="ops-stat">
            <span className="ops-stat-label">
              <span className="ops-stat-icon"><Icon name="calendar" size={14} /></span> Pertemuan
            </span>
            <span className="ops-stat-value">{courseDetail.pertemuan.length}</span>
            <span className="ops-stat-note">{sesiTotal} sesi absensi tercatat</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <span className="ops-stat-icon"><Icon name="users" size={14} /></span> Total absensi
            </span>
            <span className="ops-stat-value">{totalAbsensi}</span>
            <span className="ops-stat-note">catatan kehadiran pengajar</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <span className="ops-stat-icon"><Icon name="check" size={14} /></span> Hadir
            </span>
            <span className="ops-stat-value">
              {totalHadir}
              <span className="ops-stat-fraction">/{totalAbsensi}</span>
            </span>
            <span className="ops-stat-note">
              {totalAbsensi > 0 ? Math.round((totalHadir / totalAbsensi) * 100) : 0}% tingkat kehadiran
            </span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <span className="ops-stat-icon"><Icon name="staff" size={14} /></span> Pengajar
            </span>
            <span className="ops-stat-value">{totalPengajar}</span>
            <span className="ops-stat-note">instruktur &amp; asisten dosen</span>
          </div>
        </div>

        <div className="split-narrow">
          <div className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Kehadiran per pertemuan</h2>
                <p className="card-note" style={{ margin: 0 }}>
                  Instruktur selalu ditampilkan lebih dulu, diikuti asisten dosen.
                </p>
              </div>
              <span className="badge badge-muted mono">{courseDetail.kode}</span>
            </div>
            {courseDetail.pertemuan.length === 0 ? (
              <div className="empty" style={{ padding: 28 }}>
                <Icon name="calendar" size={24} />
                <p className="empty-title">Belum ada data kehadiran</p>
                <p className="empty-text">Sesi absensi akan tampil setelah dibuat oleh instruktur.</p>
              </div>
            ) : (
              <div className="adm-meeting-list">
                {courseDetail.pertemuan.map((p: any) => {
                  const session = riwayatByPertemuan.get(p.pertemuanKe);
                  const percent = p.total > 0 ? Math.round((p.hadir / p.total) * 100) : 0;
                  const tone = percent >= 80 ? "is-ok" : percent >= 50 ? "is-warn" : "is-danger";
                  return (
                    <article className="adm-meeting" key={p.pertemuanKe}>
                      <div className="adm-meeting-head">
                        <div className="adm-meeting-title">
                          <span className="badge badge-muted">Pertemuan {p.pertemuanKe}</span>
                          {p.classes?.length && (
                            <span className="adm-meeting-classes">
                              {p.classes.join(", ")}
                            </span>
                          )}
                          <span className="adm-meeting-date">
                            {session?.tanggal ? formatTanggal(session.tanggal) : "Tanggal belum tercatat"}
                          </span>
                        </div>
                        <span className="adm-meeting-fraction">
                          <strong>{p.hadir}</strong> / {p.total} hadir
                        </span>
                      </div>
                      <div className="adm-progress" aria-hidden="true">
                        <span className={tone} style={{ width: `${percent}%` }} />
                      </div>
                      <div className="adm-meeting-teams">
                        <div className="adm-meeting-team">
                          <span className="adm-meeting-label">Instruktur</span>
                          <div className="adm-pill-row">
                            {p.instruktur.length === 0 ? (
                              <span className="adm-member-pill is-empty">Belum ada</span>
                            ) : (
                              p.instruktur.map((m: any) => (
                                <span
                                  key={m.id}
                                  className={`adm-member-pill is-inst ${m.status === "HADIR" ? "" : "is-absent"}`}
                                  title={`${m.nama} · ${m.status === "HADIR" ? "hadir" : "tidak hadir"}${m.classes?.length ? " · " + m.classes.join(", ") : ""}`}
                                >
                                  <span className="adm-member-dot" /> {m.nama}{m.classes?.length ? <span style={{ fontSize: 10.5, color: "var(--ink-soft)", marginLeft: 4 }}>{m.classes.join(", ")}</span> : null}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                        <div className="adm-meeting-team">
                          <span className="adm-meeting-label">Asisten dosen</span>
                          <div className="adm-pill-row">
                            {p.asdos.length === 0 ? (
                              <span className="adm-member-pill is-empty">Belum ada</span>
                            ) : (
                              p.asdos.map((m: any) => (
                                <span
                                  key={m.id}
                                  className={`adm-member-pill is-asdos ${m.status === "HADIR" ? "" : "is-absent"}`}
                                  title={`${m.nama} · ${m.status === "HADIR" ? "hadir" : "tidak hadir"}${m.classes?.length ? " · " + m.classes.join(", ") : ""}`}
                                >
                                  <span className="adm-member-dot" /> {m.nama}{m.classes?.length ? <span style={{ fontSize: 10.5, color: "var(--ink-soft)", marginLeft: 4 }}>{m.classes.join(", ")}</span> : null}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Status validasi</h2>
                <p className="card-note" style={{ margin: 0 }}>Ringkasan sesi yang sudah divalidasi.</p>
              </div>
            </div>
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Validasi KM</span>
                  <span className="mono" style={{ fontSize: 13.5 }}>{sesiKm}/{sesiTotal} sesi</span>
                </div>
                <div className="adm-progress" aria-hidden="true">
                  <span
                    className={sesiKm === sesiTotal && sesiTotal > 0 ? "is-ok" : undefined}
                    style={{ width: `${sesiTotal ? (sesiKm / sesiTotal) * 100 : 0}%` }}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Validasi kaprodi</span>
                  <span className="mono" style={{ fontSize: 13.5 }}>{sesiKaprodi}/{sesiTotal} sesi</span>
                </div>
                <div className="adm-progress" aria-hidden="true">
                  <span
                    className={sesiKaprodi === sesiTotal && sesiTotal > 0 ? "is-ok" : "is-warn"}
                    style={{ width: `${sesiTotal ? (sesiKaprodi / sesiTotal) * 100 : 0}%` }}
                  />
                </div>
              </div>
              <p className="card-note" style={{ margin: 0 }}>
                Validasi kaprodi hanya dapat dilakukan setelah sesi divalidasi KM. Gunakan panel koreksi di bawah untuk validasi cadangan.
              </p>
            </div>
          </div>
        </div>

        <div className="card reveal" style={{ marginTop: 16 }}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Koreksi &amp; validasi cadangan</h2>
              <p className="card-note" style={{ margin: 0 }}>
                Gunakan hanya ketika KM atau kaprodi tidak sempat melakukan validasi. Setiap tindakan wajib disertai alasan dan tercatat di jejak audit.
              </p>
            </div>
          </div>
          {riwayat.length === 0 ? (
            <div className="empty" style={{ padding: 24 }}>
              <Icon name="attendance" size={24} />
              <p className="empty-title">Belum ada sesi absensi</p>
              <p className="empty-text">Sesi yang sudah dibuat instruktur akan muncul di sini untuk dikoreksi.</p>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {riwayat.map((session: SessionGroup) => {
                const hadir = session.members.filter((member) => member.status === "HADIR").length;
                const km = session.members.some((member) => member.validated);
                const kaprodi = session.members.some((member) => member.kaprodiValidated);
                return (
                  <details className="adm-session" key={session.key}>
                    <summary>
                      <span className="adm-session-main">
                        <span className="badge badge-muted">Pertemuan {session.pertemuanKe ?? "-"}</span>
                        <span className="adm-session-date">{formatTanggal(session.tanggal)}</span>
                      </span>
                      <span className="adm-session-count">{hadir}/{session.members.length} hadir</span>
                      <span className="adm-session-badges">
                        <span className={`badge ${km ? "badge-success" : "badge-muted"}`}>{km ? "KM ✓" : "KM -"}</span>
                        <span className={`badge ${kaprodi ? "badge-success" : "badge-muted"}`}>{kaprodi ? "Kaprodi ✓" : "Kaprodi -"}</span>
                      </span>
                    </summary>
                    <div className="adm-session-body">
                      <SessionEditor session={session} onSaved={() => openCourse(selectedCourse)} />
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
      </>
    );
  }

  // Admin dashboard view
  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Wawasan kehadiran</p>
          <h1 className="page-title">Admin Absensi</h1>
          <p className="page-subtitle">
            Pantau kehadiran instruktur dan asisten dosen per mata kuliah. Klik mata kuliah untuk lihat detail per pertemuan.
          </p>
        </div>
      </div>

      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      {/* KPI Cards */}
      <div className="ops-strip">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="calendar" size={14} /></span> Total sesi
          </span>
          <span className="ops-stat-value">{stats?.totalSessions ?? 0}</span>
          <span className="ops-stat-note">Sesi praktikum dengan absensi</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="users" size={14} /></span> Total absensi
          </span>
          <span className="ops-stat-value">{stats?.totalAttendance ?? 0}</span>
          <span className="ops-stat-note">Catatan kehadiran tercatat</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="check" size={14} /></span> Tingkat hadir
          </span>
          <span className="ops-stat-value">{stats?.hadirRate ?? 0}%</span>
          <span className="ops-stat-note">{stats?.hadirCount ?? 0} dari {stats?.totalAttendance ?? 0} hadir</span>
        </div>
        <div className="ops-stat">
          <span className="ops-stat-label">
            <span className="ops-stat-icon"><Icon name="book" size={14} /></span> Mata kuliah
          </span>
          <span className="ops-stat-value">{stats?.courses?.length ?? 0}</span>
          <span className="ops-stat-note">Mata kuliah dengan data absensi</span>
        </div>
      </div>

      {/* Courses list */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Data absensi per mata kuliah</h2>
            <p className="card-note" style={{ margin: 0 }}>
              Pilih mata kuliah untuk melihat rincian per pertemuan dan melakukan koreksi cadangan.
            </p>
          </div>
          <span className="badge badge-muted">{filteredCourses.length} mata kuliah</span>
        </div>

        <div className="adm-toolbar" style={{ marginBottom: 14 }}>
          <div className="adm-search">
            <span className="adm-search-icon"><Icon name="search" size={15} /></span>
            <input
              className="input"
              placeholder="Cari kode atau nama mata kuliah…"
              value={courseQuery}
              onChange={(e) => setCourseQuery(e.target.value)}
              aria-label="Cari mata kuliah"
            />
          </div>
          {courseQuery && (
            <div className="adm-toolbar-group">
              <button className="btn btn-ghost btn-sm" onClick={() => setCourseQuery("")}>
                <Icon name="close" size={13} /> Hapus pencarian
              </button>
            </div>
          )}
          <span className="adm-count">
            {filteredCourses.length} dari {courses.length}
          </span>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="empty">
            <Icon name="calendar" size={24} />
            <p className="empty-title">
              {courses.length === 0 ? "Belum ada data absensi" : "Mata kuliah tidak ditemukan"}
            </p>
            <p className="empty-text">
              {courses.length === 0
                ? "Catatan kehadiran akan muncul setelah instruktur membuat sesi absensi."
                : "Coba kata kunci lain atau hapus pencarian."}
            </p>
          </div>
        ) : (
          <div className="adm-course-list">
            {filteredCourses.map((c) => {
              const tone = c.hadirRate >= 80 ? "is-ok" : c.hadirRate >= 50 ? "is-warn" : "is-danger";
              return (
                <article className="adm-course" key={c.kode}>
                  <div className="adm-course-main">
                    <div className="adm-course-title">
                      <span className="badge badge-muted mono">{c.kode}</span>
                      <h3 className="adm-course-name">{c.nama}</h3>
                    </div>
                    <div className="adm-course-meta">
                      <span>{c.pertemuanCount} pertemuan</span>
                      <span>{c.instrukturCount} instruktur</span>
                      <span>{c.asdosCount} asisten dosen</span>
                    </div>
                    <div className="adm-progress" aria-hidden="true">
                      <span className={tone} style={{ width: `${Math.min(100, c.hadirRate)}%` }} />
                    </div>
                  </div>
                  <div className="adm-course-metric">
                    <span className="adm-course-label">Hadir</span>
                    <span className="adm-course-value">{c.hadir}</span>
                  </div>
                  <div className="adm-course-metric">
                    <span className="adm-course-label">Tidak hadir</span>
                    <span className="adm-course-value">{c.notHadir}</span>
                  </div>
                  <div className="adm-course-metric">
                    <span className="adm-course-label">Tingkat hadir</span>
                    <span className={`adm-course-value ${tone}`}>{c.hadirRate}%</span>
                  </div>
                  <div className="adm-course-action">
                    <button className="btn btn-secondary btn-sm" onClick={() => openCourse(c)}>
                      <span style={{ display: "inline-flex", alignItems: "center", transform: "rotate(90deg)" }}><Icon name="chevron" size={13} /></span> Detail
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
