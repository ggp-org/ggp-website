export interface RatingBarItem {
  label: string;
  value: number;
}

export interface RatingChartProps {
  title: string;
  items: RatingBarItem[];
  maxBars?: number;
  formatValue?: (value: number) => string;
}

/**
 * Responsive horizontal rating bar chart with crisp text across mobile and desktop viewports.
 */
export function RatingChart({ title, items, maxBars = 10, formatValue }: RatingChartProps) {
  const slice = items.slice(0, maxBars);
  if (slice.length === 0) return null;
  const maxValue = Math.max(...slice.map((i) => i.value), 0);
  const minValue = Math.min(...slice.map((i) => i.value), 0);
  const span = maxValue - minValue > 0 ? maxValue - minValue : 1;

  return (
    <div className="ggp-card ggp-chart-container" role="region" aria-label={title}>
      <h3 className="ggp-chart-title">{title}</h3>
      <ol className="ggp-bar-chart">
        {slice.map((item) => {
          const pct = Math.max(4, Math.round(((item.value - minValue) / span) * 100));
          return (
            <li key={item.label} className="ggp-bar-row">
              <span className="ggp-bar-label" title={item.label}>
                {item.label}
              </span>
              <span className="ggp-bar-track" aria-hidden="true">
                <span className="ggp-bar-fill" style={{ inlineSize: `${pct}%` }} />
              </span>
              <span className="ggp-bar-value">
                {formatValue ? formatValue(item.value) : Math.round(item.value).toLocaleString()}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
