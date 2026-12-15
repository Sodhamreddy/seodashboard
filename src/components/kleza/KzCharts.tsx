/**
 * Charts in the Claude Design canvas's style — the same gridlines, type sizes
 * and colours — computed from real series instead of fixed coordinates.
 *
 * KzLineChart and KzBarChart fill the card's width at a fixed height, so the
 * type and the marks stay the same size on a phone and on a wide screen. (The
 * printed report has no charts: it is laid out as the monthly workbook.)
 *
 * No hooks, so server pages render them directly.
 */
import type { ReactNode } from 'react';

export const KZ_COLORS = ['#2563EB', '#C2410C', '#0F766E', '#6D28D9', '#A16207', '#BE185D'];
const PREV_COLOR = '#A3B1C6';

/** A round axis maximum: 1, 2, 2.5 or 5 × 10ⁿ at or above `value`. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
}

/**
 * The axis for rankings (position 1 at the top): four equal steps of 1, 2 or
 * 5 × 10ⁿ (or 2.5, 25 … for whole numbers), at least 0.1, that just hold the
 * data, so the labels read 1.3 · 1.4 … 1.7 or
 * 30 · 35 … 50 instead of 1.25-style steps rounded for display.
 */
function rankRange(values: number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!values.length || !Number.isFinite(min)) return { lo: 1, hi: 5 };
  // Steps of at least 0.1: positions are read to one decimal.
  const raw = Math.max((max - min) / 4, 0.1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const round = (v: number) => Number(v.toFixed(10));
  for (const m of power >= 1 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]) {
    const step = round(m * power);
    const lo = Math.max(0, round(Math.floor(round(min / step)) * step));
    const hi = round(lo + 4 * step);
    if (hi >= max) return { lo, hi };
  }
  return { lo: Math.floor(min), hi: Math.ceil(max) };
}

const tick = (value: number) =>
  value >= 1000 ? value.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(Number(value.toFixed(2)));

/* ── Legend ────────────────────────────────────────────────────────── */

export function KzLegend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((item) => (
        <span key={item.name} className="lg">
          <span className="sw" style={{ background: item.color }} />
          {item.name}
        </span>
      ))}
    </div>
  );
}

/* ── Fluid charts (the dashboard) ──────────────────────────────────── */

export type Series = { name: string; values: (number | null)[]; color?: string };

/** The shared frame: five axis labels down the left, gridlines, the plot, the x axis below. */
function FluidFrame({
  label,
  plotHeight,
  ticks,
  className,
  plot,
  axis,
}: {
  label: string;
  plotHeight: number;
  /** Axis labels, top to bottom, at five even steps. */
  ticks: string[];
  className: string;
  plot: ReactNode;
  axis: ReactNode;
}) {
  return (
    <div className={`fc ${className}`} role="img" aria-label={label} style={{ gridTemplateRows: `${plotHeight}px auto` }}>
      <div className="fc-y" aria-hidden="true">
        {ticks.map((t, i) => (
          <span key={i}>{t}</span>
        ))}
      </div>
      <div className="fc-plot">
        {[0, 25, 50, 75, 100].map((p) => (
          <span key={p} className={p === 0 ? 'fc-grid base' : 'fc-grid'} style={{ bottom: `${p}%` }} />
        ))}
        {plot}
      </div>
      {axis}
    </div>
  );
}

export function KzLineChart({
  labels,
  series,
  label,
  format = tick,
  invert = false,
  height = 230,
}: {
  labels: string[];
  series: Series[];
  label: string;
  format?: (value: number) => string;
  /** Rankings: position 1 at the top. */
  invert?: boolean;
  /** Overall height in pixels, axis labels included. */
  height?: number;
}) {
  // One month against another (what the period filter picks): side-by-side bars read
  // more plainly than a two-point line, the comparison in grey and the month in blue.
  if (labels.length <= 2 && !invert) return <KzMonthBars label={label} format={format} height={height} labels={labels} series={series} />;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const range = invert ? rankRange(all) : { lo: 0, hi: niceMax(Math.max(0, ...all)) };
  const { lo, hi: max } = range;
  // Height above the baseline, 0–100.
  const up = (v: number) => (invert ? 100 - ((v - lo) / (max - lo || 1)) * 100 : (v / max) * 100);
  const xOf = (i: number) => (labels.length <= 1 ? 50 : (i / (labels.length - 1)) * 100);
  const ticks = [0, 1, 2, 3, 4].map((k) => (invert ? lo + ((max - lo) * k) / 4 : (max * (4 - k)) / 4));

  return (
    <div className="chart-fig fc-fig">
      <KzLegend items={series.map((s, i) => ({ name: s.name, color: s.color ?? KZ_COLORS[i] }))} />
      <FluidFrame
        label={label}
        plotHeight={Math.max(80, height - 44)}
        ticks={ticks.map(format)}
        className={`fc-line${labels.length > 8 ? ' fc-many' : ''}`}
        plot={
          <div className="fc-pts">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {series.map((s, si) => {
                const points = s.values.flatMap((v, i) => (v == null ? [] : [`${xOf(i).toFixed(2)},${(100 - up(v)).toFixed(2)}`]));
                return points.length > 1 ? (
                  <polyline
                    key={s.name}
                    points={points.join(' ')}
                    fill="none"
                    stroke={s.color ?? KZ_COLORS[si]}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null;
              })}
            </svg>
            {series.flatMap((s, si) =>
              s.values.map((v, i) =>
                v == null ? null : (
                  <span
                    key={`${s.name}-${i}`}
                    className="fc-dot"
                    style={{ left: `${xOf(i).toFixed(2)}%`, bottom: `${up(v).toFixed(2)}%`, borderColor: s.color ?? KZ_COLORS[si] }}
                    title={`${s.name} · ${labels[i]}: ${format(v)}`}
                  />
                ),
              ),
            )}
          </div>
        }
        axis={
          <div className="fc-xl" aria-hidden="true">
            {labels.map((l, i) => (
              <span key={`${l}-${i}`} style={{ left: `${xOf(i).toFixed(2)}%` }}>
                {l}
              </span>
            ))}
          </div>
        }
      />
    </div>
  );
}

export function KzBarChart({
  categories,
  series,
  label,
  format = tick,
  height = 230,
  keep = 'series',
}: {
  categories: string[];
  /** Usually two: the comparison month (grey) then the reporting month (blue). */
  series: Series[];
  label: string;
  format?: (value: number) => string;
  /** Overall height in pixels, axis labels included. */
  height?: number;
  /**
   * The values kept on a card too narrow for all of them: the last series
   * (the series are months) or the last category (the x axis is months).
   */
  keep?: 'series' | 'column';
}) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const max = niceMax(Math.max(0, ...all));
  const colors = series.length === 2 ? [PREV_COLOR, KZ_COLORS[0]] : KZ_COLORS;
  const last = series.length - 1;
  const columns = { gridTemplateColumns: `repeat(${Math.max(1, categories.length)}, minmax(0, 1fr))` };
  // The card width (in hundreds of px) below which the values above the bars
  // would run into each other (about 6.9px a character at the app's 12px): kleza.css
  // then keeps the reporting month's only.
  const n = Math.max(1, Math.min(3, series.length));
  const longest = Math.max(1, ...all.map((v) => format(v).length));
  const group = series.length * (longest * 6.9 + 4) + 12;
  const fits = Math.min(16, Math.max(3, Math.ceil((categories.length * group + 60) / 100)));

  return (
    <div className="chart-fig fc-fig">
      <KzLegend items={series.map((s, i) => ({ name: s.name, color: s.color ?? colors[i] }))} />
      <FluidFrame
        label={label}
        plotHeight={Math.max(80, height - 52)}
        ticks={[4, 3, 2, 1, 0].map((k) => format((max * k) / 4))}
        className={`fc-bars fc-n${n} fc-w${fits}${categories.length > 6 ? ' fc-many' : ''}`}
        plot={
          <div className="fc-cols" style={columns}>
            {categories.map((category, ci) => (
              <div key={`${category}-${ci}`} className="fc-col">
                {series.map((s, si) => {
                  const v = s.values[ci];
                  // A missing month keeps its place in the group.
                  if (v == null) return <span key={s.name} className="fc-bar fc-none" />;
                  return (
                    <span
                      key={s.name}
                      className="fc-bar"
                      style={{ height: `${Math.min(100, Math.max(0, (v / max) * 100)).toFixed(2)}%`, background: s.color ?? colors[si] }}
                      title={`${s.name} · ${category}: ${format(v)}`}
                    >
                      <span className={(keep === 'column' ? ci === categories.length - 1 : si === last) ? 'fc-v fc-cur' : 'fc-v'}>{format(v)}</span>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        }
        axis={
          <div className="fc-x" style={columns} aria-hidden="true">
            {categories.map((category, ci) => (
              <span key={`${category}-${ci}`} title={category}>
                {category}
              </span>
            ))}
          </div>
        }
      />
    </div>
  );
}

/**
 * Bars for figures by month. One month against another (what the period filter
 * picks) groups each figure's two bars together, grey before blue, as on the
 * Overview, instead of two lone bars at the card's far ends. Longer spans keep
 * the months along the axis.
 */
export function KzMonthBars({
  labels,
  series,
  label,
  format,
  height,
}: {
  labels: string[];
  series: Series[];
  label: string;
  format?: (value: number) => string;
  height?: number;
}) {
  if (labels.length <= 2) {
    return (
      <KzBarChart
        label={label}
        format={format}
        height={height}
        categories={series.map((s) => s.name)}
        series={labels.map((name, i) => ({ name, values: series.map((s) => s.values[i] ?? null) }))}
      />
    );
  }
  return <KzBarChart keep="column" label={label} format={format} height={height} categories={labels} series={series} />;
}

/* ── Horizontal bars ───────────────────────────────────────────────── */

export function KzHBars({
  rows,
  color = KZ_COLORS[0],
  unit,
  max: fixedMax,
}: {
  rows: { label: string; value: number; display?: string }[];
  color?: string;
  unit?: string;
  /**
   * Full-bar value. By default the longest row fills the track; pass the
   * total for "x of y" rows, or 1 of 12 would draw as a full bar.
   */
  max?: number;
}) {
  const max = fixedMax ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.label} className="hb">
          <div className="hb-l" title={r.label}>
            {r.label}
          </div>
          <div className="hb-t">
            <div className="hb-f" style={{ width: `${((r.value / max) * 100).toFixed(1)}%`, background: color }} />
          </div>
          <div className="hb-v">
            {r.display ?? r.value.toLocaleString('en-US')} {unit && <span className="muted">{unit}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
