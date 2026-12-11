"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { RoleBadge } from "@/components/RoleBadge";
import { sortPengajar } from "@/lib/sort-pengajar";
import { attendanceBadge, cleanText, formatTanggal, initials } from "@/lib/format";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

type Jadwal = {
  id: string;
  kelas: string;
  hari: number | null;
  jamMulai: string;
  jamSelesai: string;
  labKode: string | null;
};

type Course = {
  id: string;
  kode: string;
  nama: string;
  instrukturId: string | null;
  asistenIds: string[];
  kelas: string[];
  dosen?: { nama: string } | null;
  kelasDetail: Jadwal[];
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
    nim?: string | null;
    subRoles: string[];
    peran: string;
  }>;
};

type SessionGroup = {
  key: string;
  sesiId: string;
  mataKuliahId: string;
  mataKuliah: string;
  kelas: string;
  labKode: string | null;
  jamMulai: string;
  jamSelesai: string;
  tanggal: string | null;
  pertemuanKe: number;
  materi: string | null;
  total: number;
  hadir: number;
  validated: number;
  members: Array<{ id: string; nama: string; status: string; validated: boolean }>;
};

type CourseStat = {
  total: number;
  hadir: number;
  validated: number;
  sesi: number;
  lastTanggal: string | null;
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

function jadwalOf(course: Course): Jadwal[] {
  if (course.kelasDetail?.length) return course.kelasDetail;
  return course.kelas.map((nama) => ({
    id: `${course.id}-${nama}`,
    kelas: nama,
    hari: null,
    jamMulai: "",
    jamSelesai: "",
    labKode: null,
  }));
}

/** Halaman instruktur: mata kuliah yang diampu beserta detail pengajarannya. */
export default function MatakuliahSayaPage() {
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<SessionGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [detailCourse, setDetailCourse] = useState<Course | null>(null);
  const router = useRouter();

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const per = withPeriode({});
      const query = Object.keys(per).length
        ? "?" + new URLSearchParams(per as Record<string, string>).toString()
        : "";
      const [meRes, courseRes, sessionRes] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<Course[]>("/attendance/instruktur/courses" + query),
        api<SessionGroup[]>("/attendance/instruktur/sessions" + query),
      ]);
      setMe(meRes.user);
      setCourses(courseRes);
      setSessions(sessionRes);
    } catch (e: any) {
      setMsg({ type: "danger", text: e?.message || "Gagal memuat data mata kuliah." });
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

  const isInstruktur = me && me.role === "INSTRUKTUR";
  const isAsdos = me && me.role === "ASISTEN_DOSEN";
  const myId = me?.id;

  // Mahasiswa (USER tanpa role INSTRUKTUR/ASISTEN_DOSEN) tidak boleh mengakses halaman ini.
  useEffect(() => {
    if (me && me.role === "USER" && !isInstruktur && !isAsdos) {
      router.replace("/dashboard?denied=1");
    }
  }, [me, isInstruktur, isAsdos, router]);

  /**
   * Hanya tampilkan mata kuliah yang relevan dengan peran login:
   * instruktur melihat mata kuliah yang diampu, asisten dosen yang didampingi.
   * Mata kuliah yang punya jadwal hari ini diletakkan paling depan agar
   * pengguna langsung melihat kelas yang harus ditangani.
   */
  const myCourses = useMemo(() => {
    let list: Course[] = [];
    if (!courses) return list;
    if (isInstruktur) list = courses.filter((c) => c.instrukturId === myId);
    else if (isAsdos) {
      list = courses.filter(
        (c) =>
          c.team.some((member) => member.peran === "ASISTEN_DOSEN" && member.id === myId) ||
          (c.asistenIds || []).includes(myId),
      );
    } else {
      list = courses;
    }
    return [...list].sort(
      (a, b) =>
        (b.jadwalHariIni?.length || 0) - (a.jadwalHariIni?.length || 0) ||
        (a.kode || "").localeCompare(b.kode || ""),
    );
  }, [courses, isInstruktur, isAsdos, myId]);

  const sessionStats = useMemo(() => {
    const map = new Map<string, CourseStat>();
    for (const s of sessions) {
      if (!map.has(s.mataKuliahId)) {
        map.set(s.mataKuliahId, {
          total: 0,
          hadir: 0,
          validated: 0,
          sesi: 0,
          lastTanggal: null,
        });
      }
      const st = map.get(s.mataKuliahId)!;
      st.total += s.total;
      st.hadir += s.hadir;
      st.validated += s.validated;
      st.sesi += 1;
      if (s.tanggal && (!st.lastTanggal || s.tanggal > st.lastTanggal)) {
        st.lastTanggal = s.tanggal;
      }
    }
    return map;
  }, [sessions]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return myCourses;
    return myCourses.filter(
      (c) =>
        c.kode?.toLowerCase().includes(q) ||
        c.nama?.toLowerCase().includes(q) ||
        c.kelas.some((k) => k.toLowerCase().includes(q)) ||
        c.team.some(
          (member) =>
            member.nama?.toLowerCase().includes(q) || (member.nim || "").toLowerCase().includes(q),
        ),
    );
  }, [myCourses, search]);

  const asInstruktur = myCourses.filter((c) => c.instrukturId === myId).length;
  const asAsisten = Math.max(0, myCourses.length - asInstruktur);
  const totalSesi = sessions.length;
  const totalHadir = sessions.reduce((sum, s) => sum + s.hadir, 0);
  const totalCatatan = sessions.reduce((sum, s) => sum + s.total, 0);
  const rataHadir = totalCatatan ? Math.round((totalHadir / totalCatatan) * 100) : 0;

  const peranCourse = useCallback(
    (course: Course) =>
      course.team.find((member) => member.id === myId)?.peran ??
      (course.instrukturId === myId ? "INSTRUKTUR" : "ASISTEN_DOSEN"),
    [myId],
  );

  const detailSessions = useMemo(() => {
    if (!detailCourse) return [];
    return sessions
      .filter(
        (s) =>
          s.mataKuliahId === detailCourse.id ||
          (!s.mataKuliahId && s.mataKuliah === detailCourse.nama),
      )
      .sort(
        (a, b) =>
          (b.tanggal || "").localeCompare(a.tanggal || "") ||
          (b.pertemuanKe || 0) - (a.pertemuanKe || 0),
      );
  }, [detailCourse, sessions]);

  const detailJadwal = detailCourse ? jadwalOf(detailCourse) : [];
  const detailTeam = detailCourse ? sortPengajar([...detailCourse.team]) : [];
  const detailStat = detailCourse ? sessionStats.get(detailCourse.id) : undefined;
  const detailPct = detailStat?.total
    ? Math.round((detailStat.hadir / detailStat.total) * 100)
    : 0;
  const detailValidated = detailSessions.filter(
    (s) => s.total > 0 && s.validated >= s.total,
  ).length;

  return (
    <div className="instr-page">
      <div className="page-header instr-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Panel {isAsdos ? "asisten dosen" : "instruktur"} · Mata kuliah
          </p>
          <h1 className="page-title">Mata kuliah saya</h1>
          <p className="page-subtitle">
            Kelas yang Anda ampu atau asisteni. Buka kartu untuk melihat jadwal,
            tim pengajar, dan riwayat sesi.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/attendance" className="btn">
            <Icon name="qr" size={16} /> Buat sesi absensi
          </Link>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="alert" style={{ marginBottom: 16 }}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="ops-strip instr-strip">
          {[0, 1, 2, 3].map((i) => (
            <div className="ops-stat" key={i}>
              <div className="skeleton" style={{ width: "55%" }} />
              <div className="skeleton" style={{ width: "35%", height: 26, marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="ops-strip instr-strip">
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="book" size={14} /> Mata kuliah
              </span>
              <span className="ops-stat-value">{myCourses.length}</span>
              <span className="ops-stat-note">{asInstruktur} diampu · {asAsisten} didampingi</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="calendar" size={14} /> Kelas aktif
              </span>
              <span className="ops-stat-value">
                {myCourses.reduce((sum, c) => sum + c.kelas.length, 0)}
              </span>
              <span className="ops-stat-note">Kelas praktikum berjalan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="attendance" size={14} /> Sesi tercatat
              </span>
              <span className="ops-stat-value">{totalSesi}</span>
              <span className="ops-stat-note">Pertemuan pada periode aktif</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="check" size={14} /> Kehadiran
              </span>
              <span className="ops-stat-value">{rataHadir}%</span>
              <span className="ops-stat-note">
                {totalHadir}/{totalCatatan} catatan hadir
              </span>
            </div>
          </div>

          <div className="instr-toolbar imk-toolbar">
            <div className="rec-search">
              <Icon name="search" size={15} />
              <input
                id="mk-search"
                placeholder="Cari mata kuliah, kelas, atau pengajar…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari mata kuliah"
              />
            </div>
            <div className="instr-toolbar-meta">
              <span className="rec-toolbar-count instr-toolbar-count">
                Menampilkan {visible.length} dari {myCourses.length} mata kuliah
              </span>
              {search && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSearch("")}>
                  Reset
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <section className="imk-section-list" aria-label="Daftar mata kuliah">
        {loading ? (
          <div className="imk-grid">
            {[0, 1].map((i) => (
              <div key={i} className="imk-card is-skeleton" aria-hidden="true">
                <div className="skeleton" style={{ width: "30%", height: 18 }} />
                <div className="skeleton" style={{ width: "80%", height: 26 }} />
                <div className="skeleton" style={{ width: "100%", height: 70 }} />
              </div>
            ))}
          </div>
        ) : myCourses.length === 0 ? (
          <div className="empty instr-empty">
            <Icon name="book" size={28} />
            <p className="empty-title">Belum ada mata kuliah</p>
            <p className="empty-text">
              Anda belum tercatat sebagai instruktur atau asisten dosen pada mata kuliah aktif.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty instr-empty">
            <Icon name="search" size={26} />
            <p className="empty-title">Tidak ada hasil</p>
            <p className="empty-text">Tidak ada mata kuliah yang cocok dengan pencarian Anda.</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSearch("")}>
              Hapus pencarian
            </button>
          </div>
        ) : (
          <div className="imk-grid">
            {visible.map((course) => {
              const stats = sessionStats.get(course.id);
              const hadirPct = stats?.total
                ? Math.round((stats.hadir / stats.total) * 100)
                : 0;
              const peran = peranCourse(course);
              const jadwal = jadwalOf(course);
              const shownJadwal = jadwal.slice(0, 3);
              const team = sortPengajar([...course.team]);
              const teamShown = team.slice(0, 4);
              const todaySchedule = course.jadwalHariIni[0];
              return (
                <button
                  key={course.id}
                  type="button"
                  className="imk-card"
                  onClick={() => setDetailCourse(course)}
                  aria-label={`Lihat detail ${cleanText(course.nama)}`}
                >
                  <span className="imk-card-top">
                    <span className="imk-kode">{cleanText(course.kode)}</span>
                    <span className="imk-card-meta">
                      {todaySchedule && (
                        <span className="imk-today">
                          <span className="imk-today-dot" aria-hidden="true" />
                          Hari ini
                        </span>
                      )}
                      <RoleBadge peran={peran} />
                    </span>
                  </span>

                  <span className="imk-card-heading">
                    <span className="imk-name">{cleanText(course.nama)}</span>
                    <span className="imk-dosen">
                      <Icon name="staff" size={13} />
                      {course.dosen?.nama
                        ? `Dosen ${cleanText(course.dosen.nama)}`
                        : "Dosen pengampu belum ditentukan"}
                    </span>
                  </span>

                  <span className="imk-card-body">
                    <span className="imk-col">
                      <span className="imk-label">Jadwal kelas</span>
                      <span className="imk-schedule">
                        {shownJadwal.map((item) => (
                          <span key={item.id} className="imk-schedule-row">
                            <span className="imk-kelas">{item.kelas}</span>
                            <span className="imk-slot">
                              <span className="imk-waktu">
                                {item.hari != null
                                  ? `${HARI[item.hari] ?? "-"} ${item.jamMulai}–${item.jamSelesai}`
                                  : "Jadwal belum diatur"}
                              </span>
                              <span className="imk-lab">{item.labKode || "Lab belum diatur"}</span>
                            </span>
                          </span>
                        ))}
                        {jadwal.length > shownJadwal.length && (
                          <span className="imk-schedule-more">
                            +{jadwal.length - shownJadwal.length} kelas lain
                          </span>
                        )}
                        {jadwal.length === 0 && (
                          <span className="imk-schedule-more">Belum ada kelas</span>
                        )}
                      </span>
                    </span>

                    <span className="imk-col imk-col-side">
                      <span className="imk-label">Tim pengajar</span>
                      <span className="imk-team">
                        <span className="imk-avatars" aria-hidden="true">
                          {teamShown.map((member) => (
                            <span key={member.id} className="imk-avatar" title={member.nama}>
                              {initials(member.nama)}
                            </span>
                          ))}
                          {team.length > teamShown.length && (
                            <span className="imk-avatar is-more">
                              +{team.length - teamShown.length}
                            </span>
                          )}
                        </span>
                        <span className="imk-team-note">
                          {team.length} pengajar
                          {course.asistenCount > 0 ? ` · ${course.asistenCount} asisten` : ""}
                        </span>
                      </span>

                      <span className="imk-attendance">
                        <span className="imk-attendance-head">
                          <span className="imk-label">Kehadiran</span>
                          <span className={`badge ${attendanceBadge(stats?.total || 0, hadirPct)}`}>
                            {stats?.total ? `${hadirPct}%` : "Belum ada"}
                          </span>
                        </span>
                        <span className="imk-bar" aria-hidden="true">
                          <span style={{ width: `${hadirPct}%` }} />
                        </span>
                        <span className="imk-attendance-note">
                          {stats?.total
                            ? `${stats.hadir}/${stats.total} catatan hadir`
                            : "Belum ada catatan absensi"}
                        </span>
                      </span>
                    </span>
                  </span>

                  <span className="imk-foot">
                    <span className="imk-foot-note">
                      {stats?.sesi
                        ? `${stats.sesi} sesi${stats.lastTanggal ? ` · terakhir ${formatTanggal(stats.lastTanggal)}` : ""}`
                        : "Belum ada sesi tercatat"}
                    </span>
                    <span className="imk-detail">
                      Lihat detail <Icon name="chevron" size={14} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {detailCourse && (
        <Modal
          open
          onClose={() => setDetailCourse(null)}
          eyebrow={`${cleanText(detailCourse.kode)} · ${
            peranCourse(detailCourse) === "INSTRUKTUR" ? "Anda instruktur" : "Anda asisten dosen"
          }`}
          title={cleanText(detailCourse.nama)}
          subtitle={
            detailCourse.dosen?.nama
              ? `Dosen pengampu ${cleanText(detailCourse.dosen.nama)}`
              : "Dosen pengampu belum ditentukan"
          }
          size="xl"
          footer={
            <>
              <Link href="/schedules" className="btn btn-secondary">
                <Icon name="calendar" size={14} /> Jadwal lab
              </Link>
              <Link href="/attendance" className="btn btn-primary">
                <Icon name="qr" size={14} /> Kelola absensi
              </Link>
              <button type="button" className="btn btn-ghost" onClick={() => setDetailCourse(null)}>
                Tutup
              </button>
            </>
          }
        >
          <div className="imd">
            <div className="imd-stats">
              <div className="imd-stat">
                <span className="imd-stat-label">Kelas</span>
                <strong className="imd-stat-value">{detailCourse.kelas.length}</strong>
              </div>
              <div className="imd-stat">
                <span className="imd-stat-label">Sesi tercatat</span>
                <strong className="imd-stat-value">{detailSessions.length}</strong>
              </div>
              <div className="imd-stat">
                <span className="imd-stat-label">Kehadiran</span>
                <strong className="imd-stat-value">
                  {detailStat?.total ? `${detailPct}%` : "—"}
                </strong>
              </div>
              <div className="imd-stat">
                <span className="imd-stat-label">Tervalidasi KM</span>
                <strong className="imd-stat-value">
                  {detailValidated}
                  <span className="imd-stat-fraction">/{detailSessions.length}</span>
                </strong>
              </div>
            </div>

            <div className="imd-grid">
              <section className="imd-section" aria-labelledby="imd-jadwal-title">
                <h3 id="imd-jadwal-title" className="imd-title">
                  Jadwal kelas
                </h3>
                <div className="imd-list">
                  {detailJadwal.map((item) => (
                    <div key={item.id} className="imd-schedule-row">
                      <span className="imd-kelas">{item.kelas}</span>
                      <span className="imd-schedule-main">
                        <strong>
                          {item.hari != null
                            ? `${HARI[item.hari] ?? "-"}, ${item.jamMulai}–${item.jamSelesai}`
                            : "Jadwal belum diatur"}
                        </strong>
                        <span>{item.labKode || "Lab belum ditentukan"}</span>
                      </span>
                      <Link
                        href={`/attendance/class/${detailCourse.id}/${encodeURIComponent(item.kelas)}`}
                        className="btn btn-ghost btn-sm"
                      >
                        Buka kelas
                      </Link>
                    </div>
                  ))}
                  {detailJadwal.length === 0 && (
                    <p className="imd-empty">Belum ada kelas yang dijadwalkan.</p>
                  )}
                </div>
              </section>

              <section className="imd-section" aria-labelledby="imd-team-title">
                <h3 id="imd-team-title" className="imd-title">
                  Tim pengajar
                </h3>
                <div className="imd-list">
                  {detailTeam.map((member) => (
                    <div key={member.id} className="imd-team-row">
                      <span className="imd-avatar" aria-hidden="true">
                        {initials(member.nama)}
                      </span>
                      <span className="imd-team-main">
                        <strong>{cleanText(member.nama)}</strong>
                        <span>
                          {member.peran === "INSTRUKTUR"
                            ? member.email
                            : member.nim || member.email}
                        </span>
                      </span>
                      <RoleBadge peran={member.peran} />
                    </div>
                  ))}
                  {detailTeam.length === 0 && (
                    <p className="imd-empty">Belum ada tim pengajar.</p>
                  )}
                </div>
              </section>
            </div>

            <section className="imd-section" aria-labelledby="imd-session-title">
              <div className="imd-section-head">
                <h3 id="imd-session-title" className="imd-title">
                  Riwayat sesi terbaru
                </h3>
                <span className="imd-section-note">
                  {detailSessions.length} sesi pada periode aktif
                </span>
              </div>
              {detailSessions.length === 0 ? (
                <p className="imd-empty">Belum ada sesi absensi untuk mata kuliah ini.</p>
              ) : (
                <div className="imd-list">
                  {detailSessions.slice(0, 6).map((session) => {
                    const fully = session.total > 0 && session.validated >= session.total;
                    const partial = session.validated > 0 && !fully;
                    const parts = dateParts(session.tanggal);
                    return (
                      <div key={session.key} className="imd-session">
                        <span className="imd-date" aria-hidden="true">
                          <strong>{parts.day}</strong>
                          <span>{parts.month}</span>
                        </span>
                        <span className="imd-session-main">
                          <strong>Pertemuan {session.pertemuanKe ?? "-"}</strong>
                          <span>
                            Kelas {session.kelas} · {session.jamMulai}–{session.jamSelesai}
                            {session.labKode ? ` · ${session.labKode}` : ""}
                          </span>
                        </span>
                        <span className="imd-session-side">
                          <span className="imd-session-count">
                            {session.hadir}/{session.total} hadir
                          </span>
                          <span
                            className={`badge ${
                              fully
                                ? "badge-success"
                                : partial
                                  ? "badge-warning"
                                  : "badge-plain"
                            }`}
                          >
                            {fully ? "Tervalidasi KM" : partial ? "Sebagian" : "Menunggu KM"}
                          </span>
                          <Link
                            href={`/attendance/class/${detailCourse.id}/${encodeURIComponent(session.kelas)}`}
                            className="btn btn-secondary btn-sm"
                          >
                            Buka
                          </Link>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </Modal>
      )}
    </div>
  );
}
