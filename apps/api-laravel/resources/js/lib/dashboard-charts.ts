import type { RecapCourse, RecapData } from "@/lib/kaprodi-recap";
import type { BarItem } from "@/components/charts/BarChart";
import type { ChartSegment } from "@/components/charts/DonutGauge";
import type { StackedRow } from "@/components/charts/StackedBar";
import type { TrendPoint } from "@/components/charts/TrendChart";
import type { MultiLineSeries } from "@/components/charts/MultiLineChart";

/**
 * Adapter murni untuk diagram dashboard. Fungsi di sini tidak melakukan fetch:
 * semua angka berasal dari response API yang sudah dimuat halaman.
 */

export const CHART = {
  blue: "var(--petrol-600)",
  navy: "var(--petrol)",
  cyan: "var(--brand-cyan)",
  ok: "var(--ok)",
  signal: "var(--signal)",
  danger: "var(--danger)",
  muted: "var(--chart-muted)",
} as const;

const BOOKING_SPEC: Array<{ key: string; label: string; color: string }> = [
  { key: "DIAJUKAN", label: "Diajukan", color: CHART.signal },
  { key: "DISETUJUI", label: "Disetujui", color: CHART.ok },
  { key: "DITOLAK", label: "Ditolak", color: CHART.danger },
  { key: "DIBATALKAN", label: "Dibatalkan", color: CHART.muted },
];

const APPLICATION_SPEC: Array<{ key: string; label: string; color: string }> = [
  { key: "PROSES", label: "Proses", color: CHART.signal },
  { key: "DITERIMA", label: "Diterima", color: CHART.ok },
  { key: "DITOLAK", label: "Ditolak", color: CHART.danger },
];

const ASSET_SPEC: Array<{ key: string; label: string; color: string }> = [
  { key: "BAIK", label: "Baik", color: CHART.ok },
  { key: "PERLU_PERAWATAN", label: "Perlu perawatan", color: CHART.signal },
  { key: "RUSAK", label: "Rusak", color: CHART.danger },
  { key: "DIHAPUSKAN", label: "Dihapuskan", color: CHART.muted },
];

function toSegments(
  counts: Record<string, number>,
  spec: Array<{ key: string; label: string; color: string }>,
): ChartSegment[] {
  return spec.map((item) => ({
    key: item.key,
    label: item.label,
    value: Math.max(0, Number(counts[item.key] || 0)),
    color: item.color,
  }));
}

function countField(items: any[], field: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items || []) {
    const key = item?.[field];
    if (!key) continue;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/* ------------------------------- umum ------------------------------- */

export function bookingStatusSegments(source: Record<string, number> | any[]): ChartSegment[] {
  const counts = Array.isArray(source) ? countField(source, "status") : source || {};
  return toSegments(counts, BOOKING_SPEC);
}

export function applicationStatusSegments(applications: any[]): ChartSegment[] {
  return toSegments(countField(applications, "status"), APPLICATION_SPEC);
}

export function assetConditionSegments(room: {
  BAIK: number;
  PERLU_PERAWATAN: number;
  RUSAK: number;
  DIHAPUSKAN: number;
}): ChartSegment[] {
  return toSegments(room as Record<string, number>, ASSET_SPEC);
}

/* ------------------------------ kaprodi ----------------------------- */

export function attendanceSegments(summary: { hadir: number; tidakHadir: number }): ChartSegment[] {
  return [
    { key: "HADIR", label: "Hadir", value: summary.hadir || 0, color: CHART.ok },
    { key: "TIDAK_HADIR", label: "Tidak hadir", value: summary.tidakHadir || 0, color: CHART.danger },
  ];
}

export function courseAttendanceBars(courses: RecapCourse[], limit = 6): BarItem[] {
  return [...courses]
    .filter((course) => course.total > 0)
    .sort((a, b) => a.hadirRate - b.hadirRate)
    .slice(0, limit)
    .map((course) => ({
      key: course.id,
      label: course.kode || course.nama,
      value: course.hadirRate,
      valueLabel: `${course.hadirRate}%`,
      color: course.hadirRate < 80 ? CHART.signal : CHART.ok,
    }));
}

export function labAttendanceStacks(
  byLab: Map<string, { total: number; hadir: number }>,
): StackedRow[] {
  return [...byLab.entries()]
    .filter(([, value]) => value.total > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 8)
    .map(([kode, value]) => ({
      key: kode,
      label: kode,
      segments: [
        { key: "HADIR", label: "Hadir", value: value.hadir, color: CHART.ok },
        {
          key: "TIDAK_HADIR",
          label: "Tidak hadir",
          value: Math.max(0, value.total - value.hadir),
          color: CHART.danger,
        },
      ],
    }));
}

/**
 * Trend kehadiran tim pengajar per nomor pertemuan, digabung dari semua
 * mata kuliah prodi. Setiap titik = satu nomor pertemuan; nilai = persentase
 * hadir dari seluruh catatan pada pertemuan itu (lulus KM).
 */
export function courseAttendanceTrend(recap: RecapData | null, limit = 12): TrendPoint[] {
  const map = new Map<number, { total: number; hadir: number; labels: Set<string> }>();
  for (const course of recap?.courses || []) {
    for (const kls of course.classes || []) {
      for (const s of kls.sessions || []) {
        const no = s.pertemuanKe;
        if (no == null || s.total === 0) continue;
        let entry = map.get(no);
        if (!entry) {
          entry = { total: 0, hadir: 0, labels: new Set() };
          map.set(no, entry);
        }
        entry.total += s.total;
        entry.hadir += s.hadir;
        entry.labels.add(`${course.kode} · Kelas ${s.kelas}`);
      }
    }
  }
  const sorted = [...map.entries()].sort(([a], [b]) => a - b).slice(0, limit);
  return sorted.map(([no, { total, hadir, labels }]) => ({
    key: String(no),
    label: `P${no}`,
    value: total ? Math.round((hadir / total) * 100) : 0,
    title: `Pertemuan ${no} (${[...labels].slice(0, 4).join(", ")}${labels.size > 4 ? ", …" : ""})`,
  }));
}

/**
 * One series per mata kuliah: kehadiran tim pengajar per nomor pertemuan.
 * Tiap series = satu MK; titik-titik diurutkan P1, P2, …
 */
export function courseAttendanceSeries(recap: RecapData | null, limit = 12): MultiLineSeries[] {
  const COLORS = [
    "var(--petrol-600)",
    "var(--brand-cyan)",
    "var(--ok)",
    "var(--signal)",
    "var(--danger)",
    "var(--petrol)",
    "var(--chart-muted)",
  ];
  return (recap?.courses || [])
    .filter((c) => c.total > 0)
    .slice(0, 6)
    .map((course, ci) => {
      const byNo = new Map<number, { total: number; hadir: number }>();
      for (const kls of course.classes || []) {
        for (const s of kls.sessions || []) {
          const no = s.pertemuanKe;
          if (no == null || s.total === 0) continue;
          let e = byNo.get(no);
          if (!e) {
            e = { total: 0, hadir: 0 };
            byNo.set(no, e);
          }
          e.total += s.total;
          e.hadir += s.hadir;
        }
      }
      const points = [...byNo.entries()]
        .sort(([a], [b]) => a - b)
        .slice(0, limit)
        .map(([no, { total, hadir }]) => ({
          label: `P${no}`,
          value: total ? Math.round((hadir / total) * 100) : 0,
          title: `${course.kode} pertemuan ${no}`,
        }));
      return {
        key: course.id,
        label: `${course.kode}`,
        color: COLORS[ci % COLORS.length],
        points,
      };
    })
    .filter((s) => s.points.length > 0);
}

export function recapValidationProgress(recap: RecapData | null) {
  const total = Number(recap?.summary?.total || 0);
  const validated = (recap?.courses || []).reduce((sum, course) => sum + Number(course.validated || 0), 0);
  return {
    value: Math.min(validated, total),
    total,
    note: total ? `${Math.max(0, total - validated)} catatan menunggu validasi KM` : "Belum ada catatan absensi",
  };
}

/**
 * 4 segmen donut: status verifikasi per pertemuan.
 * KM: sudah/belum divalidasi KM (dari Σcourse.validated vs pertemuan).
 * Prodi: sudah/belum divalidasi kaprodi (dari summary.kaprodiValidated vs pertemuan).
 */
export function pertemuanVerificationSegments(recap: RecapData | null): ChartSegment[] {
  const total = Number(recap?.summary?.pertemuan || 0);
  const kaprodiValidated = Number(recap?.summary?.kaprodiValidated || 0);
  const kmValidated = (recap?.courses || []).reduce((sum, c) => sum + Number(c.validated || 0), 0);
  return [
    { key: "KM_SUDAH", label: "Sudah verifikasi KM", value: kmValidated, color: CHART.ok },
    { key: "KM_BELUM", label: "Belum verifikasi KM", value: Math.max(0, total - kmValidated), color: CHART.signal },
    { key: "PRODI_SUDAH", label: "Sudah verifikasi prodi", value: kaprodiValidated, color: CHART.navy },
    { key: "PRODI_BELUM", label: "Belum verifikasi prodi", value: Math.max(0, total - kaprodiValidated), color: CHART.muted },
  ];
}

/* ----------------------------- instruktur --------------------------- */

export function instructorCourseBars(
  stats: Map<string, { hadir: number; total: number }>,
  courses: Array<{ id: string; kode: string; nama: string }>,
  limit = 6,
): BarItem[] {
  return courses
    .map((course) => {
      const stat = stats.get(course.id);
      const pct = stat?.total ? Math.round((stat.hadir / stat.total) * 100) : 0;
      return {
        key: course.id,
        label: course.kode || course.nama,
        value: pct,
        valueLabel: `${pct}%`,
        color: pct && pct < 80 ? CHART.signal : CHART.ok,
      };
    })
    .filter((item) => item.value > 0)
    .slice(0, limit);
}

/** Persentase kehadiran per anggota tim pengajar, diambil dari kelas yang diampu/didampingi. */
export function instructorTeamBars(
  sessions: Array<{ mataKuliahId: string | null; total: number; hadir: number }>,
  courses: Array<{ id: string; team: Array<{ id: string; nama: string }> }>,
  limit = 6,
): BarItem[] {
  const byMember = new Map<string, { total: number; hadir: number; nama: string }>();
  for (const course of courses) {
    for (const member of course.team || []) {
      if (!member.id) continue;
      byMember.set(member.id, { total: 0, hadir: 0, nama: member.nama || "Pengajar" });
    }
  }
  for (const session of sessions) {
    if (!session.mataKuliahId || session.total <= 0) continue;
    const course = courses.find((c) => c.id === session.mataKuliahId);
    if (!course) continue;
    for (const member of course.team || []) {
      if (!member.id) continue;
      const st = byMember.get(member.id)!;
      st.total += session.total;
      st.hadir += session.hadir;
    }
  }
  return [...byMember.values()]
    .map((member) => {
      const pct = member.total ? Math.round((member.hadir / member.total) * 100) : 0;
      return {
        key: member.nama,
        label: member.nama,
        value: pct,
        valueLabel: `${pct}%`,
        color: pct && pct < 80 ? CHART.signal : CHART.ok,
      };
    })
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export function instructorValidationProgress(sessions: Array<{ total: number; validated: number }>) {
  const counted = sessions.filter((session) => session.total > 0);
  const value = counted.filter((session) => session.validated >= session.total).length;
  return {
    value,
    total: counted.length,
    note: counted.length
      ? `${counted.length - value} sesi belum divalidasi KM`
      : "Belum ada sesi dengan catatan absensi",
  };
}

export function instructorSessionBars(
  stats: Map<string, { sesi: number }>,
  courses: Array<{ id: string; kode: string; nama: string }>,
  limit = 6,
): BarItem[] {
  return courses
    .map((course) => {
      const count = stats.get(course.id)?.sesi || 0;
      return {
        key: course.id,
        label: course.kode || course.nama,
        value: count,
        valueLabel: `${count}`,
        color: CHART.blue,
      };
    })
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/**
 * Volume sesi per kelas (bukan per mata kuliah). Setiap bar = satu kelas.
 * Warna bar mengikuti mata kuliah induk, sehingga kelas dari mata kuliah yang
 * sama berbagi warna yang identik.
 */
export function instructorClassBars(
  sessions: Array<{ mataKuliahId: string | null; mataKuliah: string; kelas: string }>,
  courses: Array<{ id: string; kode: string; nama: string }>,
  limit = 6,
): BarItem[] {
  const COLORS = [
    CHART.blue,
    CHART.cyan,
    CHART.ok,
    CHART.signal,
    CHART.danger,
    CHART.navy,
    CHART.muted,
  ];
  const courseColor = new Map<string, string>();
  for (const [i, course] of courses.entries()) {
    courseColor.set(course.id, COLORS[i % COLORS.length]);
  }

  const byClass = new Map<
    string,
    { sesi: number; mataKuliahId: string; mataKuliah: string; kelas: string }
  >();
  for (const s of sessions) {
    if (!s.mataKuliahId || !s.kelas) continue;
    const key = `${s.mataKuliahId}::${s.kelas}`;
    if (!byClass.has(key)) {
      byClass.set(key, {
        sesi: 0,
        mataKuliahId: s.mataKuliahId,
        mataKuliah: s.mataKuliah,
        kelas: s.kelas,
      });
    }
    byClass.get(key)!.sesi += 1;
  }

  return [...byClass.values()]
    .map((item) => {
      const course = courses.find((c) => c.id === item.mataKuliahId);
      const kode = course?.kode || item.mataKuliah.slice(0, 4).toUpperCase();
      return {
        key: `${item.mataKuliahId}::${item.kelas}`,
        label: `${kode} ${item.kelas}`,
        value: item.sesi,
        valueLabel: `${item.sesi}`,
        color: courseColor.get(item.mataKuliahId) || CHART.muted,
        title: `${item.mataKuliah} · ${item.kelas}`,
      };
    })
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export type InstructorTrendPoint = { key: string; label: string; value: number; title: string };

/** Tren persentase kehadiran pada sesi terakhir, terurut dari yang paling lama. */
export function instructorAttendanceTrend(
  sessions: Array<{
    key: string;
    mataKuliah: string;
    kelas: string;
    tanggal: string | null;
    pertemuanKe: number | null;
    total: number;
    hadir: number;
  }>,
  limit = 8,
): InstructorTrendPoint[] {
  return [...sessions]
    .filter((session) => session.total > 0 && session.tanggal)
    .sort(
      (a, b) =>
        (a.tanggal || "").localeCompare(b.tanggal || "") ||
        (a.pertemuanKe || 0) - (b.pertemuanKe || 0),
    )
    .slice(-limit)
    .map((session) => {
      const pct = Math.round((session.hadir / session.total) * 100);
      return {
        key: session.key,
        label: `P${session.pertemuanKe ?? "-"}`,
        value: pct,
        title: `${session.mataKuliah} · ${session.kelas} · ${session.hadir}/${session.total} hadir (${pct}%)`,
      };
    });
}

