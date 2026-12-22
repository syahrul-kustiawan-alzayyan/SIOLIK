import { ChartEmpty } from "./ChartCard";
import type { ChartSegment } from "./DonutGauge";

export type StackedRow = {
  key: string;
  label: string;
  segments: ChartSegment[];
};

export function StackedBar({ rows, label }: { rows: StackedRow[]; label: string }) {
  const usable = rows.filter((row) => row.segments.some((s) => s.value > 0));
  if (usable.length === 0) return <ChartEmpty />;

  const description = usable
    .map((row) => `${row.label}: ${row.segments.filter((s) => s.value > 0).map((s) => `${s.label} ${s.value}`).join(", ")}`)
    .join("; ");

  return (
    <div className="chart-stacked" role="img" aria-label={`${label}: ${description}`} title={label} tabIndex={0}>
      {usable.map((row) => {
        const total = row.segments.reduce((sum, s) => sum + s.value, 0);
        return (
          <div className="chart-stacked-row" key={row.key}>
            <span className="chart-stacked-label" title={row.label}>
              {row.label}
            </span>
            <span className="chart-stacked-track">
              {row.segments
                .filter((s) => s.value > 0)
                .map((s) => (
                  <span
                    key={s.key}
                    className="chart-stacked-segment"
                    style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
                    title={`${s.label}: ${s.value}`}
                  />
                ))}
            </span>
            <strong className="chart-stacked-value">{total}</strong>
          </div>
        );
      })}
      <span className="chart-sr-only">{`${label}: ${description}`}</span>
    </div>
  );
}
