"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@inertiajs/react";
import { Icon } from "@/components/Icon";
import { downloadExcel } from "@/lib/export";
import { initials } from "@/lib/format";
import {
  loadKaprodiRecap,
  prodiLabel,
  type RecapCourse,
  type RecapData,
} from "@/lib/kaprodi-recap";

type Props = {
  /** Hanya diisi kaprodi untuk memilih prodi. */
  prodiId?: string;
  eyebrow?: string;
  title?: string;
  /** Saat disematkan di dasbor lain, rekap memakai h2 agar hanya ada satu h1. */
  titleAs?: "h1" | "h2";
  backHref?: string;
  backLabel?: string;
  /** Query tambahan pada tautan detail. */
  detailQuery?: string;
};

export default function KaprodiAttendanceRecap({
  prodiId,
  eyebrow = "Rekap Kepala Prodi",
  title = "Rekap Absensi Instruktur",
  titleAs = "h1",
  backHref = "/kaprodi",
  backLabel = "Dasbor prodi",
  detailQuery = "",
}: Props) {
  const [data, setData] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [cari, setCari] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [kelasFilter, setKelasFilter] = useState("");
  const [hanyaTercatat, setHanyaTercatat] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      setData(await loadKaprodiRecap(prodiId));
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat rekap absensi.");
    } finally {
      setLoading(false);
    }
  }, [prodiId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const sourceCourses = useMemo(
    () => (courseFilter ? (data?.courses || []).filter((c) => c.id === courseFilter) : data?.courses || []),
    [data, courseFilter],
  );

  const classOptions = useMemo(() => {
    const names = new Set<string>();
    sourceCourses.forEach((c) => c.classes.forEach((k) => names.add(k.kelas)));
    return [...names].sort((a, b) => a.localeCompare(b, "id", { numeric: true }));
  }, [sourceCourses]);

  const courses = useMemo(() => {
    const term = cari.trim().toLowerCase();
    return sourceCourses.filter((course) => {
      if (kelasFilter && !course.classes.some((k) => k.kelas === kelasFilter)) return false;
      if (hanyaTercatat && !course.pertemuanCount) return false;
      if (!term) return true;
      const haystack = [
        course.kode,
        course.nama,
        course.instruktur?.nama || "",
        course.asisten.map((a) => a.nama).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [sourceCourses, cari, kelasFilter, hanyaTercatat]);

  const summary = data?.summary;

  function exportExcel() {
    if (!data) return;
    const rows = data.courses.map((course) => ({
      "Program studi": data.prodi?.nama || "",
      "Kode MK": course.kode,
      "Mata kuliah": course.nama,
      Instruktur: course.instruktur?.nama || "",
      "Kelas tercatat": `${course.kelasTercatat}/${course.kelasCount}`,
      Pertemuan: course.pertemuanCount,
      Hadir: course.hadir,
      "Tidak hadir": course.tidakHadir,
      "Tingkat kehadiran (%)": course.hadirRate,
    }));
    void downloadExcel(`rekap-absensi-${new Date().toISOString().slice(0, 10)}.xlsx`, rows, {
      title: "Rekap Kehadiran per Mata Kuliah",
      subtitle: `${data.prodi?.nama || "Semua program studi"} · diunduh ${new Date().toLocaleDateString("id-ID")}`,
      columns: [
        { key: "Program studi", header: "Program studi", width: 24 },
        { key: "Kode MK", header: "Kode MK", width: 12 },
        { key: "Mata kuliah", header: "Mata kuliah", width: 34 },
        { key: "Instruktur", header: "Instruktur", width: 24 },
        { key: "Kelas tercatat", header: "Kelas tercatat", width: 14, align: "center" },
        { key: "Pertemuan", header: "Pertemuan", width: 11 },
        { key: "Hadir", header: "Hadir", width: 9 },
        { key: "Tidak hadir", header: "Tidak hadir", width: 11 },
        { key: "Tingkat kehadiran (%)", header: "Kehadiran", width: 12 },
      ],
    });
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            {eyebrow}
          </p>
          {titleAs === "h2" ? (
            <h2 className="page-title">{title}</h2>
          ) : (
            <h1 className="page-title">{title}</h1>
          )}
          <p className="page-subtitle">
            Kehadiran tim pengajar yang dicatat instruktur per mata kuliah dan kelas{prodiLabel(data?.prodi?.nama)}.
            Setiap pertemuan perlu divalidasi kaprodi sebelum masuk insentif.
          </p>
        </div>
        <div className="page-actions">
          <Link href={backHref} className="btn btn-secondary">
            <span style={{ display: "inline-flex", alignItems: "center", transform: "rotate(-90deg)" }}>
              <Icon name="chevron" size={14} />
            </span>{" "}
            {backLabel}
          </Link>
        </div>
      </div>

      {msg && <div className="alert alert-danger">{msg}</div>}

      {loading && !data ? (
        <div className="ops-strip reveal">
          {[0, 1, 2, 3].map((i) => (
            <div className="ops-stat" key={i}>
              <div className="skeleton" style={{ width: "55%" }} />
              <div className="skeleton" style={{ width: "35%", height: 26, marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : (
        data && (
          <>
            <div className="ops-strip reveal">
              <div className="ops-stat">
                <span className="ops-stat-label">
                  <Icon name="book" size={14} /> Mata Kuliah Tercatat
                </span>
                <span className="ops-stat-value">
                  {summary?.mataKuliahTercatat || 0}
                  <span className="krec-stat-den">/{summary?.mataKuliah || 0}</span>
                </span>
                <span className="ops-stat-note">dari total mata kuliah prodi</span>
              </div>
              <div className="ops-stat">
                <span className="ops-stat-label">
                  <Icon name="staff" size={14} /> Kelas Tercatat
                </span>
                <span className="ops-stat-value">
                  {summary?.kelasTercatat || 0}
                  <span className="krec-stat-den">/{summary?.kelas || 0}</span>
                </span>
                <span className="ops-stat-note">dari total kelas prodi</span>
              </div>
              <div className="ops-stat">
                <span className="ops-stat-label">
                  <Icon name="attendance" size={14} /> Pertemuan Tercatat
                </span>
                <span className="ops-stat-value">{summary?.pertemuan || 0}</span>
                <span className="ops-stat-note">
                  {summary?.siapInsentif || 0} siap insentif · {summary?.kaprodiValidated || 0} disetujui kaprodi
                </span>
              </div>
              <div className="ops-stat">
                <span className="ops-stat-label">
                  <Icon name="check" size={14} /> Tingkat Kehadiran
                </span>
                <span className="ops-stat-value">{summary?.hadirRate || 0}%</span>
                <span className="ops-stat-note">
                  {summary?.hadir || 0} hadir · {summary?.tidakHadir || 0} tidak hadir
                </span>
              </div>
            </div>

            <div className="card reveal reveal-2">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Rekap per Mata Kuliah &amp; Kelas</h2>
                  <p className="card-note">
                    Pilih mata kuliah untuk melihat rekap kelas, lalu buka kelas untuk melihat pertemuan dan kehadiran
                    tim pengajar.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void exportExcel()}
                    disabled={!data?.courses.length}
                  >
                    <Icon name="report" size={14} /> Ekspor Excel
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
                    <Icon name="refresh" size={14} /> Muat ulang
                  </button>
                </div>
              </div>

              <div className="krec-tools">
                <div className="field krec-search">
                  <label htmlFor="krec-cari">Cari mata kuliah atau pengajar</label>
                  <input
                    id="krec-cari"
                    className="input"
                    value={cari}
                    onChange={(e) => setCari(e.target.value)}
                    placeholder="Kode, nama, instruktur, asisten"
                  />
                </div>
                <div className="field krec-filter">
                  <label htmlFor="krec-mk">Mata kuliah</label>
                  <select
                    id="krec-mk"
                    className="input"
                    value={courseFilter}
                    onChange={(e) => {
                      setCourseFilter(e.target.value);
                      setKelasFilter("");
                    }}
                  >
                    <option value="">Semua mata kuliah</option>
                    {(data.courses || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.kode} - {c.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field krec-filter">
                  <label htmlFor="krec-kelas">Kelas</label>
                  <select
                    id="krec-kelas"
                    className="input"
                    value={kelasFilter}
                    onChange={(e) => setKelasFilter(e.target.value)}
                  >
                    <option value="">Semua kelas</option>
                    {classOptions.map((kelas) => (
                      <option key={kelas} value={kelas}>
                        Kelas {kelas}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="check-row" htmlFor="krec-tercatat">
                  <input
                    id="krec-tercatat"
                    type="checkbox"
                    checked={hanyaTercatat}
                    onChange={(e) => setHanyaTercatat(e.target.checked)}
                  />
                  <span>Hanya yang sudah ada catatan</span>
                </label>
                <span className="krec-filter-note" style={{ marginTop: "auto" }}>
                  Menampilkan {courses.length} dari {data.courses.length} mata kuliah
                </span>
              </div>

              {courses.length === 0 ? (
                <div className="empty" style={{ padding: 28 }}>
                  <Icon name="attendance" size={24} />
                  <p className="empty-title">
                    {data.courses.length === 0 ? "Belum ada mata kuliah" : "Tidak ada yang cocok"}
                  </p>
                  <p className="empty-text">
                    {data.courses.length === 0
                      ? "Tambahkan mata kuliah untuk prodi ini agar rekap absensi dapat tampil."
                      : "Ubah kata kunci, mata kuliah, atau kelas yang dipilih."}
                  </p>
                </div>
              ) : (
                <div className="krec-card-grid">
                  {courses.map((course) => (
                    <CourseCard key={course.id} course={course} detailQuery={detailQuery} />
                  ))}
                </div>
              )}
            </div>
          </>
        )
      )}
    </>
  );
}

function CourseCard({ course, detailQuery = "" }: { course: RecapCourse; detailQuery?: string }) {
  return (
    <Link
      href={`/attendance/rekap/${course.id}${detailQuery}`}
      className="krec-course-card"
      aria-label={`Lihat rekap ${course.kode} - ${course.nama}`}
    >
      <div className="krec-card-top">
        <span className="krec-card-kode">{course.kode}</span>
      </div>
      <h3 className="krec-card-title">{course.nama}</h3>

      <div className="krec-person krec-card-person">
        <span className="krec-avatar" aria-hidden="true">
          {initials(course.instruktur?.nama || "-")}
        </span>
        <span>
          <strong>{course.instruktur?.nama || "Belum ada instruktur"}</strong>
          <span className="krec-sub">
            {course.asisten.length ? `+${course.asisten.length} asisten dosen` : "Tanpa asisten dosen"}
          </span>
        </span>
      </div>

      <div className="krec-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={course.hadirRate}>
        <span style={{ width: `${course.hadirRate}%` }} />
      </div>

      <div className="krec-card-stats">
        <div>
          <span>Kelas tercatat</span>
          <strong>
            {course.kelasTercatat}
            <span className="krec-stat-den">/{course.kelasCount}</span>
          </strong>
        </div>
        <div>
          <span>Pertemuan</span>
          <strong>{course.pertemuanCount}</strong>
        </div>
        <div>
          <span>Hadir</span>
          <strong>{course.hadirRate}%</strong>
        </div>
      </div>

      <div className="krec-card-foot">
        <span>Lihat detail kelas</span>
        <Icon name="chevron" size={14} />
      </div>
    </Link>
  );
}
