import type { DekanRecapData, DekanRecapCourse, DekanRecapProdi } from "@/lib/dekan-recap";
import type { BarItem } from "@/components/charts/BarChart";
import type { ChartSegment } from "@/components/charts/DonutGauge";
import type { MultiLineSeries } from "@/components/charts/MultiLineChart";

const C = {
  ok: "var(--ok)",
  signal: "var(--signal)",
  danger: "var(--danger)",
  navy: "var(--petrol)",
  cyan: "var(--brand-cyan)",
  muted: "var(--chart-muted)",
} as const;

/** Donut: hadir vs tidak hadir secara keseluruhan. */
export function attendanceSegments(summary: { hadir: number; tidakHadir: number }): ChartSegment[] {
  return [
    { key: "HADIR", label: "Hadir", value: summary.hadir || 0, color: C.ok },
    { key: "TIDAK_HADIR", label: "Tidak hadir", value: summary.tidakHadir || 0, color: C.danger },
  ];
}

/** Bar: tingkat kehadiran per prodi. */
export function prodiBars(prodis: DekanRecapProdi[]): BarItem[] {
  return prodis
    .map((p) => {
      const rate = p.summary.total ? Math.round((p.summary.hadir / p.summary.total) * 100) : 0;
      return {
        key: p.id,
        label: p.nama,
        value: rate,
        valueLabel: `${rate}%`,
        color: rate >= 80 ? C.ok : rate >= 50 ? C.signal : C.danger,
      };
    })
    .sort((a, b) => b.value - a.value);
}

/** Bar: mata kuliah dengan kehadiran terendah (perlu perhatian). */
export function lowAttendanceCourses(data: DekanRecapData, limit = 6): BarItem[] {
  const all = data.prodis.flatMap((p) => p.courses).filter((c) => c.total > 0);
  return [...all]
    .sort((a, b) => a.hadirRate - b.hadirRate)
    .slice(0, limit)
    .map((c) => ({
      key: c.id,
      label: `${c.kode} (${pName(data, c.prodiId)})`,
      value: c.hadirRate,
      valueLabel: `${c.hadirRate}%`,
      color: C.danger,
      title: `${c.nama} · ${c.hadir}/${c.total} hadir`,
    }));
}

/** Bar: 10 instruktur/asisten dengan kehadiran tertinggi. */
export function topPengajarBars(data: DekanRecapData, limit = 10): BarItem[] {
  const byMember = new Map<string, { nama: string; total: number; hadir: number }>();
  for (const p of data.prodis) {
    for (const c of p.courses) {
      if (c.instruktur) {
        const m = byMember.get(c.instruktur.id) || { nama: c.instruktur.nama, total: 0, hadir: 0 };
        m.total += c.total;
        m.hadir += c.hadir;
        byMember.set(c.instruktur.id, m);
      }
      for (const a of c.asisten) {
        const m = byMember.get(a.id) || { nama: a.nama, total: 0, hadir: 0 };
        m.total += c.total;
        m.hadir += c.hadir;
        byMember.set(a.id, m);
      }
    }
  }
  return [...byMember.values()]
    .map((m) => {
      const rate = m.total ? Math.round((m.hadir / m.total) * 100) : 0;
      return {
        key: m.nama,
        label: m.nama,
        value: rate,
        valueLabel: `${rate}%`,
        color: rate >= 80 ? C.ok : C.signal,
      };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/** Multi-line: tren kehadiran per prodi (rata-rata per pertemuan). */
export function prodiTrendSeries(data: DekanRecapData): MultiLineSeries[] {
  const COLORS = [C.navy, C.cyan, C.ok, C.signal];
  return data.prodis.map((p, i) => {
    const byNo = new Map<number, { total: number; hadir: number }>();
    for (const c of p.courses) {
      for (const kls of c.classes || []) {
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
    }
    const points = [...byNo.entries()]
      .sort(([a], [b]) => a - b)
      .map(([no, { total, hadir }]) => ({
        label: `P${no}`,
        value: total ? Math.round((hadir / total) * 100) : 0,
        title: `${p.nama} pertemuan ${no}`,
      }));
    return {
      key: p.id,
      label: p.nama,
      color: COLORS[i % COLORS.length],
      points,
    };
  }).filter((s) => s.points.length > 0);
}

function pName(data: DekanRecapData, prodiId: string) {
  const p = data.prodis.find((x) => x.id === prodiId);
  return p ? p.nama : "-";
}
