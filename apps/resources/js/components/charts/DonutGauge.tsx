import { ChartEmpty } from "./ChartCard";

export type ChartSegment = {
  key: string;
  label: string;
  value: number;
  color: string;
};

const RADIUS = 48;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DonutGauge({
  segments,
  label,
  centerValue,
  centerLabel,
}: {
  segments: ChartSegment[];
  label: string;
  centerValue?: string;
  centerLabel?: string;
}) {
  const positive = segments.filter((s) => s.value > 0);
  const total = positive.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) return <ChartEmpty />;

  let offset = 0;
  const description = positive.map((s) => `${s.label} ${s.value}`).join(", ");

  return (
    <div className="chart-donut-wrap">
      <svg
        className="chart-donut"
        viewBox="0 0 120 120"
        role="img"
        aria-label={`${label}: ${description}`}
        tabIndex={0}
      >
        <title>{label}</title>
        <circle cx="60" cy="60" r={RADIUS} className="chart-donut-track" />
        {positive.map((segment) => {
          const length = (segment.value / total) * CIRCUMFERENCE;
          const dashOffset = -offset;
          offset += length;
          return (
            <circle
              key={segment.key}
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              stroke={segment.color}
              strokeWidth="14"
              strokeDasharray={`${Math.max(length - 2, 0)} ${CIRCUMFERENCE - Math.max(length - 2, 0)}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="butt"
              transform="rotate(-90 60 60)"
            />
          );
        })}
        <text x="60" y="58" textAnchor="middle" className="chart-donut-value">
          {centerValue ?? String(total)}
        </text>
        {centerLabel && (
          <text x="60" y="73" textAnchor="middle" className="chart-donut-center-label">
            {centerLabel}
          </text>
        )}
      </svg>
      <span className="chart-sr-only">{`${label}: ${description}`}</span>
    </div>
  );
}
