import { ChartEmpty } from "./ChartCard";

export function ProgressTrack({
  label,
  value,
  total,
  note,
  color,
}: {
  label: string;
  value: number;
  total: number;
  note?: string;
  color?: string;
}) {
  if (total === 0) return <ChartEmpty />;

  const pct = Math.min(100, Math.max(0, Math.round((value / total) * 100)));
  const description = `${label}: ${value} dari ${total} (${pct}%)`;

  return (
    <div className="chart-progress" role="img" aria-label={description} title={label} tabIndex={0}>
      <div className="chart-progress-head">
        <span>{label}</span>
        <strong>
          {value}/{total} · {pct}%
        </strong>
      </div>
      <div className="chart-progress-track">
        <span style={{ width: `${pct}%`, background: color ?? "var(--petrol-600)" }} />
      </div>
      {note && <p className="chart-progress-note">{note}</p>}
      <span className="chart-sr-only">{description}</span>
    </div>
  );
}
