import { useLayoutEffect, useRef, useState } from 'react';
import { Card } from './Card';
import { useMediaQuery } from '../hooks/useMediaQuery';

export interface ChartSeries {
  label: string;
  /** One value per point, aligned to `labels`. */
  values: number[];
  /** First series is the solid black line with a soft grey area; a second is a grey line. */
}

interface ChartCardProps {
  /** Card heading (16 / 600) on the left. */
  title: string;
  /** Small grey period label on the right, e.g. "Last 7 days". */
  periodLabel?: string;
  /** X-axis category labels, one per point (already formatted dates). */
  labels: string[];
  /** One or two series. Any beyond two are ignored. */
  series: ChartSeries[];
  /** Formats a value for the tooltip and the aria summary. */
  formatValue?: (v: number) => string;
  /** A short summary of the series for screen readers. */
  ariaLabel: string;
  /** When set, a quiet one-line note is shown instead of the chart (e.g. range too long). */
  note?: string;
  /** Shown inside the card, keeping its size, when there is no data to plot. */
  emptyLabel?: string;
}

const PLOT_TOP = 10;
const AXIS_H = 18; // room under the plot for the x-axis labels
const FALLBACK_WIDTH = 640; // used before the container is measured (and in jsdom)

const BLACK = '#000000';
const GREY = '#666666';
const FAINT = '#F5F5F5';

/**
 * A small dependency-free line chart on a Card, shared by the merchant and admin Overviews.
 * One black line with a soft grey area, an optional second grey line, three faint horizontal
 * guides, 12px grey axis labels, and a legend only when there are two series. Hover or tap
 * shows the date and values with a dot on each line. Responsive: it draws at the measured
 * width (height 180 on desktop, 140 on phones).
 */
export function ChartCard({ title, periodLabel, labels, series, formatValue = String, ariaLabel, note, emptyLabel }: ChartCardProps) {
  const isPhone = useMediaQuery('(max-width: 767px)');
  const height = isPhone ? 140 : 180;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = series.slice(0, 2);
  const n = labels.length;
  const hasData = !note && n > 0 && shown.some((s) => s.values.length > 0);

  const header = (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
      <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{title}</h3>
      {periodLabel && <span className="text-xs" style={{ color: GREY, whiteSpace: 'nowrap' }}>{periodLabel}</span>}
    </div>
  );

  if (note) {
    return (
      <Card>
        {header}
        <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: '0 12px' }}>
          {note}
        </div>
      </Card>
    );
  }

  if (!hasData) {
    return (
      <Card>
        {header}
        <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: '0 12px' }}>
          {emptyLabel ?? 'No data in this period.'}
        </div>
      </Card>
    );
  }

  const w = width > 0 ? width : FALLBACK_WIDTH;
  const plotLeft = 1;
  const plotRight = w - 1;
  const plotW = Math.max(1, plotRight - plotLeft);
  const plotBottom = height - AXIS_H;
  const plotH = Math.max(1, plotBottom - PLOT_TOP);

  const yMax = Math.max(1, ...shown.flatMap((s) => s.values));
  const x = (i: number) => (n <= 1 ? plotLeft + plotW / 2 : plotLeft + (i / (n - 1)) * plotW);
  const y = (v: number) => PLOT_TOP + (1 - v / yMax) * plotH;

  const linePath = (vals: number[]) => vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const areaPath = (vals: number[]) => `${linePath(vals)} L ${x(vals.length - 1).toFixed(1)} ${plotBottom} L ${x(0).toFixed(1)} ${plotBottom} Z`;

  const guides = [PLOT_TOP, PLOT_TOP + plotH / 2, plotBottom];

  // Evenly spaced x-axis labels: about 5 on desktop and 3 on phones, always including the
  // first and last. Drop labels when the width is too small for them to sit apart, so they
  // never overlap. Each label is placed at its point, except the first and last, which are
  // pinned to the edges (anchored start/end) so they do not clip.
  const MIN_LABEL_SPACING = 56;
  const maxLabelsByWidth = Math.max(1, Math.floor(plotW / MIN_LABEL_SPACING) + 1);
  const labelCount = Math.min(isPhone ? 3 : 5, n, maxLabelsByWidth);
  const labelIndices = labelCount <= 1
    ? [0]
    : [...new Set(Array.from({ length: labelCount }, (_, j) => Math.round((j * (n - 1)) / (labelCount - 1))))];

  const onMove = (clientX: number) => {
    const el = wrapRef.current;
    if (!el || n === 0) return;
    const rect = el.getBoundingClientRect();
    const rel = clientX - rect.left - plotLeft;
    const ratio = Number.isFinite(rel) && plotW > 0 ? rel / plotW : 0;
    const i = n <= 1 ? 0 : Math.round(ratio * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, Number.isFinite(i) ? i : 0)));
  };

  const hoverX = hover != null ? x(hover) : 0;
  // Keep the tooltip inside the card: flip it to the left of the point past the midpoint.
  const tipRight = hover != null && hoverX > w / 2;

  return (
    <Card>
      {header}
      <div
        ref={wrapRef}
        style={{ position: 'relative', width: '100%' }}
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        <svg
          role="img"
          aria-label={ariaLabel}
          width={w}
          height={height}
          viewBox={`0 0 ${w} ${height}`}
          style={{ display: 'block', width: '100%', height, touchAction: 'none' }}
        >
          {/* Three faint horizontal guides, no vertical lines, no box. */}
          {guides.map((gy, i) => (
            <line key={i} x1={plotLeft} x2={plotRight} y1={gy} y2={gy} stroke={FAINT} strokeWidth={1} />
          ))}

          {/* First series: soft grey area then the black line. */}
          {shown[0] && shown[0].values.length > 0 && (
            <>
              <path d={areaPath(shown[0].values)} fill={FAINT} stroke="none" />
              <path className="mo-chart-line" pathLength={1} d={linePath(shown[0].values)} fill="none" stroke={BLACK} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}
          {/* Optional second series: grey line, no area. */}
          {shown[1] && shown[1].values.length > 0 && (
            <path className="mo-chart-line" pathLength={1} d={linePath(shown[1].values)} fill="none" stroke={GREY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          )}

          {/* X-axis labels: evenly spaced, always including the first and last. */}
          {labelIndices.map((i) => {
            const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
            const tx = i === 0 ? plotLeft : i === n - 1 ? plotRight : x(i);
            return <text key={i} x={tx} y={height - 4} fontSize={12} fill={GREY} textAnchor={anchor}>{labels[i]}</text>;
          })}

          {/* Hover marker: a black dot on each line at the active point. */}
          {hover != null && shown.map((s, si) => (
            s.values[hover] == null ? null : (
              <circle key={si} cx={x(hover)} cy={y(s.values[hover])} r={3.5} fill={BLACK} />
            )
          ))}
        </svg>

        {hover != null && (
          <div
            role="status"
            style={{
              position: 'absolute', top: 0, [tipRight ? 'right' : 'left']: tipRight ? w - hoverX : hoverX,
              transform: tipRight ? 'translateX(-6px)' : 'translateX(6px)',
              background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8,
              boxShadow: 'var(--shadow-overlay)', padding: '6px 8px', pointerEvents: 'none', whiteSpace: 'nowrap', zIndex: 2,
            }}
          >
            <div className="text-xs" style={{ color: GREY, marginBottom: 2 }}>{labels[hover]}</div>
            {shown.map((s) => (
              <div key={s.label} className="text-xs" style={{ fontWeight: 600 }}>
                {shown.length > 1 ? `${s.label}: ` : ''}{formatValue(s.values[hover] ?? 0)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legend only when there are two series. */}
      {shown.length > 1 && (
        <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
          {shown.map((s, i) => (
            <span key={s.label} className="text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: GREY }}>
              <span style={{ width: 12, height: 2, background: i === 0 ? BLACK : GREY, borderRadius: 'var(--radius-pill)' }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}
