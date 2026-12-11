import { ChartEmpty } from "./ChartCard";

export type MultiLineSeries = {
  key: string;
  label: string;
  color: string;
  points: Array<{ label: string; value: number; title?: string }>;
};

const WIDTH = 340;
const HEIGHT = 140;
const PAD = 16;

/**
 * Multi-line chart tanpa dependensi: beberapa polyline (satu per series)
 * di-render pada grid yang sama. Setiap series punya warna dan label sendiri.
 */
export function MultiLineChart({
  series,
  label,
  max = 100,
  unit = "%",
}: {
  series: MultiLineSeries[];
  label: string;
  max?: number;
  unit?: string;
}) {
  const active = series.filter((s) => s.points.length > 0);
  if (active.length === 0) return <ChartEmpty />;

  const peak = Math.max(1, max);
  const maxLen = Math.max(...active.map((s) => s.points.length));
  // Label X-axis diambil dari series dengan jumlah titik terbanyak agar posisi
  // label presisi di bawah titik; bila semua series sepanjang, pakai series pertama.
  const labelSeries = active.reduce(
    (acc, s) => (s.points.length > (acc.points.length || 0) ? s : acc),
    active[0],
  );
  const step = maxLen > 1 ? (WIDTH - PAD * 2) / (maxLen - 1) : 0;

  function coordsFor(points: Array<{ label: string; value: number; title?: string }>) {
    return points.map((p, i) => {
      const v = Math.min(peak, Math.max(0, p.value));
      return {
        x: PAD + step * i,
        y: HEIGHT - PAD - (v / peak) * (HEIGHT - PAD * 2),
        ...p,
      };
    });
  }

  const allDescriptions = active
    .map((s) => {
      const desc = s.points.map((p) => `${p.label} ${p.value}${unit}`).join(", ");
      return `${s.label}: ${desc}`;
    })
    .join(" | ");

  return (
    <div className="chart-multi-line" role="img" aria-label={`${label}: ${allDescriptions}`} tabIndex={0}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className="chart-multi-line-svg">
        {[0, 0.5, 1].map((ratio) => {
          const y = PAD + (HEIGHT - PAD * 2) * ratio;
          return (
            <line
              key={ratio}
              className="chart-grid-line"
              x1={PAD}
              x2={WIDTH - PAD}
              y1={y}
              y2={y}
            />
          );
        })}
        {active.map((s) => {
          const coords = coordsFor(s.points);
          const path = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
          return (
            <g key={s.key}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={path}
              />
              {coords.map((c, i) => (
                <circle key={i} cx={c.x} cy={c.y} r={3} fill={s.color} stroke="var(--surface)" strokeWidth={1.5}>
                  <title>{`${s.label} — ${c.title ?? c.label}: ${c.value}${unit}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>

      {/* X-axis labels: pakai grid sama dengan SVG (PAD kiri/kanan, maxLen kolom)
          agar label presisi di bawah titik. */}
      <div
        className="chart-multi-line-labels"
        aria-hidden="true"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${labelSeries.points.length}, minmax(0, 1fr))`,
          paddingLeft: PAD,
          paddingRight: PAD,
        }}
      >
        {labelSeries.points.map((p) => (
          <span key={p.label} style={{ textAlign: "center" }}>
            {p.label}
          </span>
        ))}
      </div>

      {/* Legend per series */}
      <ul className="chart-legend chart-multi-line-legend" aria-label={`Keterangan ${label}`}>
        {active.map((s) => (
          <li key={s.key}>
            <span className="chart-legend-dot" style={{ background: s.color }} aria-hidden="true" />
            <span>{s.label}</span>
          </li>
        ))}
      </ul>

      <span className="chart-sr-only">{allDescriptions}</span>
    </div>
  );
}
