import { ChartEmpty } from "./ChartCard";

export type BarItem = {
  key: string;
  label: string;
  value: number;
  color?: string;
  valueLabel?: string;
};

export function BarChart({
  items,
  label,
  max,
  unit = "",
}: {
  items: BarItem[];
  label: string;
  max?: number;
  unit?: string;
}) {
  if (items.length === 0) return <ChartEmpty />;

  const peak = Math.max(1, max ?? Math.max(...items.map((item) => item.value)));
  const description = items.map((item) => `${item.label} ${item.valueLabel ?? item.value}${unit}`).join(", ");

  return (
    <div className="chart-bars" role="img" aria-label={`${label}: ${description}`} title={label} tabIndex={0}>
      {items.map((item) => {
        const pct = Math.min(100, Math.max(0, (item.value / peak) * 100));
        return (
          <div className="chart-bar-row" key={item.key}>
            <span className="chart-bar-label" title={item.label}>
              {item.label}
            </span>
            <span className="chart-bar-track">
              <span
                className="chart-bar-fill"
                style={{ width: `${pct}%`, background: item.color ?? "var(--petrol-600)" }}
              />
            </span>
            <strong className="chart-bar-value">
              {item.valueLabel ?? item.value}
              {unit}
            </strong>
          </div>
        );
      })}
      <span className="chart-sr-only">{`${label}: ${description}`}</span>
    </div>
  );
}
