import { ChartEmpty } from "./ChartCard";

export type TrendPoint = {
  key: string;
  label: string;
  value: number;
  title?: string;
};

const WIDTH = 320;
const HEIGHT = 120;
const PAD = 12;

/**
 * Grafik garis ringan tanpa dependensi: cukup SVG dan token warna SIOLIK.
 * Nilai dipetakan ke sumbu 0..max sehingga perbandingan antar titik konsisten.
 */
export function TrendChart({
  points,
  label,
  max = 100,
  unit = "%",
}: {
  points: TrendPoint[];
  label: string;
  max?: number;
  unit?: string;
}) {
  if (points.length === 0) return <ChartEmpty />;

  const peak = Math.max(1, max);
  const step = points.length > 1 ? (WIDTH - PAD * 2) / (points.length - 1) : 0;
  const coords = points.map((point, index) => {
    const value = Math.min(peak, Math.max(0, point.value));
    return {
      ...point,
      x: PAD + step * index,
      y: HEIGHT - PAD - (value / peak) * (HEIGHT - PAD * 2),
    };
  });

  const path = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const description = points
    .map((point) => `${point.title ?? point.label} ${point.value}${unit}`)
    .join(", ");

  return (
    <div className="chart-trend" role="img" aria-label={`${label}: ${description}`} tabIndex={0}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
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
        <polyline className="chart-trend-line" fill="none" points={path} />
        {coords.map((point) => (
          <circle key={point.key} className="chart-trend-dot" cx={point.x} cy={point.y} r="3.2">
            <title>{point.title ?? `${point.label}: ${point.value}${unit}`}</title>
          </circle>
        ))}
      </svg>
      <div className="chart-trend-labels" aria-hidden="true">
        {coords.map((point) => (
          <span key={point.key}>{point.label}</span>
        ))}
      </div>
      <span className="chart-sr-only">{description}</span>
    </div>
  );
}
