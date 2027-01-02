import type { BarItem } from "@/components/charts/BarChart";
import type { ChartSegment } from "@/components/charts/DonutGauge";
import type { MultiLineSeries } from "@/components/charts/MultiLineChart";
import type { StackedRow } from "@/components/charts/StackedBar";

/** Token warna chart khusus dasbor Dekan, selaras dengan primitif chart SIOLIK. */
export const DASH_COLORS = {
  ok: "var(--ok)",
  signal: "var(--signal)",
  danger: "var(--danger)",
  navy: "var(--petrol)",
  blue: "var(--petrol-600)",
  cyan: "var(--brand-cyan)",
  info: "var(--info)",
  muted: "var(--chart-muted)",
} as const;

export const KONDISI_LABEL: Record<string, string> = {
  BAIK: "Baik",
  PERLU_PERAWATAN: "Perlu perawatan",
  RUSAK: "Rusak",
  DIHAPUSKAN: "Dihapuskan",
};

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  DIAJUKAN: "Diajukan",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
  SELESAI: "Selesai",
};

export const ISSUE_STATUS_LABEL: Record<string, string> = {
  BARU: "Baru",
  DIVERIFIKASI: "Diverifikasi",
  DALAM_PENANGANAN: "Dalam penanganan",
  SELESAI: "Selesai",
  DITOLAK: "Ditolak",
};

export const URGENSI_LABEL: Record<string, string> = {
  TINGGI: "Tinggi",
  SEDANG: "Sedang",
  RENDAH: "Rendah",
};

const CONDITION_SPECS = [
  { key: "BAIK", label: KONDISI_LABEL.BAIK, color: DASH_COLORS.ok },
  { key: "PERLU_PERAWATAN", label: KONDISI_LABEL.PERLU_PERAWATAN, color: DASH_COLORS.signal },
  { key: "RUSAK", label: KONDISI_LABEL.RUSAK, color: DASH_COLORS.danger },
  { key: "DIHAPUSKAN", label: KONDISI_LABEL.DIHAPUSKAN, color: DASH_COLORS.muted },
];

const BOOKING_STATUS_SPECS = [
  { key: "DIAJUKAN", label: BOOKING_STATUS_LABEL.DIAJUKAN, color: DASH_COLORS.signal },
  { key: "DISETUJUI", label: BOOKING_STATUS_LABEL.DISETUJUI, color: DASH_COLORS.ok },
  { key: "SELESAI", label: BOOKING_STATUS_LABEL.SELESAI, color: DASH_COLORS.cyan },
  { key: "DITOLAK", label: BOOKING_STATUS_LABEL.DITOLAK, color: DASH_COLORS.danger },
  { key: "DIBATALKAN", label: BOOKING_STATUS_LABEL.DIBATALKAN, color: DASH_COLORS.muted },
];

const ISSUE_STATUS_SPECS = [
  { key: "BARU", label: ISSUE_STATUS_LABEL.BARU, color: DASH_COLORS.danger },
  { key: "DIVERIFIKASI", label: ISSUE_STATUS_LABEL.DIVERIFIKASI, color: DASH_COLORS.info },
  { key: "DALAM_PENANGANAN", label: ISSUE_STATUS_LABEL.DALAM_PENANGANAN, color: DASH_COLORS.signal },
  { key: "SELESAI", label: ISSUE_STATUS_LABEL.SELESAI, color: DASH_COLORS.ok },
  { key: "DITOLAK", label: ISSUE_STATUS_LABEL.DITOLAK, color: DASH_COLORS.muted },
];

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function inventorySegments(inventory: any[]): ChartSegment[] {
  return CONDITION_SPECS.map((spec) => ({
    key: spec.key,
    label: spec.label,
    value: inventory.filter((item) => item.kondisi === spec.key).length,
    color: spec.color,
  }));
}

export function bookingSegments(bookings: any[]): ChartSegment[] {
  return BOOKING_STATUS_SPECS.map((spec) => ({
    key: spec.key,
    label: spec.label,
    value: bookings.filter((booking) => booking.status === spec.key).length,
    color: spec.color,
  }));
}

export function issueStatusBars(issues: any[]): BarItem[] {
  return ISSUE_STATUS_SPECS.map((spec) => {
    const count = issues.filter((issue) => issue.status === spec.key).length;
    return {
      key: spec.key,
      label: spec.key === "DALAM_PENANGANAN" ? "Penanganan" : spec.label,
      value: count,
      valueLabel: String(count),
      color: spec.color,
    };
  });
}

export function scheduleByDayBars(schedules: any[]): BarItem[] {
  const counts = new Array<number>(7).fill(0);
  for (const schedule of schedules) {
    const day = Number(schedule.hari);
    if (Number.isInteger(day) && day >= 0 && day <= 6) {
      counts[day] += 1;
    }
  }
  if (counts.every((count) => count === 0)) return [];

  const order = [1, 2, 3, 4, 5, 6];
  if (counts[0] > 0) order.push(0);

  return order.map((day) => ({
    key: String(day),
    label: HARI[day],
    value: counts[day],
    valueLabel: String(counts[day]),
    color: counts[day] > 0 ? DASH_COLORS.blue : DASH_COLORS.muted,
  }));
}

export function scheduleByLabBars(schedules: any[], limit = 6): BarItem[] {
  const grouped = new Map<string, { label: string; count: number }>();
  for (const schedule of schedules) {
    const key = schedule.labId || schedule.lab?.id || "tanpa-lab";
    const label = schedule.lab?.kode || schedule.lab?.nama || "Tanpa lab";
    const current = grouped.get(key) || { label, count: 0 };
    current.count += 1;
    grouped.set(key, current);
  }

  return [...grouped.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((row, index) => ({
      key: `${row.label}-${index}`,
      label: row.label,
      value: row.count,
      valueLabel: String(row.count),
      color: DASH_COLORS.cyan,
    }));
}

export function inventoryRows(labs: any[], inventory: any[], limit = 8): StackedRow[] {
  const names = new Map<string, string>();
  for (const lab of labs) {
    names.set(lab.id, lab.kode || lab.nama || "Lab");
  }

  const grouped = new Map<string, { label: string; total: number; counts: Record<string, number> }>();
  for (const item of inventory) {
    const key = item.labId || "tanpa-lab";
    const label = item.lab?.kode || names.get(key) || item.lab?.nama || "Tanpa lab";
    let row = grouped.get(key);
    if (!row) {
      row = { label, total: 0, counts: {} };
      grouped.set(key, row);
    }
    row.total += 1;
    const kondisi = item.kondisi || "BAIK";
    row.counts[kondisi] = (row.counts[kondisi] || 0) + 1;
  }

  return [...grouped.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[1].label.localeCompare(b[1].label))
    .slice(0, limit)
    .map(([key, row]) => ({
      key,
      label: row.label,
      segments: CONDITION_SPECS.map((spec) => ({
        key: spec.key,
        label: spec.label,
        value: row.counts[spec.key] || 0,
        color: spec.color,
      })),
    }));
}

function jakartaMonthKey(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const jakarta = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${jakarta.getUTCFullYear()}-${String(jakarta.getUTCMonth() + 1).padStart(2, "0")}`;
}

function countByMonth(rows: any[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = jakartaMonthKey(row.createdAt) || jakartaMonthKey(row.tanggal);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function monthlyActivity(bookings: any[], issues: any[], now = new Date()) {
  const jakartaNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const months: Array<{ key: string; label: string; title: string }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const date = new Date(Date.UTC(jakartaNow.getUTCFullYear(), jakartaNow.getUTCMonth() - i, 1));
    const monthIndex = date.getUTCMonth();
    months.push({
      key: `${date.getUTCFullYear()}-${String(monthIndex + 1).padStart(2, "0")}`,
      label: BULAN[monthIndex],
      title: `${BULAN[monthIndex]} ${date.getUTCFullYear()}`,
    });
  }

  const bookingCounts = countByMonth(bookings);
  const issueCounts = countByMonth(issues);

  const series: MultiLineSeries[] = [
    {
      key: "bookings",
      label: "Peminjaman",
      color: DASH_COLORS.blue,
      points: months.map((month) => ({
        label: month.label,
        value: bookingCounts.get(month.key) || 0,
        title: `Peminjaman ${month.title}`,
      })),
    },
    {
      key: "issues",
      label: "Kendala",
      color: DASH_COLORS.signal,
      points: months.map((month) => ({
        label: month.label,
        value: issueCounts.get(month.key) || 0,
        title: `Kendala ${month.title}`,
      })),
    },
  ];

  const values = series.flatMap((item) => item.points.map((point) => point.value));
  const max = Math.max(1, ...values);

  return { series, max: Math.max(1, Math.ceil(max * 1.15)) };
}
