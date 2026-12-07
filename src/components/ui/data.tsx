'use client';

import { useId, useMemo, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Badge, cx, type Tone } from './primitives';

/* ── Delta ─────────────────────────────────────────────────────────────
 * Direction is carried by an arrow glyph plus a sign, so colour is never
 * the only channel. `inverted` is for metrics where lower is better
 * (average position, CPA).
 */

export function Delta({
  value,
  suffix = '',
  inverted = false,
  label,
}: {
  value: number;
  suffix?: string;
  inverted?: boolean;
  label?: string;
}) {
  if (!Number.isFinite(value) || value === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
        ±0{suffix} {label}
      </span>
    );
  }

  const improving = inverted ? value < 0 : value > 0;
  const magnitude = Math.abs(value);
  const formatted = magnitude >= 100 ? magnitude.toFixed(0) : magnitude.toFixed(1).replace(/\.0$/, '');

  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 text-2xs font-medium tnum',
        improving ? 'text-delta-up' : 'text-delta-down',
      )}
    >
      <Icon name={value > 0 ? 'arrowUp' : 'arrowDown'} size={11} />
      {formatted}
      {suffix}
      {label && <span className="text-ink-muted">{label}</span>}
    </span>
  );
}

/* ── Sparkline ─────────────────────────────────────────────────────── */

export function Sparkline({
  values,
  width = 108,
  height = 30,
  strokeVar = 'var(--series-1)',
}: {
  values: number[];
  width?: number;
  height?: number;
  strokeVar?: string;
}) {
  // useId is stable across SSR and hydration; a module counter would not be.
  const gradientId = `spark${useId().replace(/:/g, '')}`;

  const points = useMemo(() => {
    const clean = values.filter((value) => Number.isFinite(value));
    if (clean.length < 2) return null;

    const min = Math.min(...clean);
    const max = Math.max(...clean);
    const span = max - min || 1;
    const padding = 3;
    const innerHeight = height - padding * 2;

    return clean.map((value, index) => {
      const x = (index / (clean.length - 1)) * width;
      const y = padding + innerHeight - ((value - min) / span) * innerHeight;
      return { x, y };
    });
  }, [values, width, height]);

  if (!points) return null;
  const last = points[points.length - 1];
  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  // Close the path down to the baseline so the fill has an area to shade.
  const area = `${line} ${width},${height} 0,${height}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeVar} stopOpacity={0.28} />
          <stop offset="100%" stopColor={strokeVar} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradientId})`} stroke="none" />
      <polyline
        points={line}
        fill="none"
        stroke={strokeVar}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 2px surface ring keeps the end marker legible over the line */}
      <circle cx={last.x} cy={last.y} r={3.5} fill={strokeVar} stroke="var(--surface-1)" strokeWidth={2} />
    </svg>
  );
}

/* ── Stat tile ─────────────────────────────────────────────────────── */

export function StatTile({
  label,
  value,
  unit,
  delta,
  deltaSuffix = '%',
  deltaInverted,
  deltaLabel,
  footnote,
  spark,
  icon,
  tone,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  delta?: number;
  deltaSuffix?: string;
  deltaInverted?: boolean;
  deltaLabel?: string;
  footnote?: string;
  spark?: number[];
  icon?: IconName;
  tone?: Tone;
}) {
  return (
    <div data-stat-tile className="surface-card surface-card-hover rounded-card border border-hairline p-4">
      <div className="flex items-start justify-between gap-3">
        <p data-stat-label className="text-2xs font-medium text-ink-muted">
          {label}
        </p>
        {icon && <Icon name={icon} size={15} className="shrink-0 text-ink-muted" />}
      </div>

      <div className="mt-2 flex items-end gap-1.5">
        <span data-stat-value className="text-[1.75rem] font-semibold leading-none text-ink">
          {value}
        </span>
        {unit && <span className="pb-0.5 text-xs text-ink-secondary">{unit}</span>}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          {delta !== undefined && (
            <Delta value={delta} suffix={deltaSuffix} inverted={deltaInverted} label={deltaLabel} />
          )}
          {footnote && (
            <p data-stat-detail className="mt-1 truncate text-2xs text-ink-muted">
              {footnote}
            </p>
          )}
          {tone && !footnote && delta === undefined && <Badge tone={tone}>{label}</Badge>}
        </div>
        {spark && spark.length > 1 && <Sparkline values={spark} />}
      </div>
    </div>
  );
}
