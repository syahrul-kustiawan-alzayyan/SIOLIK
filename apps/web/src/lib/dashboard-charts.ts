import type { RecapCourse, RecapData } from "@/lib/kaprodi-recap";
import type { BarItem } from "@/components/charts/BarChart";
import type { ChartSegment } from "@/components/charts/DonutGauge";
import type { StackedRow } from "@/components/charts/StackedBar";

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

const ISSUE_SPEC: Array<{ key: string; label: string; color: string }> = [
  { key: "BARU", label: "Baru", color: CHART.signal },
  { key: "DIVERIFIKASI", label: "Diverifikasi", color: CHART.blue },
  { key: "DALAM_PENANGANAN", label: "Ditangani", color: CHART.cyan },
  { key: "SELESAI", label: "Selesai", color: CHART.ok },
  { key: "DITOLAK", label: "Ditolak", color: CHART.danger },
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

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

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

export function issueStatusSegments(source: Record<string, number> | any[]): ChartSegment[] {
  const counts = Array.isArray(source) ? countField(source, "status") : source || {};
  return toSegments(counts, ISSUE_SPEC);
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

export function scheduleDayBars(schedules: any[]): BarItem[] {
  const counts = countField(
    (schedules || []).map((s) => ({ hari: s.hari ?? s.day })),
    "hari",
  );
  return HARI.map((label, index) => ({
    key: String(index),
    label: label.slice(0, 3),
    value: counts[String(index)] || 0,
    color: CHART.blue,
  }));
}

export function weeklyAttendanceProgress(weekly: any | null) {
  const total = Number(weekly?.sessionsScheduled || 0);
  const value = Number(weekly?.sessionsWithAttendance || 0);
  return {
    value: Math.min(value, total),
    total,
    note: total ? `${total - Math.min(value, total)} sesi belum tercatat pekan ini` : "Belum ada sesi terjadwal",
  };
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

export function recapValidationProgress(recap: RecapData | null) {
  const total = Number(recap?.summary?.total || 0);
  const validated = (recap?.courses || []).reduce((sum, course) => sum + Number(course.validated || 0), 0);
  return {
    value: Math.min(validated, total),
    total,
    note: total ? `${Math.max(0, total - validated)} catatan menunggu validasi KM` : "Belum ada catatan absensi",
  };
}


export type ProdiRecapRow = {
  prodi: { id: string; kode?: string; nama: string };
  recap: RecapData;
};

export function prodiRateBars(rows: ProdiRecapRow[]): BarItem[] {
  return rows.map((row) => ({
    key: row.prodi.id,
    label: row.prodi.kode || row.prodi.nama,
    value: row.recap.summary.hadirRate,
    valueLabel: `${row.recap.summary.hadirRate}%`,
    color: row.recap.summary.hadirRate < 80 ? CHART.signal : CHART.ok,
  }));
}

export function prodiCompositionStacks(rows: ProdiRecapRow[]): StackedRow[] {
  return rows.map((row) => ({
    key: row.prodi.id,
    label: row.prodi.kode || row.prodi.nama,
    segments: [
      { key: "HADIR", label: "Hadir", value: row.recap.summary.hadir, color: CHART.ok },
      {
        key: "TIDAK_HADIR",
        label: "Tidak hadir",
        value: row.recap.summary.tidakHadir,
        color: CHART.danger,
      },
    ],
  }));
}

export function prodiCourseBars(rows: ProdiRecapRow[]): BarItem[] {
  return rows.map((row) => ({
    key: row.prodi.id,
    label: row.prodi.kode || row.prodi.nama,
    value: row.recap.summary.mataKuliah,
    color: CHART.blue,
  }));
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
