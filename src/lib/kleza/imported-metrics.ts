/**
 * Metrics from imported workbooks (lib/kleza/imports.ts), in the same shape as
 * the live ones, so KPI cards, tables, the brief and the report treat them
 * alike. A month that was never imported is `missing` with a reason that
 * names the latest imported month — never a zero.
 */
import type { GbpMonth, SerpImport, SocialMonthImport, SocialPlatform, YelpMonth } from './workbook';
import type { ImportedView, ImportRef } from './imports';
import { missing, type Metric, type MetricFormat } from './metrics';
import { monthOf, type Month, type Period } from './period';

export function latestKey(byKey: Record<string, unknown>): string | null {
  return Object.keys(byKey).sort().pop() ?? null;
}

/** Why a month has no imported figures, phrased as the fix. */
export function importGap(source: string, byKey: Record<string, unknown>, month: Month) {
  const latest = latestKey(byKey);
  return latest
    ? `No ${source} figures were imported for ${month.label}; the latest imported month is ${monthOf(latest).label}. Import that month’s workbook under Data Import.`
    : `${source} has no live connection, and no workbook with ${source} figures has been imported for this client. Import one under Data Import.`;
}

export function importedMetric<T>(
  key: string,
  label: string,
  source: string,
  byKey: Record<string, T>,
  pick: (record: T) => number | null,
  period: Period,
  format: MetricFormat = 'int',
  better: Metric['better'] = 'up',
): Metric {
  if (!byKey[period.month.key]) return missing(key, label, source, importGap(source, byKey, period.month), format, better);
  const at = (month: Month) => {
    const record = byKey[month.key];
    return record ? pick(record) : null;
  };
  return {
    key,
    label,
    source,
    status: 'live',
    value: at(period.month),
    prev: at(period.compare),
    series: period.trail.map(at),
    seriesLabels: period.trail.map((month) => month.short),
    format,
    better,
  };
}

/* ── Yelp Ads ────────────────────────────────────────────────────────── */

export const costPerLead = (y: YelpMonth) => (y.spend != null && y.leads ? y.spend / y.leads : null);

export function yelpMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  const m = (key: string, label: string, pick: (r: YelpMonth) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    importedMetric(key, label, 'Yelp Ads', view.yelp, pick, period, format, better);
  return {
    leads: m('yelpLeads', 'Yelp leads', (r) => r.leads),
    calls: m('yelpCalls', 'Yelp calls', (r) => r.calls),
    clicks: m('yelpClicks', 'Yelp ad clicks', (r) => r.clicks),
    impressions: m('yelpImpr', 'Yelp impressions', (r) => r.impressions),
    cpc: m('yelpCpc', 'Yelp avg. CPC', (r) => r.cpc, 'money2', 'down'),
    spend: m('yelpSpend', 'Yelp spend', (r) => r.spend, 'money2', 'none'),
    avgCall: m('yelpAvgCall', 'Avg. call length', (r) => r.avgCallSeconds, 'dur'),
    cpl: m('yelpCpl', 'Yelp cost per lead', costPerLead, 'money2', 'down'),
  };
}

/* ── Business Profile ────────────────────────────────────────────────── */

export const gbpSum = (month: GbpMonth, field: 'calls' | 'visits') =>
  month.locations.some((l) => l[field] != null) ? month.locations.reduce((s, l) => s + (l[field] ?? 0), 0) : null;

export function gbpMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  const m = (key: string, label: string, pick: (r: GbpMonth) => number | null) =>
    importedMetric(key, label, 'Business Profile', view.gbp, pick, period);
  return {
    calls: m('gbpCalls', 'GBP calls', (r) => gbpSum(r, 'calls')),
    visits: m('gbpVisits', 'GBP website visits', (r) => gbpSum(r, 'visits')),
    actions: m('gbpActions', 'GBP total actions', (r) => {
      const calls = gbpSum(r, 'calls');
      const visits = gbpSum(r, 'visits');
      return calls == null && visits == null ? null : (calls ?? 0) + (visits ?? 0);
    }),
  };
}

/* ── Social (all platforms in the workbook) ──────────────────────────── */

export const platformOf = (month: SocialMonthImport | undefined, platform: string): SocialPlatform | undefined =>
  month?.platforms.find((p) => p.platform === platform);

/** Platforms the Meta connection does not cover. */
export const OFF_META = ['X (Twitter)', 'LinkedIn', 'TikTok', 'YouTube'];

export function socialImportMetrics(view: ImportedView, period: Period, platforms: string[]): Metric[] {
  return platforms.flatMap((platform) => {
    const field = (pick: (p: SocialPlatform) => number | null) => (month: SocialMonthImport) => {
      const row = platformOf(month, platform);
      return row ? pick(row) : null;
    };
    if (!Object.values(view.social).some((month) => platformOf(month, platform))) return [];
    const short = platform.replace(' (Twitter)', '');
    return [
      importedMetric(`${short}Eng`, `${short} engagements`, platform, view.social, field((p) => p.engagements), period),
      importedMetric(`${short}Reach`, `${short} ${platformOf(view.social[period.month.key], platform)?.measure ?? 'reach'}`, platform, view.social, field((p) => p.reach), period),
      importedMetric(`${short}Followers`, `${short} followers`, platform, view.social, field((p) => p.followers), period),
      // A figure the workbook does not record for this platform (TikTok engagements) is left out, not shown as "—".
    ].filter((metric) => metric.status !== 'live' || metric.value != null || metric.prev != null);
  });
}

/** "Assured DM Report October 2026.xlsx, uploaded 1 Dec 2026" */
export function provenance(ref: ImportRef | undefined) {
  if (!ref) return '';
  const day = new Date(ref.uploadedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${ref.file}, uploaded ${day}`;
}

/* ── City rankings (imported SERP tab) ───────────────────────────────── */

/** Mean of the non-null values, or null. */
export const avgOf = (values: (number | null)[]) => {
  const xs = values.filter((v): v is number => v != null);
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
};

/** The period's scan (latest on or before its last day) and the one before it. */
export function scanPair(serp: SerpImport, period: { month: Pick<Month, 'to'> }) {
  const latest = serp.scans.reduce((found, day, i) => (day && day <= period.month.to ? i : found), -1);
  return { latest, prev: latest > 0 ? latest - 1 : -1 };
}

export function cityRankingSummary(serp: SerpImport, period: { month: Pick<Month, 'to'> }) {
  const { latest, prev } = scanPair(serp, period);
  if (latest < 0) return null;
  let improved = 0;
  let declined = 0;
  let unchanged = 0;
  for (const row of serp.rows) {
    const a = row.positions[latest];
    const b = prev >= 0 ? row.positions[prev] : null;
    if (a == null || b == null) continue;
    if (a < b) improved++;
    else if (a > b) declined++;
    else unchanged++;
  }
  const at = (i: number) => (i < 0 ? null : avgOf(serp.rows.map((r) => r.positions[i])));
  const ones = (i: number) => (i < 0 ? null : serp.rows.filter((r) => r.positions[i] != null && r.positions[i]! < 2).length);
  return {
    latest,
    prev,
    improved,
    declined,
    unchanged,
    average: at(latest),
    prevAverage: at(prev),
    ones: ones(latest),
    prevOnes: ones(prev),
    tracked: serp.rows.length,
    locations: new Set(serp.rows.map((r) => r.location)).size,
  };
}

/** Average position per keyword (across cities) and per city (across keywords), latest scan vs the one before. */
export function cityRankingGroups(serp: SerpImport, latest: number, prev: number) {
  const group = (key: (row: SerpImport['rows'][number]) => string) =>
    [...new Set(serp.rows.map(key))].map((name) => {
      const rows = serp.rows.filter((row) => key(row) === name);
      return { name, count: rows.length, now: avgOf(rows.map((r) => r.positions[latest])), before: prev >= 0 ? avgOf(rows.map((r) => r.positions[prev])) : null };
    });
  return { keywords: group((r) => r.keyword), cities: group((r) => r.location).sort((a, b) => (a.now ?? 99) - (b.now ?? 99)) };
}
