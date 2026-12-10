"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { RoleBadge } from "@/components/RoleBadge";
import { attendanceBadge, formatTanggal, initials } from "@/lib/format";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];


type Course = {
  id: string;
  kode: string;
  nama: string;
  instrukturId: string | null;
  asistenIds: string[];
  kelas: string[];
  dosen?: { nama: string } | null;
  kelasDetail: Array<{
    id: string;
    kelas: string;
    hari: number;
    jamMulai: string;
    jamSelesai: string;
    labKode: string | null;
  }>;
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

/** Halaman instruktur: daftar mata kuliah yang diampu dengan panel kehadiran per sesi. */
export default function MatakuliahSayaPage() {
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<SessionGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const router = useRouter();

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const [meRes, courseRes, sessionRes] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<Course[]>("/attendance/instruktur/courses"),
        api<SessionGroup[]>("/attendance/instruktur/sessions"),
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
  }, [load]);

  const isInstruktur = me && me.role === "INSTRUKTUR";
  const isAsdos = me && me.role === "ASISTEN_DOSEN";
  const myId = me?.id;

  // Mahasiswa (USER tanpa role INSTRUKTUR/ASISTEN_DOSEN) tidak boleh mengakses halaman ini
  useEffect(() => {
    if (me && me.role === "USER" && !isInstruktur && !isAsdos) {
      router.replace("/dashboard?denied=1");
    }
  }, [me, isInstruktur, isAsdos, router]);

  /** Hanya tampilkan mata kuliah yang relevan dengan peran login:
   *  Instruktur hanya melihat mata kuliah yang diampunya langsung,
   *  Asisten Dosen hanya melihat mata kuliah yang diassistennya.
   */
  const myCourses = useMemo(() => {
    if (!courses) return [];
    if (isInstruktur) {
      return courses.filter((c) => c.instrukturId === myId);
    }
    if (isAsdos) {
      return courses.filter(
        (c) =>
          c.team.some((member) => member.peran === "ASISTEN_DOSEN" && member.id === myId) ||
          (c.asistenIds || []).includes(myId),
      );
    }
    return courses;
  }, [courses, isInstruktur, isAsdos, myId]);

  const sessionStats = useMemo(() => {
    const map = new Map<string, { total: number; hadir: number; validated: number; lastTanggal: string | null }>();
    for (const s of sessions) {
      if (!map.has(s.mataKuliahId)) {
        map.set(s.mataKuliahId, { total: 0, hadir: 0, validated: 0, lastTanggal: null });
      }
      const st = map.get(s.mataKuliahId)!;
      st.total += s.total;
      st.hadir += s.hadir;
      st.validated += s.validated;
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


  return (
    <div className="instr-page">
      <div className="page-header instr-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            Panel {isAsdos ? "asisten dosen" : "instruktur"} · Data pengajaran
          </p>
          <h1 className="page-title">Mata kuliah saya</h1>
          <p className="page-subtitle">
            Daftar mata kuliah yang Anda ampu atau asisteni, lengkap dengan jadwal, tim pengajar,
            dan ringkasan absensi per mata kuliah.
          </p>
        </div>
        <div className="page-actions">
          {isInstruktur && (
            <Link href="/attendance" className="btn">
              <Icon name="qr" size={16} /> Buat sesi absensi
            </Link>
          )}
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
                <Icon name="book" size={14} /> Total mata kuliah
              </span>
              <span className="ops-stat-value">{courses.length}</span>
              <span className="ops-stat-note">mata kuliah aktif</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="staff" size={14} /> Sebagai instruktur
              </span>
              <span className="ops-stat-value">{asInstruktur}</span>
              <span className="ops-stat-note">pengampu langsung</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="users" size={14} /> Sebagai asisten
              </span>
              <span className="ops-stat-value">{asAsisten}</span>
              <span className="ops-stat-note">mendampingi pengampu</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="attendance" size={14} /> Kehadiran
              </span>
              <span className="ops-stat-value">{rataHadir}%</span>
              <span className="ops-stat-note">
                {totalHadir}/{totalCatatan} dari {totalSesi} sesi
              </span>
            </div>
          </div>

          <div className="instr-toolbar">
            <div className="rec-search">
              <Icon name="search" size={15} />
              <input
                id="mk-search"
                placeholder="Cari kode, nama mata kuliah, atau kelas…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari mata kuliah"
              />
            </div>
            <div className="instr-toolbar-meta">
              <span className="rec-toolbar-count instr-toolbar-count">
                Menampilkan {visible.length} dari {courses.length} mata kuliah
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

      <section className="card card-flush instr-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Daftar mata kuliah</h2>
            <p className="card-note">
              Setiap kartu merangkum kelas, jadwal, tim pengajar, dan capaian kehadiran.
            </p>
          </div>
          <span className="instr-toolbar-count">{visible.length} mata kuliah</span>
        </div>
        <div className="instr-card-body">
          {loading ? (
            <div className="imk-grid">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="imk-card">
                  <div className="skeleton" style={{ width: "35%", height: 18 }} />
                  <div className="skeleton" style={{ width: "85%", height: 24 }} />
                  <div className="skeleton" style={{ width: "100%", height: 48 }} />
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
                const peran =
                  course.team.find((member) => member.id === myId)?.peran ??
                  (course.instrukturId === myId ? "INSTRUKTUR" : "ASISTEN_DOSEN");
                const instruktur = course.team.find(
                  (member) => member.peran === "INSTRUKTUR",
                );
                const asisten = course.team.filter(
                  (member) => member.peran === "ASISTEN_DOSEN",
                );
                const jadwal = course.kelasDetail?.length
                  ? course.kelasDetail
                  : course.kelas.map((nama) => ({
                      id: `${course.id}-${nama}`,
                      kelas: nama,
                      hari: null,
                      jamMulai: "",
                      jamSelesai: "",
                      labKode: null,
                    }));
                const shownJadwal = jadwal.slice(0, 4);
                return (
                  <article key={course.id} className="imk-card">
                    <header className="imk-top">
                      <span className="imk-kode">{course.kode}</span>
                      <RoleBadge peran={peran} />
                    </header>
                    <h3 className="imk-name">{course.nama}</h3>
                    {course.dosen?.nama && (
                      <p className="imk-dosen">
                        <Icon name="staff" size={13} /> Dosen: {course.dosen.nama}
                      </p>
                    )}

                    <div className="imk-section">
                      <span className="imk-label">Kelas · jadwal</span>
                      <div className="imk-chip-row">
                        {shownJadwal.map((item) => (
                          <span key={item.id} className="imk-chip">
                            <strong>{item.kelas}</strong>
                            {item.hari != null && (
                              <span>
                                {HARI[item.hari] ?? "-"} {item.jamMulai}–{item.jamSelesai}
                              </span>
                            )}
                            {item.labKode && <span className="imk-chip-lab">{item.labKode}</span>}
                          </span>
                        ))}
                        {jadwal.length > shownJadwal.length && (
                          <span className="imk-chip is-muted">
                            +{jadwal.length - shownJadwal.length} kelas lain
                          </span>
                        )}
                        {jadwal.length === 0 && (
                          <span className="imk-chip is-muted">Belum ada kelas</span>
                        )}
                      </div>
                    </div>

                    <div className="imk-section">
                      <span className="imk-label">Tim pengajar</span>
                      <div className="imk-team">
                        <span className="imk-person">
                          <span className="imk-avatar" aria-hidden="true">
                            {initials(instruktur?.nama || "?")}
                          </span>
                          <span className="imk-person-name">
                            {instruktur?.nama || "Belum ada instruktur"}
                          </span>
                        </span>
                        {asisten.length > 0 && (
                          <span className="imk-chip is-muted">
                            +{asisten.length} asisten dosen
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="imk-section">
                      <div className="imk-attendance-head">
                        <span className="imk-label">Kehadiran</span>
                        <span className={`badge ${attendanceBadge(stats?.total || 0, hadirPct)}`}>
                          {stats?.total ? `${hadirPct}%` : "Belum ada sesi"}
                        </span>
                      </div>
                      <div className="imk-bar" aria-hidden="true">
                        <span style={{ width: `${hadirPct}%` }} />
                      </div>
                      <span className="imk-attendance-note">
                        {stats?.total
                          ? `${stats.hadir}/${stats.total} catatan hadir`
                          : "Belum ada catatan absensi"}
                        {stats?.lastTanggal
                          ? ` · sesi terakhir ${formatTanggal(stats.lastTanggal)}`
                          : ""}
                      </span>
                    </div>

                    <footer className="imk-foot">
                      {isInstruktur ? (
                        <Link href="/attendance" className="btn btn-secondary btn-sm">
                          <Icon name="qr" size={13} /> Kelola absensi
                        </Link>
                      ) : (
                        <Link href="/attendance" className="btn btn-ghost btn-sm">
                          <Icon name="attendance" size={13} /> Lihat absensi
                        </Link>
                      )}
                      <Link href="/schedules" className="btn btn-ghost btn-sm">
                        <Icon name="calendar" size={13} /> Jadwal
                      </Link>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

    </div>
  );
}
