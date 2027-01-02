import type { BarItem } from "@/components/charts/BarChart";
import type { ChartSegment } from "@/components/charts/DonutGauge";
import type { StackedRow } from "@/components/charts/StackedBar";
import { ROLE_LABEL } from "@/lib/roles";

const ROLE_SPECS = [
  { key: "ADMIN_SYSTEM", label: ROLE_LABEL.ADMIN_SYSTEM, color: "var(--petrol)" },
  { key: "COORDINATOR", label: ROLE_LABEL.COORDINATOR, color: "var(--petrol-600)" },
  { key: "KAPRODI", label: ROLE_LABEL.KAPRODI, color: "var(--brand-cyan)" },
  { key: "DEKAN", label: ROLE_LABEL.DEKAN, color: "var(--ok)" },
  { key: "INSTRUKTUR", label: ROLE_LABEL.INSTRUKTUR, color: "var(--signal)" },
];

const EXTRA_COLORS = [
  "var(--chart-muted)",
  "var(--info)",
  "var(--petrol-hover)",
  "var(--brand-cyan)",
];

/** Sebaran akun pengguna berdasarkan peran untuk donut dasbor admin. */
export function userRoleSegments(users: any[]): ChartSegment[] {
  const known = new Set(ROLE_SPECS.map((spec) => spec.key));
  const segments: ChartSegment[] = ROLE_SPECS.map((spec) => ({
    key: spec.key,
    label: spec.label,
    value: users.filter((user) => user.role === spec.key).length,
    color: spec.color,
  }));

  const extraRoles = [...new Set(users.map((user) => user.role).filter((role) => role && !known.has(role)))];
  extraRoles.forEach((role, index) => {
    segments.push({
      key: String(role),
      label: String(role).replaceAll("_", " "),
      value: users.filter((user) => user.role === role).length,
      color: EXTRA_COLORS[index % EXTRA_COLORS.length],
    });
  });

  return segments;
}

/** Persentase kehadiran pengajar per mata kuliah dalam bentuk bar horizontal. */
export function courseAttendanceBars(courses: any[], limit = 6): BarItem[] {
  return [...courses]
    .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0))
    .slice(0, limit)
    .map((course, index) => {
      const rate = Math.max(0, Math.min(100, Number(course.hadirRate) || 0));
      return {
        key: String(course.kode || `course-${index}`),
        label: String(course.nama || course.kode || "Mata kuliah"),
        value: rate,
        valueLabel: `${rate}%`,
        color: rate >= 80 ? "var(--ok)" : rate >= 50 ? "var(--signal)" : "var(--danger)",
      };
    });
}

/** Jumlah pertemuan yang sudah memiliki catatan absensi per mata kuliah. */
export function courseSessionBars(courses: any[], limit = 6): BarItem[] {
  return [...courses]
    .sort((a, b) => (Number(b.pertemuanCount) || 0) - (Number(a.pertemuanCount) || 0))
    .slice(0, limit)
    .map((course, index) => {
      const count = Number(course.pertemuanCount) || 0;
      return {
        key: String(course.kode || `course-${index}`),
        label: String(course.nama || course.kode || "Mata kuliah"),
        value: count,
        valueLabel: String(count),
        color: "var(--petrol-600)",
      };
    });
}

/** Komposisi hadir dan tidak hadir pengajar pada tiap mata kuliah. */
export function courseAttendanceRows(courses: any[], limit = 8): StackedRow[] {
  return [...courses]
    .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0))
    .slice(0, limit)
    .map((course, index) => ({
      key: String(course.kode || `course-${index}`),
      label: String(course.nama || course.kode || "Mata kuliah"),
      segments: [
        {
          key: "hadir",
          label: "Hadir",
          value: Number(course.hadir) || 0,
          color: "var(--ok)",
        },
        {
          key: "tidak-hadir",
          label: "Tidak hadir",
          value: Number(course.notHadir) || 0,
          color: "var(--danger)",
        },
      ],
    }));
}
