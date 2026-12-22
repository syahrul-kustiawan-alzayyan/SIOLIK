import type { ReactNode } from "react";

export type ChartLegendItem = {
  label: string;
  value?: string | number;
  color?: string;
};

export function ChartEmpty({ label = "BELUM ADA DATA" }: { label?: string }) {
  return <div className="chart-empty">{label}</div>;
}

export function ChartCard({
  title,
  note,
  legend = [],
  action,
  children,
  className = "",
}: {
  title: string;
  note?: string;
  legend?: ChartLegendItem[];
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`chart-card ${className}`.trim()}>
      <div className="chart-card-head">
        <div>
          <h2 className="card-title">{title}</h2>
          {note && <p className="card-note">{note}</p>}
        </div>
        {action}
      </div>
      <div className="chart-card-body">{children}</div>
      {legend.length > 0 && (
        <ul className="chart-legend" aria-label={`Legenda ${title}`}>
          {legend.map((item) => (
            <li key={item.label}>
              {item.color && (
                <span className="chart-legend-dot" style={{ background: item.color }} aria-hidden="true" />
              )}
              <span>{item.label}</span>
              {item.value !== undefined && <strong>{item.value}</strong>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
