"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { StaffRoleTables, type CourseStaffItem } from "@/components/StaffRoleTables";
import { attendanceBadge } from "@/lib/format";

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

  const courseStaffItems = useMemo<CourseStaffItem[]>(
    () =>
      visible.map((course) => {
        const instruktur = course.team.find((member) => member.peran === "INSTRUKTUR" && member.nama);
        return {
          id: course.id,
          kode: course.kode,
          nama: course.nama,
          status: "AKTIF",
          instruktur: instruktur ? { id: instruktur.id, nama: instruktur.nama, nim: instruktur.nim } : null,
          dosen: course.dosen || null,
          kelas: (course.kelasDetail || []).map((kelas) => ({
            id: kelas.id,
            nama: kelas.kelas,
            hari: kelas.hari,
            jamMulai: kelas.jamMulai,
            jamSelesai: kelas.jamSelesai,
            lab: kelas.labKode,
          })),
          asisten: course.team
            .filter((member) => member.peran === "ASISTEN_DOSEN" && member.nama)
            .map((member) => ({ id: member.id, nama: member.nama, nim: member.nim })),
        };
      }),
    [visible],
  );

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
            <p className="card-note">Setiap mata kuliah tampil sekali dengan tim pengajar dan jadwal kelasnya.</p>
          </div>
        </div>
        <div className="instr-card-body">
          {loading ? (
            <div className="instr-empty">
              <div className="skeleton" style={{ width: "100%", height: 42 }} />
              <div className="skeleton" style={{ width: "80%", height: 42, marginTop: 8 }} />
            </div>
          ) : courses.length === 0 ? (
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
            <StaffRoleTables
              items={courseStaffItems}
              renderCourseMeta={(item) => {
                const course = visible.find((source) => source.id === item.id);
                if (!course) return null;
                const stats = sessionStats.get(course.id);
                const hadirPct = stats?.total ? Math.round((stats.hadir / stats.total) * 100) : 0;
                return (
                  <>
                    <span className={`badge ${attendanceBadge(stats?.total || 0, hadirPct)}`}>
                      {stats?.total ? `${hadirPct}% hadir` : "Belum ada sesi"}
                    </span>
                    {isInstruktur && (
                      <Link href="/attendance" className="btn btn-ghost btn-sm">
                        <Icon name="qr" size={13} /> Sesi
                      </Link>
                    )}
                    <Link href="/schedules" className="btn btn-ghost btn-sm">
                      <Icon name="calendar" size={13} /> Jadwal
                    </Link>
                  </>
                );
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
