import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface HourlyMatchBucket {
  hourStartMs: number;
  completed: number;
  inProgress: number;
  abandoned: number;
  aborted: number;
}

export interface HourlyMatchTotals {
  completed: number;
  inProgress: number;
  abandoned: number;
  aborted: number;
}

type SeriesKey = keyof HourlyMatchTotals;

interface SeriesMeta {
  key: SeriesKey;
  label: string;
  color: string;
}

// Bottom-to-top stack order matching the Matches page status colors.
const SERIES: ReadonlyArray<SeriesMeta> = [
  { key: 'completed', label: 'Completed', color: 'var(--ggp-success-border)' },
  { key: 'inProgress', label: 'In progress', color: 'var(--ggp-accent)' },
  { key: 'abandoned', label: 'Abandoned', color: '#64748b' },
  { key: 'aborted', label: 'Aborted', color: 'var(--ggp-warning-border)' }
];

const ALL_VISIBLE: Record<SeriesKey, boolean> = {
  completed: true,
  inProgress: true,
  abandoned: true,
  aborted: true
};

const SVG_WIDTH = 840;
const SVG_HEIGHT = 210;
const PAD_LEFT = 36;
const PAD_RIGHT = 16;
const PAD_TOP = 12;
const PAD_BOTTOM = 26;
const PLOT_W = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

function computeNiceMax(rawMax: number): { max: number; mid: number } {
  if (rawMax <= 1) return { max: 2, mid: 1 };
  if (rawMax <= 2) return { max: 2, mid: 1 };
  if (rawMax <= 4) return { max: 4, mid: 2 };
  if (rawMax <= 6) return { max: 6, mid: 3 };
  if (rawMax <= 10) return { max: 10, mid: 5 };
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let nice: number;
  if (normalized <= 1.2) nice = 1.2;
  else if (normalized <= 1.5) nice = 1.5;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 3) nice = 3;
  else if (normalized <= 4) nice = 4;
  else if (normalized <= 5) nice = 5;
  else if (normalized <= 6) nice = 6;
  else if (normalized <= 8) nice = 8;
  else nice = 10;
  const max = Math.ceil(nice * magnitude);
  const evenMax = max % 2 === 0 ? max : max + 1;
  return { max: evenMax, mid: evenMax / 2 };
}

function formatDayLabel(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ms));
}

function formatHourRange(ms: number): string {
  const start = new Date(ms);
  const end = new Date(ms + 3_600_000);
  const datePart = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  }).format(start);
  const startHour = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(start);
  const endHour = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(end);
  const tz = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
    .formatToParts(start)
    .find((p) => p.type === 'timeZoneName')?.value;
  return `${datePart}, ${startHour}–${endHour}${tz ? ` ${tz}` : ''}`;
}

export function HourlyMatchesChart({
  buckets,
  totals
}: {
  buckets: ReadonlyArray<HourlyMatchBucket>;
  totals?: HourlyMatchTotals;
}) {
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>(ALL_VISIBLE);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const computedTotals = useMemo<HourlyMatchTotals>(() => {
    if (totals) return totals;
    let completed = 0;
    let inProgress = 0;
    let abandoned = 0;
    let aborted = 0;
    for (const b of buckets) {
      completed += b.completed;
      inProgress += b.inProgress;
      abandoned += b.abandoned;
      aborted += b.aborted;
    }
    return { completed, inProgress, abandoned, aborted };
  }, [buckets, totals]);

  const anyHidden = SERIES.some((s) => !visible[s.key]);

  const toggleSeries = (key: SeriesKey) => {
    setVisible((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!SERIES.some((s) => next[s.key])) {
        return ALL_VISIBLE;
      }
      return next;
    });
  };

  const { maxVisible, yMax, yMid, peakAll } = useMemo(() => {
    let rawVisible = 0;
    let rawAll = 0;
    for (const b of buckets) {
      let visSum = 0;
      for (const s of SERIES) {
        if (visible[s.key]) visSum += b[s.key];
      }
      const allSum = b.completed + b.inProgress + b.abandoned + b.aborted;
      if (visSum > rawVisible) rawVisible = visSum;
      if (allSum > rawAll) rawAll = allSum;
    }
    const { max, mid } = computeNiceMax(rawVisible);
    return { maxVisible: rawVisible, yMax: max, yMid: mid, peakAll: rawAll };
  }, [buckets, visible]);

  const dayMarkers = useMemo(() => {
    const markers: Array<{ index: number; label: string }> = [];
    let prevDateKey = '';
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      if (!bucket) continue;
      const d = new Date(bucket.hourStartMs);
      const dateKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (i > 0 && dateKey !== prevDateKey) {
        markers.push({ index: i, label: formatDayLabel(bucket.hourStartMs) });
      }
      prevDateKey = dateKey;
    }
    return markers;
  }, [buckets]);

  if (buckets.length === 0) {
    return null;
  }

  const slotW = PLOT_W / buckets.length;
  const barW = Math.max(1.5, slotW - 0.8);
  const barOffset = (slotW - barW) / 2;

  const updateIndexFromPointer = (ev: PointerEvent<SVGSVGElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((ev.clientX - rect.left) / rect.width) * SVG_WIDTH;
    const rawIdx = Math.floor((svgX - PAD_LEFT) / slotW);
    if (rawIdx < 0 || rawIdx >= buckets.length) {
      return;
    }
    setActiveIndex(rawIdx);
  };

  const handleKeyDown = (ev: KeyboardEvent<SVGSVGElement>) => {
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev === null ? 0 : Math.min(buckets.length - 1, prev + 1)));
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev === null ? buckets.length - 1 : Math.max(0, prev - 1)));
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      setActiveIndex(0);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      setActiveIndex(buckets.length - 1);
    } else if (ev.key === 'Escape') {
      setActiveIndex(null);
    }
  };

  const activeBucket = activeIndex !== null ? buckets[activeIndex] ?? null : null;
  const activeTotal = activeBucket
    ? activeBucket.completed + activeBucket.inProgress + activeBucket.abandoned + activeBucket.aborted
    : 0;

  return (
    <section className="ggp-hourly-chart-card" aria-label="Hourly matches over the last 7 days">
      <div className="ggp-hourly-chart-head">
        <div>
          <h2 className="ggp-hourly-chart-title">Matches by Hour (Last 7 Days)</h2>
        </div>
        <div className="ggp-hourly-chart-legend" role="group" aria-label="Filter match statuses">
          {SERIES.map((s) => {
            const isPressed = visible[s.key];
            return (
              <button
                key={s.key}
                type="button"
                className={`ggp-hourly-legend-btn${isPressed ? ' is-active' : ' is-muted'}`}
                aria-pressed={isPressed}
                onClick={() => toggleSeries(s.key)}
              >
                <span
                  className="ggp-hourly-legend-swatch"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="ggp-hourly-legend-label">{s.label}</span>
                <span className="ggp-hourly-legend-count">{computedTotals[s.key].toLocaleString()}</span>
              </button>
            );
          })}
          {anyHidden ? (
            <button
              type="button"
              className="ggp-hourly-legend-reset"
              onClick={() => setVisible(ALL_VISIBLE)}
            >
              Show all
            </button>
          ) : null}
        </div>
      </div>

      <div className="ggp-hourly-chart-readout" aria-live="polite">
        {activeBucket ? (
          <>
            <span className="ggp-hourly-readout-time">{formatHourRange(activeBucket.hourStartMs)}</span>
            <span className="ggp-hourly-readout-total">
              {activeTotal.toLocaleString()} {activeTotal === 1 ? 'match' : 'matches'}
            </span>
            <span className="ggp-hourly-readout-breakdown">
              {SERIES.map((s) => (
                <span key={s.key} className="ggp-hourly-readout-item">
                  <span
                    className="ggp-hourly-legend-swatch"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  {s.label}: <strong>{activeBucket[s.key].toLocaleString()}</strong>
                </span>
              ))}
            </span>
          </>
        ) : (
          <>
            <span className="ggp-hourly-readout-hint">
              Hover, tap, or use arrow keys to inspect any hour (local time).
            </span>
            <span className="ggp-hourly-readout-peak">
              Peak: <strong>{peakAll.toLocaleString()}</strong> {peakAll === 1 ? 'match' : 'matches'}/hr
              {anyHidden ? ` (visible max: ${maxVisible.toLocaleString()})` : ''}
            </span>
          </>
        )}
      </div>

      <svg
        className="ggp-hourly-chart-svg"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        width="100%"
        role="img"
        aria-label={`Stacked bar chart of ${buckets.length} hourly match counts over the last 7 days`}
        tabIndex={0}
        onPointerMove={updateIndexFromPointer}
        onPointerDown={updateIndexFromPointer}
        onPointerLeave={() => setActiveIndex(null)}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
      >
        {/* Horizontal Y-axis gridlines & labels */}
        {[
          { value: yMax, y: PAD_TOP },
          { value: yMid, y: PAD_TOP + PLOT_H / 2 },
          { value: 0, y: PAD_TOP + PLOT_H }
        ].map((tick) => (
          <g key={tick.value}>
            <line
              x1={PAD_LEFT}
              x2={PAD_LEFT + PLOT_W}
              y1={tick.y}
              y2={tick.y}
              stroke="var(--ggp-border-subtle)"
              strokeWidth={tick.value === 0 ? 1 : 0.8}
              strokeDasharray={tick.value === 0 ? undefined : '3 3'}
            />
            <text
              x={PAD_LEFT - 6}
              y={tick.y + 3.5}
              textAnchor="end"
              className="ggp-hourly-axis-label"
            >
              {tick.value}
            </text>
          </g>
        ))}

        {/* Local midnight day dividers & labels */}
        {dayMarkers.map((m) => {
          const x = PAD_LEFT + m.index * slotW;
          const labelX = Math.min(Math.max(x, PAD_LEFT + 18), SVG_WIDTH - PAD_RIGHT - 18);
          return (
            <g key={`${m.index}-${m.label}`}>
              <line
                x1={x}
                x2={x}
                y1={PAD_TOP}
                y2={PAD_TOP + PLOT_H + 4}
                stroke="var(--ggp-border-subtle)"
                strokeWidth="0.9"
              />
              <text
                x={labelX}
                y={SVG_HEIGHT - 6}
                textAnchor="middle"
                className="ggp-hourly-axis-label"
              >
                {m.label}
              </text>
            </g>
          );
        })}

        {/* Active hour highlight band */}
        {activeIndex !== null ? (
          <rect
            x={PAD_LEFT + activeIndex * slotW}
            y={PAD_TOP}
            width={slotW}
            height={PLOT_H}
            fill="rgba(255, 255, 255, 0.08)"
          />
        ) : null}

        {/* 168 stacked bars */}
        {buckets.map((bucket, idx) => {
          const x = PAD_LEFT + idx * slotW + barOffset;
          let yCursor = PAD_TOP + PLOT_H;
          let visibleSum = 0;
          const segments: Array<{ key: SeriesKey; y: number; h: number; color: string }> = [];

          for (const s of SERIES) {
            if (!visible[s.key]) continue;
            const val = bucket[s.key];
            if (val <= 0) continue;
            visibleSum += val;
            const h = Math.max(1.5, (val / yMax) * PLOT_H);
            yCursor = Math.max(PAD_TOP, yCursor - h);
            segments.push({ key: s.key, y: yCursor, h, color: s.color });
          }

          if (visibleSum === 0) {
            return (
              <rect
                key={bucket.hourStartMs}
                x={x}
                y={PAD_TOP + PLOT_H - 1.5}
                width={barW}
                height={1.5}
                rx={0.5}
                fill={activeIndex === idx ? 'var(--ggp-text-muted)' : 'var(--ggp-border-subtle)'}
                opacity={activeIndex === idx ? 0.95 : 0.7}
              />
            );
          }

          return (
            <g key={bucket.hourStartMs}>
              {segments.map((seg, sIdx) => (
                <rect
                  key={seg.key}
                  x={x}
                  y={seg.y}
                  width={barW}
                  height={seg.h}
                  rx={sIdx === segments.length - 1 ? 0.8 : 0}
                  fill={seg.color}
                  opacity={activeIndex === null || activeIndex === idx ? 0.92 : 0.45}
                />
              ))}
            </g>
          );
        })}
      </svg>
    </section>
  );
}
