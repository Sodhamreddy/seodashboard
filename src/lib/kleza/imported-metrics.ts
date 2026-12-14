/**
 * Metrics from imported workbooks (lib/kleza/imports.ts), in the same shape as
 * the live ones, so KPI cards, tables, the brief and the report treat them
 * alike. A month that was never imported is `missing` with a reason that
 * names the latest imported month — never a zero.
 */
import type { CampaignRow, ChannelRow, GbpMonth, SerpImport, SocialFigures, SocialMonthImport, SocialPlatform, WorkbookData, YelpMonth } from './workbook';
import type { ImportedView, ImportRef } from './imports';
import { missing, type Metric, type MetricFormat } from './metrics';
import { monthOf, shiftMonth, type Month, type Period } from './period';

/** The calendar months in a section, leaving out ranges added up for the period (`2026-08..2026-10`). */
export const monthKeys = (byKey: Record<string, unknown>) => Object.keys(byKey).filter((key) => !key.includes('..'));

export function latestKey(byKey: Record<string, unknown>): string | null {
  return monthKeys(byKey).sort().pop() ?? null;
}

/** Sources whose figures can also be entered on Data Import. */
const ENTERABLE = new Set(['Yelp Ads', 'Business Profile']);

/** "August, September and October 2026" from month keys. */
function monthList(keys: string[]) {
  const labels = keys.map((key) => monthOf(key).label);
  if (labels.length === 1) return labels[0];
  const sameYear = keys.every((key) => key.slice(0, 4) === keys[0].slice(0, 4));
  const names = sameYear ? labels.map((label) => label.replace(/ \d{4}$/, '')) : labels;
  const joined = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return sameYear ? `${joined} ${keys[0].slice(0, 4)}` : joined;
}

/** For a range some of whose months have figures: which do not, so it cannot be added up. */
function rangeGap(source: string, byKey: Record<string, unknown>, month: Month) {
  if (month.months.length < 2) return null;
  const missing = month.months.filter((key) => byKey[key] == null);
  if (!missing.length || missing.length === month.months.length) return null;
  // Name whichever list is shorter: the months missing, or the few that are on record.
  const present = month.months.filter((key) => byKey[key] != null);
  if (missing.length > present.length) {
    return `Only ${monthList(present)} of ${month.label} ${present.length === 1 ? 'has' : 'have'} ${source} figures, so the ${month.months.length} months cannot be added up.`;
  }
  return `${monthList(missing)} ${missing.length === 1 ? 'has' : 'have'} no ${source} figures, so ${month.label} cannot be added up.`;
}

/** Why a month has no imported figures, phrased as the fix. */
export function importGap(source: string, byKey: Record<string, unknown>, month: Month) {
  const partly = rangeGap(source, byKey, month);
  if (partly) return `${partly} ${ENTERABLE.has(source) ? 'Enter them, or import those months’ workbooks, under Data Import.' : 'Import those months’ workbooks under Data Import.'}`;
  const latest = latestKey(byKey);
  if (ENTERABLE.has(source)) {
    return latest
      ? `No ${source} figures are on record for ${month.label}; the latest month is ${monthOf(latest).label}. Enter them, or import that month’s workbook, under Data Import.`
      : source === 'Business Profile'
        ? 'No Business Profile figures are on record. Enter the monthly figures, or import a workbook or CSV with them, under Data Import.'
        : `${source} has no API this app can call. Enter the monthly figures, or import a workbook or CSV with them, under Data Import.`;
  }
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

/* ── Google Analytics (the workbook's "Google Analysis" tab) ─────────── */

const round2 = (value: number) => Number(value.toFixed(2));

/**
 * The tab's "Total" row as the sheet works it out: users and sessions added
 * up, bounce rate and engagement rate the plain average of the channels'
 * rates — so the dashboard shows the figure the client was sent.
 */
export function workbookChannelTotal(rows: ChannelRow[]) {
  const sum = (pick: (row: ChannelRow) => number | null) => {
    const values = rows.map(pick).filter((v): v is number => v != null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const bounce = avgOf(rows.map((row) => row.bounceRate));
  const engagement = avgOf(rows.map((row) => row.engagementRate));
  return {
    users: sum((row) => row.users),
    sessions: sum((row) => row.sessions),
    bounceRate: bounce == null ? null : round2(bounce),
    engagementRate: engagement != null ? round2(engagement) : bounce != null ? round2(100 - bounce) : null,
  };
}

/** Sessions on one of the workbook's channel rows ("Organic Search"). */
const rowSessions = (name: string) => (rows: ChannelRow[]) => rows.find((row) => row.channel.toLowerCase() === name.toLowerCase())?.sessions ?? null;

/**
 * Website figures as the imported workbook records them. Used for every month
 * the workbook covers, in place of GA4's live figures, so the KPI cards, the
 * report and the email carry the numbers the client was sent.
 */
export function analyticsImportMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  const source = 'Google Analytics (workbook)';
  const m = (key: string, label: string, pick: (rows: ChannelRow[]) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    importedMetric(key, label, source, view.analytics, pick, period, format, better);
  return {
    users: m('users', 'Website users', (rows) => workbookChannelTotal(rows).users),
    sessions: m('sessions', 'Sessions', (rows) => workbookChannelTotal(rows).sessions),
    bounce: m('bounce', 'Bounce rate', (rows) => workbookChannelTotal(rows).bounceRate, 'pct', 'down'),
    engagement: m('engagement', 'Engagement rate', (rows) => workbookChannelTotal(rows).engagementRate, 'pct'),
    organic: m('organic', 'Organic sessions', rowSessions('Organic Search')),
    paid: m('paid', 'Paid sessions', rowSessions('Paid Traffic')),
    direct: m('direct', 'Direct sessions', rowSessions('Direct')),
    social: m('socialSessions', 'Social sessions', rowSessions('Social')),
  };
}

/* ── Google Ads (the workbook's campaign tab) ────────────────────────── */

export type CampaignTotals = {
  impressions: number | null;
  clicks: number | null;
  views: number | null;
  cost: number | null;
  conversions: number | null;
  calls: number | null;
  /** 0–100 */
  ctr: number | null;
  avgCost: number | null;
};

/**
 * The tab's "Total: Campaigns" row as the sheet works it out: impressions,
 * clicks, views, cost, conversions and calls added up (blanks count as 0);
 * CTR and avg. cost the plain average of the campaigns' own.
 */
export function workbookCampaignTotal(rows: CampaignRow[]): CampaignTotals {
  const sum = (pick: (row: CampaignRow) => number | null) => (rows.length ? round2(rows.reduce((s, row) => s + (pick(row) ?? 0), 0)) : null);
  const ctr = avgOf(rows.map((row) => row.ctr));
  const avgCost = avgOf(rows.map((row) => row.avgCost));
  return {
    impressions: sum((row) => row.impressions),
    clicks: sum((row) => row.clicks),
    views: sum((row) => row.views),
    cost: sum((row) => row.cost),
    conversions: sum((row) => row.conversions),
    calls: sum((row) => row.phoneCalls),
    ctr: ctr == null ? null : round2(ctr),
    avgCost: avgCost == null ? null : round2(avgCost),
  };
}

/**
 * Google Ads as the imported workbook records it, under the live metrics'
 * keys: used for a month the live account has no figures for, so the screen,
 * the report and the email agree.
 */
export function adsImportMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  const source = 'Google Ads (workbook)';
  const byKey = Object.fromEntries(Object.entries(view.ads).filter(([, rows]) => rows.length));
  const m = (key: string, label: string, pick: (t: CampaignTotals) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    importedMetric(key, label, source, byKey, (rows) => pick(workbookCampaignTotal(rows)), period, format, better);
  return {
    impressions: m('impressions', 'Google Ads impressions', (t) => t.impressions),
    clicks: m('clicks', 'Google Ads clicks', (t) => t.clicks),
    ctr: m('ctr', 'Google Ads click rate', (t) => t.ctr, 'pct'),
    cpc: m('cpc', 'Cost per click', (t) => t.avgCost, 'money2', 'down'),
    spend: m('spend', 'Google Ads spend', (t) => t.cost, 'money2', 'none'),
    conversions: m('conversions', 'Google Ads conversions', (t) => t.conversions, 'dec'),
    cpa: m('cpa', 'Cost per conversion', (t) => (t.cost != null && t.conversions ? t.cost / t.conversions : null), 'money2', 'down'),
    calls: m('adsCalls', 'Google Ads phone calls', (t) => t.calls),
  };
}

/* ── Yelp Ads ────────────────────────────────────────────────────────── */

export const costPerLead = (y: YelpMonth) => (y.spend != null && y.leads ? y.spend / y.leads : null);

export function yelpMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  // A range shown from only its months on record says so on every figure.
  const part = view.from.yelp?.[period.month.key]?.partial;
  const m = (key: string, label: string, pick: (r: YelpMonth) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    importedMetric(key, part ? `${label} · ${part.have} of ${part.of} months` : label, 'Yelp Ads', view.yelp, pick, period, format, better);
  return {
    leads: m('yelpLeads', 'Yelp leads', (r) => r.leads),
    calls: m('yelpCalls', 'Yelp calls', (r) => r.calls),
    clicks: m('yelpClicks', 'Yelp ad clicks', (r) => r.clicks),
    impressions: m('yelpImpr', 'Yelp impressions', (r) => r.impressions),
    cpc: m('yelpCpc', 'Yelp cost per click', (r) => r.cpc, 'money2', 'down'),
    spend: m('yelpSpend', 'Yelp spend', (r) => r.spend, 'money2', 'none'),
    avgCall: m('yelpAvgCall', 'Avg. call length', (r) => r.avgCallSeconds, 'dur'),
    cpl: m('yelpCpl', 'Yelp cost per lead', costPerLead, 'money2', 'down'),
  };
}

/* ── Business Profile ────────────────────────────────────────────────── */

export const gbpSum = (month: GbpMonth, field: 'calls' | 'visits' | 'directions' | 'views') =>
  month.locations.some((l) => l[field] != null) ? month.locations.reduce((s, l) => s + (l[field] ?? 0), 0) : null;

/**
 * Why a month has no Business Profile figures, phrased as the fix: which months
 * are on record, how to fill this one, and when Google's own figures will.
 */
export function gbpGap(view: ImportedView, month: Month) {
  // Ranges added up for this period live in the view too; only months are on record.
  const keys = monthKeys(view.gbp).sort();
  const span = !keys.length ? '' : keys.length === 1 ? monthOf(keys[0]).label : `${monthOf(keys[0]).label} to ${monthOf(keys[keys.length - 1]).label}`;
  const saved =
    rangeGap('Business Profile', view.gbp, month) ??
    (keys.length ? `${month.label} has no Business Profile figures; those on record run from ${span}.` : `No Business Profile figures are on record for ${month.label}.`);
  const fix = month.months.length > 1 ? 'Enter the missing months under Data Import, or import workbooks that have them.' : 'Enter them under Data Import, or import a workbook that has them.';
  const live = view.gbpLive;
  if (!live) return `${saved} ${fix}`;
  if (live.state === 'live') return `${saved} Google’s own figures cover the last 18 complete months, all Google keeps. ${fix}`;
  // A wrong or missing listing in Settings is the thing to fix, so it comes first and alone.
  if (live.fix === 'settings') return live.reason;
  return `${saved} ${fix} Google’s own figures: ${live.reason}`;
}

export function gbpMetrics(view: ImportedView, period: Period): Record<string, Metric> {
  // A range shown from only its months on record says so on every figure.
  const part = view.from.gbp?.[period.month.key]?.partial;
  const m = (key: string, label: string, pick: (r: GbpMonth) => number | null) => {
    const metric = importedMetric(key, part ? `${label} · ${part.have} of ${part.of} months` : label, 'Business Profile', view.gbp, pick, period);
    if (metric.status !== 'live') return { ...metric, note: gbpGap(view, period.month) };
    // Google answers for its last 18 months only: an older comparison is missing, not zero.
    return metric.prev == null && !view.gbp[period.compare.key] ? { ...metric, prevNote: 'Google keeps only 18 months' } : metric;
  };
  return {
    calls: m('gbpCalls', 'Business Profile calls', (r) => gbpSum(r, 'calls')),
    visits: m('gbpVisits', 'Business Profile website visits', (r) => gbpSum(r, 'visits')),
    directions: m('gbpDirections', 'Direction requests', (r) => gbpSum(r, 'directions')),
    views: m('gbpViews', 'Profile views', (r) => gbpSum(r, 'views')),
    actions: m('gbpActions', 'Business Profile actions', (r) => {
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

/**
 * A platform's comparison month as the month's own block shows it: its
 * summary box's second row when the comparison is the month right before,
 * each blank (Instagram's box has no engagements) filled from that month's
 * own block.
 */
export function platformBefore(view: ImportedView, platform: string, month: Month, compare: Month): SocialFigures | null {
  const own = platformOf(view.social[compare.key], platform);
  // The workbook's own box records the calendar month before; a range has no such box.
  const box = month.months.length === 1 && compare.key === shiftMonth(month.key, 1) ? (platformOf(view.social[month.key], platform)?.prev ?? null) : null;
  if (!own && !box) return null;
  return {
    reach: box?.reach ?? own?.reach ?? null,
    engagements: box?.engagements ?? own?.engagements ?? null,
    rate: box?.rate ?? own?.rate ?? null,
    followers: box?.followers ?? own?.followers ?? null,
  };
}

export function socialImportMetrics(view: ImportedView, period: Period, platforms: string[]): Metric[] {
  return platforms.flatMap((platform) => {
    const field = (pick: (p: SocialPlatform) => number | null) => (month: SocialMonthImport) => {
      const row = platformOf(month, platform);
      return row ? pick(row) : null;
    };
    if (!Object.values(view.social).some((month) => platformOf(month, platform))) return [];
    const short = platform.replace(' (Twitter)', '');
    const before = platformBefore(view, platform, period.month, period.compare);
    // The comparison is the month's block's own (its summary box), as the client saw it.
    const withBefore = (metric: Metric, value: number | null | undefined): Metric =>
      metric.status === 'live' && value != null ? { ...metric, prev: value } : metric;
    return [
      withBefore(importedMetric(`${short}Eng`, `${short} engagements`, platform, view.social, field((p) => p.engagements), period), before?.engagements),
      withBefore(
        importedMetric(`${short}Reach`, `${short} ${platformOf(view.social[period.month.key], platform)?.measure ?? 'reach'}`, platform, view.social, field((p) => p.reach), period),
        before?.reach,
      ),
      withBefore(importedMetric(`${short}Followers`, `${short} followers`, platform, view.social, field((p) => p.followers), period), before?.followers),
      // A figure the workbook does not record for this platform (TikTok engagements) is left out, not shown as "—".
    ].filter((metric) => metric.status !== 'live' || metric.value != null || metric.prev != null);
  });
}

/**
 * What the import flagged on a section's tab (a total that does not add up, a
 * figure in the wrong column), as data notes for the screen showing that
 * month. Only the newest upload's checks are kept, so a month that came from
 * an earlier upload has none. SERP and AI SERP use the month key ''.
 */
export function workbookChecks(view: ImportedView, section: keyof WorkbookData, monthKey: string): { source: string; text: string }[] {
  const ref = view.from[section]?.[monthKey];
  const upload = view.latest && ref && view.latest.id === ref.id ? view.latest : null;
  const tab = upload?.sheets.find((sheet) => sheet.section === section)?.sheet;
  return (upload?.warnings.filter((w) => w.sheet === tab) ?? []).map((w) => ({ source: 'Workbook check', text: `${w.issue} ${w.resolution}.` }));
}

const savedDay = (ref: ImportRef) => new Date(ref.uploadedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "Assured DM Report October 2026.xlsx, uploaded 1 Dec 2026"; typed-in figures: "figures entered by hand on 8 Dec 2026". */
export function provenance(ref: ImportRef | undefined) {
  if (!ref) return '';
  if (ref.range) return `each month’s own figures (${ref.range}), added up`;
  if (ref.live) return `Google Business Profile, read ${savedDay(ref)}`;
  if (ref.entered && !ref.file) return `figures entered by hand on ${savedDay(ref)}`;
  return `${ref.file}, uploaded ${savedDay(ref)}`;
}

/** Where a month's figures came from, as a sentence: "Imported from …, uploaded 1 Dec 2026" or "Entered by hand on 8 Dec 2026 by admin". */
export function fromNote(ref: ImportRef | undefined): string {
  if (!ref) return '';
  if (ref.partial) return `Only ${ref.partial.have} of ${ref.partial.of} months are on record (${ref.partial.months}) and added up, not compared. ${fromNote({ ...ref, partial: undefined })}`;
  if (ref.range) return `Added up from each month’s own figures (${ref.range})`;
  if (ref.live) return `From Google Business Profile, read ${savedDay(ref)}`;
  if (ref.entered && !ref.file) return `Entered by hand on ${savedDay(ref)}${ref.by ? ` by ${ref.by}` : ''}`;
  return `Imported from ${provenance(ref)}`;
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
