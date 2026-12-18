"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, getSelectedPeriodeId, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { cleanText, formatTanggal } from "@/lib/format";

type CourseOption = {
  id: string;
  kode: string;
  nama: string;
  instrukturId: string | null;
  asistenNama?: string[];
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

/**
 * Halaman daftar kelas instruktur. Kelas dikelompokkan per mata kuliah agar
 * instruktur dengan banyak kelas bisa langsung melihat kelompokannya.
 * Riwayat dan pembuatan sesi berada di halaman kelas masing-masing.
 */
export default function InstrukturAttendance() {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [history, setHistory] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const deepLinkDone = useRef(false);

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
    deepLinkDone.current = true;
    router.replace(
      `/attendance/class/${target.mataKuliahId}/${encodeURIComponent(target.kelas)}?${params.toString()}`,
    );
  }, [historyLoading, courses.length, history, router]);

  useEffect(() => {
    // Hanya redirect jika user sudah teridentifikasi tapi bukan instruktur.
    // Jika me masih null (sesi belum terbaca), biarkan loading berjalan.
    if (me && !["INSTRUKTUR", "ADMIN_SYSTEM"].includes(me?.role)) {
      const role = me?.role;
      router.replace(
        role === "KAPRODI"
          ? "/kaprodi?denied=1"
          : "/dashboard?denied=1",
      );
    }
  }, [me, router]);

  // Urutkan mata kuliah yang memiliki jadwal hari ini di depan, lalu nama.
  const orderedCourses = useMemo(() => {
    return [...courses].sort((a, b) => {
      const aToday = a.jadwalHariIni.length > 0;
      const bToday = b.jadwalHariIni.length > 0;
      if (aToday !== bToday) return aToday ? -1 : 1;
      return a.nama.localeCompare(b.nama) || a.kode.localeCompare(b.kode);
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

  const totalClasses = orderedCourses.reduce(
    (sum, c) => sum + c.kelas.length,
    0,
  );
  const totalHadir = history.reduce((sum, h) => sum + h.hadir, 0);
  const totalCatatan = history.reduce((sum, h) => sum + h.total, 0);
  const todayClasses = orderedCourses.reduce(
    (sum, c) => sum + c.jadwalHariIni.length,
    0,
  );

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
          <span className="ops-stat-value">{totalClasses}</span>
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
            {history.filter((h) => h.total > h.validated).length}
          </span>
          <span className="ops-stat-note">Sesi dengan catatan belum tervalidasi KM</span>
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
          <span className="class-picker-count">{totalClasses} kelas</span>
        </div>

        {loading ? (
          <div className="class-card-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="class-card-skeleton skeleton" style={{ height: 128 }} />
            ))}
          </div>
        ) : orderedCourses.length === 0 ? (
          <div className="empty" style={{ padding: 36, textAlign: "center" }}>
            <Icon name="book" size={22} />
            <p className="empty-title">Belum ada kelas</p>
            <p className="empty-text">
              Kelas akan muncul setelah Anda ditugaskan pada mata kuliah.
            </p>
          </div>
        ) : (
          <>
            {orderedCourses.map((course) => {
              const kelasList = [...course.kelas].sort((a, b) =>
                a.localeCompare(b),
              );
              const todaySet = new Set(
                course.jadwalHariIni.map((j) => j.kelas),
              );
              return (
                <div key={course.id} className="class-course-group">
                  <div className="class-course-head">
                    <div className="class-course-identity">
                      <span className="class-course-code">
                        {cleanText(course.kode)}
                      </span>
                      <strong className="class-course-name">
                        {cleanText(course.nama)}
                      </strong>
                    </div>
                    <div className="class-course-meta">
                      <span className="class-course-label">
                        <Icon name="users" size={12} />
                        {course.team.length} pengajar
                      </span>
                      <span className="class-course-label">
                        <Icon name="book" size={12} />
                        {course.kelas.length} kelas
                      </span>
                    </div>
                  </div>
                  <div className="class-course-body">
                    {kelasList.map((kelas) => {
                      const sessions = sessionsForClass(course, kelas);
                      const todaySchedule = course.jadwalHariIni.find(
                        (j) => j.kelas === kelas,
                      );
                      const last = sessions[0];
                      const href = `/attendance/class/${course.id}/${encodeURIComponent(kelas)}`;
                      const isToday = todaySet.has(kelas);
                      return (
                        <Link
                          key={kelas}
                          href={href}
                          className={`class-card class-card--nested${isToday ? " class-card-today-link" : ""}`}
                          aria-label={`Buka kelas ${kelas} ${cleanText(course.nama)}`}
                        >
                          <span className="class-card-body">
                            <span className="class-card-top">
                              <span className="class-card-badge">{kelas}</span>
                              <span className="class-card-code">
                                {cleanText(course.kode)}
                              </span>
                            </span>
                            <strong className="class-card-title">
                              {cleanText(course.nama)}
                            </strong>
                            <span className="class-card-meta">
                              <span>
                                <Icon name="attendance" size={13} />
                                {sessions.length} sesi
                              </span>
                              <span>
                                <Icon name="users" size={13} />
                                {course.team.length} pengajar
                              </span>
                            </span>
                            <span className="class-card-foot">
                              {todaySchedule ? (
                                <span
                                  className={`class-card-schedule class-card-today`}
                                >
                                  <Icon name="clock" size={13} />
                                  {todaySchedule.jamMulai}-
                                  {todaySchedule.jamSelesai}
                                  {todaySchedule.labKode
                                    ? ` · ${todaySchedule.labKode}`
                                    : ""}
                                </span>
                              ) : (
                                <span
                                  className="class-card-schedule is-muted"
                                >
                                  {last
                                    ? `Sesi terakhir ${formatTanggal(
                                        last.tanggal,
                                      )}`
                                    : "Belum ada sesi"}
                                </span>
                              )}
                              <span className="class-card-go">
                                <Icon name="chevron" size={15} />
                              </span>
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </section>
    </div>
  );
}
