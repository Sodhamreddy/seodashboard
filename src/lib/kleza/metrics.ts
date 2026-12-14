/**
 * One number on a client screen, with everything needed to show it honestly:
 * where it came from, what it was in the comparison month, which direction is
 * good, and — when there is no number — why.
 *
 * Pure: imported by server pages, client components and the report alike, so
 * a card, a table row and the PDF can never format or colour the same change
 * differently.
 */

export type MetricFormat = 'int' | 'money' | 'money2' | 'pct' | 'pos' | 'dur' | 'dec';

export type Metric = {
  key: string;
  label: string;
  /** "GA4", "Google Ads", "SERP Agent"… */
  source: string;
  /** `missing` when the provider is not connected for this client. */
  status: 'live' | 'missing';
  /** Why it is missing, phrased as the fix. */
  note?: string;
  value: number | null;
  prev: number | null;
  /** Oldest first; the trend line's points. Nulls are months with no data. */
  series: (number | null)[];
  /** Labels for `series`, e.g. ["Aug", "Sep", "Oct"]. */
  seriesLabels?: string[];
  format: MetricFormat;
  /**
   * Which direction is an improvement. Lower is better for position, CPC,
   * bounce; `none` for a figure that is a choice rather than a result (spend),
   * which then never counts as a win or a concern.
   */
  better: 'up' | 'down' | 'none';
  /** What the comparison value is, when it is not the comparison month ("Prev run"). */
  prevLabel?: string;
  /** Why there is no comparison figure, in a few words ("Google keeps 18 months"), when the reason is known. */
  prevNote?: string;
};

export type Tone = 'good' | 'bad' | 'flat';

export function formatValue(value: number | null | undefined, format: MetricFormat): string {
  if (value == null || Number.isNaN(value)) return '—';
  switch (format) {
    case 'int':
      return Math.round(value).toLocaleString('en-US');
    case 'money':
      return `$${Math.round(value).toLocaleString('en-US')}`;
    case 'money2':
      return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case 'pct':
      return `${value.toFixed(2)}%`;
    case 'pos':
      return value.toFixed(1);
    case 'dec':
      return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
    case 'dur': {
      const seconds = Math.round(value);
      return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
    }
  }
}

export function fmt(metric: Pick<Metric, 'value' | 'format'>) {
  return formatValue(metric.value, metric.format);
}

export function fmtPrev(metric: Pick<Metric, 'prev' | 'format'>) {
  return formatValue(metric.prev, metric.format);
}

/**
 * The change as shown on a badge. Positions and percentages move in points
 * ("▲ 1.4"), everything else as a relative change ("▼ 8.7%").
 *
 * A Google position's arrow follows the ranking, not the number: 40.6 → 36.5
 * climbed, so it reads "▲ 4.1" in green. `direction` stays the number's.
 */
export function change(metric: Pick<Metric, 'value' | 'prev' | 'format' | 'better'>): {
  text: string;
  tone: Tone;
  direction: 'up' | 'down' | 'flat';
} | null {
  const { value, prev } = metric;
  if (value == null || prev == null) return null;

  const absolute = metric.format === 'pos' || metric.format === 'pct';
  const delta = value - prev;
  if (!absolute && prev === 0) {
    if (value === 0) return { text: '0%', tone: 'flat', direction: 'flat' };
    const tone: Tone = metric.better === 'none' ? 'flat' : metric.better === 'up' ? 'good' : 'bad';
    return { text: 'new', tone, direction: 'up' };
  }

  const amount = absolute ? Math.abs(delta) : Math.abs((delta / prev) * 100);
  if (amount < 0.05) return { text: absolute ? '0.0' : '0.0%', tone: 'flat', direction: 'flat' };

  const direction = delta > 0 ? 'up' : 'down';
  const tone: Tone = metric.better === 'none' ? 'flat' : direction === metric.better ? 'good' : 'bad';
  const rises = metric.format === 'pos' ? direction === 'down' : direction === 'up';
  const arrow = rises ? '▲' : '▼';
  const text = absolute
    ? `${arrow} ${amount.toFixed(metric.format === 'pct' ? 2 : 1)}${metric.format === 'pct' ? ' pts' : ''}`
    : `${arrow} ${amount.toFixed(1)}%`;
  return { text, tone, direction };
}

/** Plain-language movement for briefs and AI answers: "2,551 → 2,330". */
export function movement(metric: Metric) {
  return `${fmtPrev(metric)} → ${fmt(metric)}`;
}

export function isLive(metric: Metric): metric is Metric & { value: number } {
  return metric.status === 'live' && metric.value != null;
}

/** A metric that has no provider for this client. */
export function missing(
  key: string,
  label: string,
  source: string,
  note: string,
  format: MetricFormat = 'int',
  better: Metric['better'] = 'up',
): Metric {
  return { key, label, source, status: 'missing', note, value: null, prev: null, series: [], format, better };
}
