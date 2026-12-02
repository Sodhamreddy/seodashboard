/**
 * Charts drawn the way the Claude Design canvas draws them — inline SVG in a
 * 640×230 frame, the same gridlines, type sizes and colours — but computed
 * from real series instead of fixed coordinates.
 *
 * No hooks, so server pages render them directly.
 */
export const KZ_COLORS = ['#2563EB', '#C2410C', '#0F766E', '#6D28D9', '#A16207', '#BE185D'];
const PREV_COLOR = '#A3B1C6';

/** A round axis maximum: 1, 2, 2.5 or 5 × 10ⁿ at or above `value`. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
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

/* ── Line chart ────────────────────────────────────────────────────── */

export type Series = { name: string; values: (number | null)[]; color?: string };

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
  /** Drawing height against a 640 width: lower is a wider, shorter chart. */
  height?: number;
}) {
  const W = 640;
  const left = 48;
  const right = 624;
  const top = 14;
  const bottom = height - 30;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const max = niceMax(Math.max(0, ...all));
  const lo = invert ? Math.max(1, Math.floor(Math.min(...all, max))) : 0;
  const yOf = (v: number) =>
    invert ? top + ((v - lo) / Math.max(1, max - lo)) * (bottom - top) : bottom - (v / max) * (bottom - top);
  const xOf = (i: number) => (labels.length <= 1 ? (left + right) / 2 : left + (i / (labels.length - 1)) * (right - left));
  const ticks = [0, 1, 2, 3, 4].map((k) => (invert ? lo + ((max - lo) * k) / 4 : (max * k) / 4));

  return (
    <div className="chart-fig">
      <KzLegend items={series.map((s, i) => ({ name: s.name, color: s.color ?? KZ_COLORS[i] }))} />
      <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={right} y1={yOf(t)} y2={yOf(t)} stroke="#EEF2F6" strokeWidth="1" />
            <text x="40" y={yOf(t) + 4} textAnchor="end" fontSize="11" fill="#64748B">
              {format(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={`${l}-${i}`} x={xOf(i)} y={height - 8} textAnchor="middle" fontSize="11" fill="#64748B">
            {l}
          </text>
        ))}
        {series.map((s, si) => {
          const color = s.color ?? KZ_COLORS[si];
          const pts = s.values.map((v, i) => (v == null ? null : { x: xOf(i), y: yOf(v), v, l: labels[i] }));
          const drawn = pts.filter((p): p is NonNullable<typeof p> => p != null);
          return (
            <g key={s.name}>
              {drawn.length > 1 && (
                <polyline
                  points={drawn.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {drawn.map((p) => (
                <circle key={p.l} cx={p.x} cy={p.y} r="4.5" fill="#fff" stroke={color} strokeWidth="2.5">
                  <title>{`${s.name} · ${p.l}: ${format(p.v)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ── Grouped bars (this period against the comparison) ─────────────── */

export function KzBarChart({
  categories,
  series,
  label,
  format = tick,
  height = 230,
}: {
  categories: string[];
  /** Usually two: the comparison month (grey) then the reporting month (blue). */
  series: Series[];
  label: string;
  format?: (value: number) => string;
  /** Drawing height against a 640 width: lower is a wider, shorter chart. */
  height?: number;
}) {
  const left = 48;
  const right = 628;
  const top = 18;
  const bottom = height - 34;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const max = niceMax(Math.max(0, ...all));
  const yOf = (v: number) => bottom - (v / max) * (bottom - top);
  const slot = (right - left) / Math.max(1, categories.length);
  const barW = Math.min(32, (slot - 16) / Math.max(1, series.length));
  const colors = series.length === 2 ? [PREV_COLOR, KZ_COLORS[0]] : KZ_COLORS;

  return (
    <div className="chart-fig">
      <KzLegend items={series.map((s, i) => ({ name: s.name, color: s.color ?? colors[i] }))} />
      <svg className="chart" viewBox={`0 0 640 ${height}`} role="img" aria-label={label}>
        {[0, 1, 2, 3, 4].map((k) => {
          const t = (max * k) / 4;
          return (
            <g key={k}>
              <line x1={left} x2={right} y1={yOf(t)} y2={yOf(t)} stroke="#EEF2F6" />
              <text x="40" y={yOf(t) + 4} textAnchor="end" fontSize="11" fill="#64748B">
                {format(t)}
              </text>
            </g>
          );
        })}
        {categories.map((category, ci) => {
          const groupW = barW * series.length + 2 * (series.length - 1);
          const x0 = left + slot * ci + (slot - groupW) / 2;
          return (
            <g key={category}>
              {series.map((s, si) => {
                const v = s.values[ci];
                if (v == null) return null;
                const x = x0 + si * (barW + 2);
                const h = Math.max(1, bottom - yOf(v));
                return (
                  <g key={s.name}>
                    <rect x={x} y={bottom - h} width={barW} height={h} rx="3" fill={s.color ?? colors[si]}>
                      <title>{`${s.name} · ${category}: ${format(v)}`}</title>
                    </rect>
                    <text x={x + barW / 2} y={bottom - h - 4} textAnchor="middle" fontSize="10" fill="#334155">
                      {format(v)}
                    </text>
                  </g>
                );
              })}
              <text x={left + slot * ci + slot / 2} y={height - 12} textAnchor="middle" fontSize="11" fill="#475569">
                {category.length > 16 ? `${category.slice(0, 15)}…` : category}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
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
