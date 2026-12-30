/**
 * Server-side data for the client screens.
 *
 * Every figure comes from a provider the app already had — GA4 through
 * getTrafficReport, Google Ads through getAdsReport, rankings from the SERP
 * Agent's stored runs (or Search Console), AI answers from the stored Gemini
 * runs — scoped to one client from the roster and one reporting month.
 *
 * These screens put a real client's name above every number, so a provider
 * without a live account yields a `missing` metric carrying the provider's own
 * explanation, never a stand-in figure.
 */
import { loadClients, type Client } from '@/lib/clients';
import { cookies } from 'next/headers';
import { providerIdsFor } from '@/lib/client-config';
import { DOMAIN_COOKIE, getActiveDomain } from '@/lib/domain';
import { lockedClient } from '@/lib/viewer';
import { normalizeDomain } from '@/lib/env';
import { getAdsReport, type AdsReport } from '@/lib/providers/ads';
import { loadAiVisibility, type AiVisibilityStore } from '@/lib/providers/aiVisibility';
import type { Ga4Report } from '@/lib/providers/ga4';
import { getKeywordReport } from '@/lib/providers/keywords';
import { getBoostedAds, getSocialMonth, pageBoosts, resolveMetaPage, type BoostScan, type MetaPage, type SocialMonth } from '@/lib/providers/meta';
import { loadSerp } from '@/lib/providers/serp';
import { getTrafficReport } from '@/lib/providers/traffic';
import { compareSnapshots, serpTrend, type SerpRow, type SerpSummary } from '@/lib/serp';
import { diskCached, monthTtl } from './cache';
import {
  adsImportMetrics,
  analyticsImportMetrics,
  fromNote,
  gbpGap,
  gbpMetrics,
  importedMetric,
  OFF_META,
  provenance,
  socialImportMetrics,
  yelpMetrics,
} from './imported-metrics';
import { cityBandsAt, cityPageOneMetric, citySeries, loadCitySerp } from './city-serp';
import { loadImported, type ImportedView } from './imports';
import { change, fmt, fmtPrev, isLive, missing, movement, type Metric, type MetricFormat } from './metrics';
import { daysOf, isRange, monthOf, resolvePeriod, type Month, type Period } from './period';
import { socialRange, withRanges } from './ranges';
import {
  type AdsSource,
  adsSource,
  channelGrid,
  channelMonth,
  type ChannelSource,
  channelSource,
  OTHER_CHANNELS,
  sheetChannelOf,
} from './sheets';

/* ── Client ──────────────────────────────────────────────────────────── */

export type ClientContext = {
  clients: Client[];
  domain: string;
  client: Client | null;
  /** The roster name, or the domain for a site that is not in the roster. */
  name: string;
};

/**
 * The active client (the top-bar cookie), or the one a URL names. With no
 * client chosen yet, the first one in the roster — never the placeholder
 * default domain, which belongs to nobody.
 */
export async function loadClientContext(domain?: string | null): Promise<ClientContext> {
  const clients = await loadClients();
  // A client login sees its own client whatever the URL or cookie asks for, and no other in the list.
  const locked = await lockedClient();
  if (locked) {
    const own = clients.find((entry) => entry.domain === locked) ?? null;
    return { clients: own ? [own] : [], domain: locked, client: own, name: own?.name ?? locked };
  }
  // The cookie is read only when no client is named: a scheduled email is sent
  // outside any browser request, where there are no cookies to read.
  const chosen = domain ? null : cookies().get(DOMAIN_COOKIE)?.value;
  const wanted = domain
    ? normalizeDomain(domain)
    : !chosen && clients.length > 0
      ? clients[0].domain
      : getActiveDomain();
  const client = clients.find((entry) => entry.domain === wanted) ?? null;
  return { clients, domain: wanted, client, name: client?.name ?? wanted };
}

/**
 * The period for a client screen: the URL's month and comparison, else last
 * month against the month before it (in December: November vs October),
 * whatever month an imported workbook ends on. The same for every client.
 */
export async function clientPeriod(params?: { month?: string | string[]; compare?: string | string[] }): Promise<Period> {
  return resolvePeriod(params);
}

/**
 * Months a period needs fetched: its trend trail, the month (or range) and the
 * comparison. Sources asked by date fetch a range in one go.
 */
export function periodMonths(period: Period): Month[] {
  const all = new Map<string, Month>();
  for (const month of [...period.trail, period.month, period.compare]) all.set(month.key, month);
  return [...all.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const daysIn = (month: Month) => daysOf(month);

/* ── GA4 ─────────────────────────────────────────────────────────────── */

export type TrafficByMonth = {
  status: 'live' | 'missing';
  note: string;
  provider: string;
  byKey: Record<string, Ga4Report | null>;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function loadTraffic(domain: string, months: Month[]): Promise<TrafficByMonth> {
  /*
   * One month at a time. Each GA4 report already runs four queries in
   * parallel, and GA4 caps concurrent requests per property (about ten):
   * three months at once answered 429 "Exhausted concurrent requests quota".
   * Successful reports are cached for five minutes, so this costs little.
   */
  const reports: Awaited<ReturnType<typeof getTrafficReport>>[] = [];
  // The property is part of the cache key: correcting it in Settings must not keep showing the old one's months.
  const property = (await providerIdsFor(domain)).ga4PropertyId ?? 'auto';
  for (const month of months) {
    const fetchMonth = async () => {
      const load = () => getTrafficReport(domain, daysIn(month), { from: month.from, to: month.to });
      let report = await load();
      if (!report.data && /429|exhausted|quota/i.test(report.provider.note)) {
        await sleep(1500);
        report = await load();
      }
      return report;
    };
    // Kept on disk per client and month (lib/kleza/cache.ts); failures are not.
    // v2: channel rows carry users and bounce rate. v3: every channel, not the top 10.
    reports.push(await diskCached(`ga4v3:${domain}:${property}:${month.key}`, monthTtl(month.key), fetchMonth, (r) => r.data != null));
  }
  const live = reports.find((report) => report.data);
  const failed = reports.find((report) => !report.data);
  return {
    status: live ? 'live' : 'missing',
    note: live ? '' : failed?.provider.note || 'Google Analytics is not connected for this client.',
    provider: live?.provider.provider ?? 'GA4',
    byKey: Object.fromEntries(months.map((month, i) => [month.key, reports[i].data])),
  };
}

/** Sessions on the channels whose name passes `test`. */
export function channelSessions(report: Ga4Report, test: (channel: string) => boolean) {
  return report.channels.filter((row) => test(row.channel)).reduce((sum, row) => sum + row.sessions, 0);
}
// The workbook's rows (lib/kleza/sheets.ts), so a GA4 month's organic and paid
// figures mean what the channel table's rows mean.
export const isOrganic = (channel: string) => sheetChannelOf(channel) === 'Organic Search';
export const isPaid = (channel: string) => sheetChannelOf(channel) === 'Paid Traffic';
export const isDirect = (channel: string) => channel === 'Direct';

/* ── Google Ads ──────────────────────────────────────────────────────── */

export type AdsByMonth = {
  status: 'live' | 'missing';
  note: string;
  provider: string;
  byKey: Record<string, AdsReport | null>;
};

export async function loadAds(domain: string, months: Month[]): Promise<AdsByMonth> {
  // Only a live account counts.
  const usable = (report: AdsReport) => report.available && report.provider.mode === 'live';
  // The account is part of the cache key, as the GA4 property is.
  const account = (await providerIdsFor(domain)).adsCustomerId ?? 'none';
  const reports = await Promise.all(
    months.map((month) =>
      diskCached(
        // v2: campaigns carry bid strategy, budget period, calls and video views.
        `adsv2:${domain}:${account}:${month.key}`,
        monthTtl(month.key),
        () => getAdsReport(domain, daysIn(month), { from: month.from, to: month.to }),
        usable,
      ),
    ),
  );
  const live = reports.find(usable);
  const sample = reports[reports.length - 1];
  return {
    status: live ? 'live' : 'missing',
    note: live
      ? ''
      : sample?.provider.note ||
        (sample && !sample.available
          ? 'Google Ads is not set up for this client. Add its Google Ads account ID in Settings.'
          : 'Google Ads is not connected.'),
    provider: live?.provider.provider ?? 'Google Ads',
    byKey: Object.fromEntries(months.map((month, i) => [month.key, usable(reports[i]) ? reports[i] : null])),
  };
}

/* ── Rankings ────────────────────────────────────────────────────────── */

export type Positions = {
  status: 'live' | 'missing';
  note: string;
  source: 'SERP Agent' | 'Search Console';
  value: number | null;
  prev: number | null;
  series: (number | null)[];
  seriesLabels: string[];
  prevLabel: string;
  /** When the latest SERP run happened. */
  at: string | null;
  /** SERP Agent only: latest run against the one before it. */
  summary: SerpSummary | null;
  rows: SerpRow[];
  trend: { date: string; averagePosition: number | null; top10: number }[];
  /** Search Console only. */
  top3: number | null;
  top10: number | null;
};

const shortDay = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * Average Google position: from the SERP Agent's runs when it has reported for
 * this client, otherwise from Search Console's own average position.
 */
export async function loadPositions(domain: string): Promise<Positions> {
  const store = await loadSerp(domain);
  const snapshots = [...(store.snapshots ?? [])].sort((a, b) => a.at.localeCompare(b.at));

  if (snapshots.length > 0) {
    const latest = snapshots[snapshots.length - 1];
    const previous = snapshots[snapshots.length - 2];
    const { rows, summary } = compareSnapshots(latest, previous);
    const trend = serpTrend(snapshots);
    const lastThree = trend.slice(-3);
    const prevAverage = previous ? compareSnapshots(previous, undefined).summary.averagePosition : null;
    return {
      status: 'live',
      note: '',
      source: 'SERP Agent',
      value: summary.averagePosition,
      prev: prevAverage,
      series: lastThree.map((point) => point.averagePosition),
      seriesLabels: lastThree.map((point) => shortDay(point.date)),
      prevLabel: 'Prev. run',
      at: latest.at,
      summary,
      rows,
      trend,
      top3: summary.top3,
      top10: summary.top10,
    };
  }

  // Search Console's rolling 28 days: two hours on disk is plenty fresh.
  const keywords = await diskCached(
    `gsc:${domain}`,
    2 * 3_600_000,
    () => getKeywordReport(domain).catch(() => null),
    (report) => report != null && report.source === 'gsc' && report.provider.mode === 'live',
  );
  if (keywords && keywords.source === 'gsc' && keywords.provider.mode === 'live') {
    const ranked = keywords.keywords.filter((row) => row.position != null);
    const withPrev = ranked.filter((row) => row.previousPosition != null);
    const prev = withPrev.length
      ? Number((withPrev.reduce((sum, row) => sum + (row.previousPosition ?? 0), 0) / withPrev.length).toFixed(1))
      : null;
    const value = ranked.length ? Number(keywords.summary.averagePosition.toFixed(1)) : null;
    return {
      status: value == null ? 'missing' : 'live',
      note: value == null ? 'Search Console has no ranking keywords for this site yet.' : '',
      source: 'Search Console',
      value,
      prev,
      series: [prev, value],
      seriesLabels: ['Previous', 'Latest'],
      prevLabel: 'Prev.',
      at: keywords.generatedAt,
      summary: null,
      rows: [],
      trend: [],
      top3: keywords.summary.top3,
      top10: keywords.summary.top10,
    };
  }

  return {
    status: 'missing',
    note:
      'No rankings yet: the SERP Agent has not reported for this client and Search Console has no verified property for it.',
    source: 'SERP Agent',
    value: null,
    prev: null,
    series: [],
    seriesLabels: [],
    prevLabel: 'Prev. run',
    at: null,
    summary: null,
    rows: [],
    trend: [],
    top3: null,
    top10: null,
  };
}

/* ── AI visibility ───────────────────────────────────────────────────── */

export type AiSummary = {
  status: 'live' | 'missing';
  note: string;
  store: AiVisibilityStore;
  /** Latest keyword run on Gemini, the engine that is wired. */
  checked: number;
  cited: number;
  mentioned: number;
  at: string | null;
};

export async function loadAi(domain: string): Promise<AiSummary> {
  const store = await loadAiVisibility(domain);
  const run = store.gemini ?? store.questions?.gemini;
  return {
    status: run ? 'live' : 'missing',
    note: run ? '' : 'No AI visibility check has run for this client yet. Run one from AI Visibility.',
    store,
    checked: run?.summary.checked ?? 0,
    cited: run?.summary.cited ?? 0,
    mentioned: run?.summary.mentioned ?? 0,
    at: run?.at ?? null,
  };
}

/* ── Social (Facebook Page + Instagram) ──────────────────────────────── */

export type SocialByMonth = {
  status: 'live' | 'missing';
  note: string;
  page: MetaPage | null;
  /** Pages the token can read, offered when none is set for this client. */
  pages: MetaPage[];
  byKey: Record<string, SocialMonth | null>;
};

export async function loadSocial(domain: string, months: Month[]): Promise<SocialByMonth> {
  const resolved = await resolveMetaPage(domain);
  if (!resolved.ok) return { status: 'missing', note: resolved.note, page: null, pages: resolved.pages, byKey: {} };
  const page = resolved.page;
  const one = (month: Month) =>
    diskCached(
      // meta4: posts carry their reach, clicks and time, Instagram its month-end followers; no count below zero.
      `meta4:${page.id}:${month.key}`,
      monthTtl(month.key),
      () => getSocialMonth(page, month.from, month.to).catch(() => null),
      (report) => report != null,
    );
  const reports = await Promise.all(
    months.map(async (month) => {
      // Meta answers at most about three months of daily figures at once; a longer range is its months added up.
      if (!isRange(month) || daysOf(month) <= 92) return one(month);
      const parts = await Promise.all(month.months.map((key) => one(monthOf(key))));
      return parts.every((part): part is SocialMonth => part != null) ? socialRange(parts) : null;
    }),
  );
  const any = reports.some((report) => report != null);
  return {
    status: any ? 'live' : 'missing',
    note: any ? '' : `Meta returned no insights for ${page.name}.`,
    page,
    pages: [],
    byKey: Object.fromEntries(months.map((month, i) => [month.key, reports[i]])),
  };
}

/**
 * The boosted posts of a client's Page (and its Instagram) in a month, from
 * Meta Ads: one scan of every ad account the token reads, kept on disk per
 * month and shared by all clients. A scan with an account that did not answer
 * is not kept, so the next load asks again.
 */
export async function loadBoosts(page: MetaPage, month: Month): Promise<BoostScan> {
  const scan = await diskCached(
    `meta-ads:${month.from}..${month.to}`,
    monthTtl(month.key),
    () => getBoostedAds(month.from, month.to),
    (result) => !result.error && result.failed === 0,
  );
  return { ...scan, ads: pageBoosts(scan, page) };
}

/**
 * Live first: a month's social figures come from the imported workbook only
 * when Meta has nothing for it (not connected, or no insights that month).
 */
export function socialFromWorkbook(social: SocialByMonth, view: ImportedView, month: Month) {
  if (social.status === 'live' && social.byKey[month.key]) return false;
  return Boolean(view.social[month.key]?.platforms.length);
}

/* ── Metric builders ─────────────────────────────────────────────────── */

function fromMonths<R>(
  key: string,
  label: string,
  source: string,
  data: { status: 'live' | 'missing'; note: string; byKey: Record<string, R | null> },
  pick: (report: R) => number | null,
  period: Period,
  format: MetricFormat,
  better: Metric['better'] = 'up',
): Metric {
  if (data.status !== 'live') return missing(key, label, source, data.note, format, better);
  const at = (month: Month) => {
    const report = data.byKey[month.key];
    return report ? pick(report) : null;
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

export function trafficMetrics(traffic: TrafficByMonth, period: Period): Record<string, Metric> {
  const m = (key: string, label: string, pick: (r: Ga4Report) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    fromMonths(key, label, 'GA4', traffic, pick, period, format, better);
  return {
    users: m('users', 'Website users', (r) => r.totals.users),
    newUsers: m('newUsers', 'New users', (r) => r.totals.newUsers),
    sessions: m('sessions', 'Sessions', (r) => r.totals.sessions),
    pageviews: m('pageviews', 'Page views', (r) => r.totals.pageviews),
    bounce: m('bounce', 'Bounce rate', (r) => r.totals.bounceRate, 'pct', 'down'),
    // GA4 defines engagement rate as exactly 100% minus bounce rate.
    engagement: m('engagement', 'Engagement rate', (r) => (r.totals.sessions > 0 ? Number((100 - r.totals.bounceRate).toFixed(2)) : null), 'pct'),
    avgSession: m('avgSession', 'Avg. time on site', (r) => r.totals.avgSessionSeconds, 'dur'),
    organic: m('organic', 'Organic sessions', (r) => channelSessions(r, isOrganic)),
    paid: m('paid', 'Paid sessions', (r) => channelSessions(r, isPaid)),
    direct: m('direct', 'Direct sessions', (r) => channelSessions(r, isDirect)),
  };
}

export function adsMetrics(ads: AdsByMonth, period: Period): Record<string, Metric> {
  const m = (key: string, label: string, pick: (r: AdsReport) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    fromMonths(key, label, 'Google Ads', ads, pick, period, format, better);
  return {
    impressions: m('impressions', 'Google Ads impressions', (r) => r.summary.impressions),
    clicks: m('clicks', 'Google Ads clicks', (r) => r.summary.clicks),
    ctr: m('ctr', 'Google Ads click rate', (r) => r.summary.ctr, 'pct'),
    cpc: m('cpc', 'Cost per click', (r) => r.summary.cpc, 'money2', 'down'),
    // Spend is a budget decision, not an outcome: neither a win nor a concern.
    spend: m('spend', 'Google Ads spend', (r) => r.summary.spend, 'money2', 'none'),
    conversions: m('conversions', 'Google Ads conversions', (r) => r.summary.conversions, 'dec'),
    calls: m('adsCalls', 'Google Ads phone calls', (r) => r.campaigns.reduce((sum, c) => sum + (c.phoneCalls ?? 0), 0)),
    // The report's own cpa divides by max(1, conversions), which shows all of
    // a zero-conversion month's spend as its cost per conversion.
    cpa: m(
      'cpa',
      'Cost per conversion',
      (r) => (r.summary.conversions > 0 ? r.summary.spend / r.summary.conversions : null),
      'money2',
      'down',
    ),
  };
}

export function positionMetric(positions: Positions): Metric {
  if (positions.status !== 'live') {
    return missing('position', 'Avg. Google position', positions.source, positions.note, 'pos', 'down');
  }
  return {
    key: 'position',
    label: 'Avg. Google position',
    source: positions.source,
    status: 'live',
    value: positions.value,
    prev: positions.prev,
    series: positions.series,
    seriesLabels: positions.seriesLabels,
    prevLabel: positions.prevLabel,
    format: 'pos',
    better: 'down',
  };
}

export function socialMetrics(social: SocialByMonth, period: Period): Record<string, Metric> {
  const source = 'Facebook + Instagram';
  const m = (key: string, label: string, pick: (r: SocialMonth) => number | null, format: MetricFormat = 'int') =>
    fromMonths(key, label, source, social, pick, period, format, 'up');
  return {
    engagements: m('socialEng', 'Social engagements', (r) => r.facebook.engagements + (r.instagram?.interactions ?? 0)),
    views: m('socialViews', 'Social views', (r) => r.facebook.views + (r.instagram?.views ?? 0)),
    igReach: m('igReach', 'Instagram reach', (r) => (r.instagram ? r.instagram.reach : null)),
    newFollows: m('fbNewFollows', 'New Facebook followers', (r) => r.facebook.newFollows),
    visits: m('socialVisits', 'Page & profile visits', (r) => r.facebook.pageVisits + (r.instagram?.profileViews ?? 0)),
  };
}

/** Sources with no API in the app yet — shown honestly as not connected. */
export const NOT_CONNECTED = {
  yelp: missing('yelpLeads', 'Yelp leads', 'Yelp Ads', 'Yelp Ads is not connected yet.'),
  gbp: missing(
    'gbpCalls',
    'Business Profile calls',
    'Business Profile',
    'No Business Profile figures are on record. Enter them under Data Import, or pick the client’s listings in Settings for Google’s own figures.',
  ),
  social: missing('socialEng', 'Social engagements', 'Social', 'Social media accounts are not connected yet.'),
};

/* ── Overview ────────────────────────────────────────────────────────── */

export type Brief = {
  text: string;
  good: string[];
  watch: string[];
};

export type OverviewData = {
  ctx: ClientContext;
  period: Period;
  traffic: TrafficByMonth;
  ads: AdsByMonth;
  positions: Positions;
  ai: AiSummary;
  social: SocialByMonth;
  /** Figures from imported monthly workbooks (Yelp, Business Profile, X, LinkedIn, city rankings). */
  imported: ImportedView;
  /**
   * Where the month's website figures come from: GA4 live, else the
   * workbook's Google Analysis tab when it covers the month; null when
   * neither has the month.
   */
  gaSource: ChannelSource | null;
  /**
   * Where the month's Google Ads figures come from: Google Ads live, else the
   * workbook's Google Ads tab when it covers the month; null when neither.
   */
  adsSource: AdsSource | null;
  kpis: Metric[];
  /** Every metric, for the All metrics table and the report. */
  metrics: Metric[];
  /** Users per channel row (the workbook's rows), largest first; `series` is each trail month's, oldest first (a single month only). */
  channels: { channel: string; cur: number; prev: number | null; series: (number | null)[] | null }[];
  /** Website users in all, from organic search and from paid traffic, per trail month. */
  trend: { labels: string[]; users: (number | null)[]; organic: (number | null)[]; paid: (number | null)[] } | null;
  /** City searches in the top 3, on page 1 and in the first 30: the month's latest scan and the comparison's. */
  cityBands: { now: ReturnType<typeof cityBandsAt>; before: ReturnType<typeof cityBandsAt> } | null;
  notes: { source: string; text: string }[];
  brief: Brief;
  /** At least one provider returned live data. */
  live: boolean;
};

/** A label mid-sentence: lower case, except acronyms and platform names ("CTR", "Google"). */
const KEEP_CASE = new Set(['Google', 'Ads', 'Business', 'Profile', 'Yelp', 'Facebook', 'Instagram', 'LinkedIn', 'TikTok', 'YouTube', 'X', 'Meta']);
const inSentence = (label: string) =>
  label
    .split(' ')
    .map((word) => (KEEP_CASE.has(word) || /^[A-Z0-9]{2,}[.,]?$/.test(word) ? word : word.toLowerCase()))
    .join(' ');

export function buildBrief(metrics: Metric[], period: Period): Brief {
  const scored = metrics
    .filter(isLive)
    .map((metric) => ({ metric, delta: change(metric) }))
    .filter((entry) => entry.delta && entry.delta.tone !== 'flat');
  const magnitude = (entry: (typeof scored)[number]) =>
    entry.metric.prev ? Math.abs(((entry.metric.value - entry.metric.prev) / entry.metric.prev) * 100) : 0;

  const good = scored.filter((e) => e.delta!.tone === 'good').sort((a, b) => magnitude(b) - magnitude(a));
  const bad = scored.filter((e) => e.delta!.tone === 'bad').sort((a, b) => magnitude(b) - magnitude(a));
  const line = (e: (typeof scored)[number]) => `${e.metric.label} ${movement(e.metric)}`;
  /** "rose 52.6%", "fell 3.41 pts", "improved from 37.6 to 36.4": the direction in words, not "improved (71.4%)". */
  const moved = (e: (typeof scored)[number]) => {
    const amount = e.delta!.text.replace(/^[▲▼] /, '');
    if (e.metric.format === 'pos') return `${e.delta!.tone === 'good' ? 'improved' : 'slipped'} from ${fmtPrev(e.metric)} to ${fmt(e.metric)}`;
    if (amount === 'new') return `went from 0 to ${fmt(e.metric)}`;
    return `${e.delta!.direction === 'up' ? 'rose' : 'fell'} ${amount}`;
  };

  const said = (e: (typeof scored)[number]) => `${inSentence(e.metric.label)} ${moved(e)}`;
  let text: string;
  if (!scored.length) {
    const shown = metrics.filter(isLive);
    const steady = shown.some((m) => m.prev != null);
    text = !shown.length
      ? `There are no figures for ${period.month.label} yet.`
      : steady
        ? `In ${period.month.label}, the figures stayed about the same as in ${period.compare.label}.`
        : `The figures for ${period.month.label} are here, but there are none on record for ${period.compare.label} to compare them with.`;
  } else if (good.length) {
    const head = `In ${period.month.label}, ${good.slice(0, 2).map(said).join(' and ')}`;
    const tail = bad[0] ? `, while ${said(bad[0])}.` : ', and nothing moved the wrong way.';
    text = head + tail;
  } else {
    // Nothing improved: say what fell, plainly, rather than "no headline figure improved".
    text = `In ${period.month.label}, compared with ${period.compare.label}, ${bad.slice(0, 2).map(said).join(' and ')}.`;
  }

  return { text, good: good.slice(0, 3).map(line), watch: bad.slice(0, 3).map(line) };
}

/* ── Warm-up ─────────────────────────────────────────────────────────── */

const warming = new Set<string>();

/**
 * Fills the disk cache for the other roster clients, one client at a time,
 * after a screen has rendered — so the next client switch reads from disk
 * instead of waiting on GA4, Google Ads and Search Console. Never awaited;
 * a period already warming is skipped.
 */
export function warmOtherClients(ctx: ClientContext, period: Period) {
  // A range is many reports per client; it is fetched when someone opens it.
  if (isRange(period.month)) return;
  const key = `${period.month.key}:${period.compare.key}`;
  if (warming.has(key)) return;
  warming.add(key);
  const months = periodMonths(period);
  void (async () => {
    for (const client of ctx.clients) {
      if (client.domain === ctx.domain) continue;
      await Promise.all([
        loadTraffic(client.domain, months),
        loadAds(client.domain, months),
        loadPositions(client.domain),
        loadSocial(client.domain, months),
      ]).catch(() => undefined);
    }
  })().finally(() => setTimeout(() => warming.delete(key), 30 * 60_000));
}

/**
 * `partial`: the Overview screen may show a Business Profile or Yelp range from
 * only its months on record (labelled); reports, emails and the AI analyst
 * leave it out and stay strict.
 */
export async function loadOverview(period: Period, domain?: string | null, options: { partial?: boolean } = {}): Promise<OverviewData> {
  const ctx = await loadClientContext(domain);
  const months = periodMonths(period);
  const [traffic, ads, positions, ai, social, imported, citySerp] = await Promise.all([
    loadTraffic(ctx.domain, months),
    loadAds(ctx.domain, months),
    loadPositions(ctx.domain),
    loadAi(ctx.domain),
    loadSocial(ctx.domain, months),
    loadImported(ctx.domain, { liveGbp: true }).then((view) => withRanges(view, period, options.partial ? { partial: ['gbp', 'yelp', 'yelpCalls'] } : {})),
    loadCitySerp(ctx.domain),
  ]);

  const t = trafficMetrics(traffic, period);
  // City searches on page 1 of Google (the month's latest scan) in place of an average position, when the client has city keywords.
  const cities = citySeries(citySerp, imported.serp);
  const position = cityPageOneMetric(cities, period.month.to) ?? positionMetric(positions);
  const cityBands = cities ? { now: cityBandsAt(cities, period.month.to), before: cityBandsAt(cities, period.compare.to) } : null;
  // Google Ads, likewise: the workbook's campaign tab for a month it covers.
  const adsFrom = adsSource(ads, imported, period.month);
  const a = adsFrom === 'workbook' ? adsImportMetrics(imported, period) : adsMetrics(ads, period);

  // Live first: GA4, else the workbook's Google Analysis tab for a month it covers.
  const gaSource = channelSource(traffic, imported, period.month);
  const wbTraffic = gaSource === 'workbook';
  const w = analyticsImportMetrics(imported, period);
  const users = wbTraffic ? w.users : t.users;

  const sm = socialMetrics(social, period);
  // Live first: Meta's Facebook and Instagram, else the workbook's platforms for a month it covers.
  const wbSocial = socialFromWorkbook(social, imported, period.month);
  const socialKpi = wbSocial
    ? importedMetric('socialEng', 'Social engagements', 'Social (workbook)', imported.social, (r) => {
        const values = r.platforms.map((p) => p.engagements).filter((v): v is number => v != null);
        return values.length ? values.reduce((a, b) => a + b, 0) : null;
      }, period)
    : social.status === 'live'
      ? sm.engagements
      : { ...NOT_CONNECTED.social, note: social.note };
  // Yelp: workbooks and entries. Business Profile: those first, then Google's live figures.
  const y = yelpMetrics(imported, period);
  const g = gbpMetrics(imported, period);
  const gbpOff = { ...NOT_CONNECTED.gbp, note: gbpGap(imported, period.month) };
  const hasYelp = Object.keys(imported.yelp).length > 0;
  const hasGbp = Object.keys(imported.gbp).length > 0;
  const yelpNow = Boolean(imported.yelp[period.month.key]);
  const gbpNow = Boolean(imported.gbp[period.month.key]);
  const workbookSocial = wbSocial ? socialImportMetrics(imported, period, ['Facebook', 'Instagram', ...OFF_META]) : [];
  // No Avg. Google position card: it stays in All metrics and on Local Rankings.
  const kpis = [users, a.clicks, socialKpi, hasYelp ? y.leads : NOT_CONNECTED.yelp, hasGbp ? g.calls : gbpOff];
  const metrics = [
    ...(wbTraffic
      ? [w.users, w.sessions, w.bounce, w.engagement, w.organic, w.paid, w.direct, w.social]
      : [t.users, t.newUsers, t.sessions, t.pageviews, t.bounce, t.engagement, t.avgSession, t.organic, t.paid, t.direct]),
    a.impressions, a.clicks, a.ctr, a.cpc, a.spend, a.conversions, a.cpa, a.calls,
    position,
    ...(wbSocial ? [socialKpi, ...workbookSocial] : social.status === 'live' ? [sm.engagements, sm.views, sm.igReach, sm.newFollows, sm.visits] : []),
    ...(gbpNow ? [g.calls, g.visits] : []),
    ...(yelpNow ? [y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.spend, y.avgCall] : []),
  ];

  // Channels and the organic/paid trend in the channel table's rows, from the
  // same source as the month's figures.
  const grid = channelGrid(traffic, imported, period);
  // A range's own table: its months added up (workbook) or read over the whole range (GA4).
  const monthGrid = isRange(period.month) ? channelGrid(traffic, imported, period, [period.month]) : grid;
  // The comparison month can sit outside the grid's three months.
  const before = monthGrid ? channelMonth(traffic, imported, period.compare, monthGrid.source) : null;
  const channels = monthGrid?.cells[period.month.key]
    ? monthGrid.channels
        .filter((channel) => channel !== OTHER_CHANNELS || (monthGrid.cells[period.month.key][channel].users ?? 0) > 0)
        .map((channel) => ({
          channel,
          cur: monthGrid.cells[period.month.key][channel].users ?? 0,
          prev: before ? (before.rows.find((row) => row.channel === channel)?.users ?? 0) : null,
          series: isRange(period.month) || !grid ? null : period.trail.map((month) => grid.cells[month.key]?.[channel]?.users ?? null),
        }))
        .sort((x, y) => y.cur - x.cur)
    : [];

  const trend = grid
    ? {
        labels: period.trail.map((month) => month.short),
        users: period.trail.map((month) => grid.totals[month.key]?.users ?? null),
        organic: period.trail.map((month) => grid.cells[month.key]?.['Organic Search']?.users ?? null),
        paid: period.trail.map((month) => grid.cells[month.key]?.['Paid Traffic']?.users ?? null),
      }
    : null;

  const notes: OverviewData['notes'] = [];
  if (wbTraffic) {
    notes.push({
      source: 'Google Analytics',
      text: `GA4 has no figures for ${period.month.label}, so website figures are the imported workbook's Google Analysis tab (${provenance(imported.from.analytics?.[period.month.key])}).`,
    });
  } else if (traffic.status !== 'live') notes.push({ source: 'Google Analytics', text: traffic.note });
  if (adsFrom === 'workbook') {
    notes.push({
      source: 'Google Ads',
      text: `Google Ads has no figures for ${period.month.label}, so they are the imported workbook's campaign tab (${provenance(imported.from.ads?.[period.month.key])}).`,
    });
  } else if (ads.status !== 'live') notes.push({ source: 'Google Ads', text: ads.note });
  if (position.key === 'serpTop10')
    notes.push({
      source: 'Rankings',
      text: `City searches on page 1 of Google come from ${position.source === 'Monthly workbook' ? 'the monthly workbook’s SERP tab' : 'the Google search check'}: the latest scan in ${period.month.label}${position.prevLabel ? `, against ${position.prevLabel}` : ''}.`,
    });
  else if (positions.status !== 'live') notes.push({ source: 'Rankings', text: positions.note });
  else
    notes.push({
      source: 'Rankings',
      text:
        positions.source === 'SERP Agent'
          ? `Average position is from the SERP Agent run of ${shortDay(positions.at ?? '')}, compared with the run before it — not by calendar month.`
          : 'Average position is from Search Console (latest period vs the one before), not by calendar month.',
    });
  if (ai.status !== 'live') notes.push({ source: 'AI visibility', text: ai.note });
  if (social.status === 'live' && !wbSocial) notes.push({ source: 'Social', text: `Facebook Page “${social.page?.name}”${social.page?.instagram ? ` and Instagram @${social.page.instagram.username}` : ''}.` });
  if (yelpNow) notes.push({ source: 'Yelp Ads', text: `${fromNote(imported.from.yelp?.[period.month.key])}.` });
  if (gbpNow) notes.push({ source: 'Business Profile', text: `${fromNote(imported.from.gbp?.[period.month.key])}.` });
  if (wbSocial) {
    notes.push({
      source: 'Social',
      text: `Meta has no figures for ${period.month.label}, so every platform's figures are the imported workbook's (${provenance(imported.from.social?.[period.month.key])}).`,
    });
  }
  for (const metric of [
    ...(yelpNow ? [] : [hasYelp ? y.leads : NOT_CONNECTED.yelp]),
    ...(gbpNow ? [] : [hasGbp ? g.calls : gbpOff]),
    ...(social.status === 'live' || wbSocial ? [] : [{ ...NOT_CONNECTED.social, note: social.note }]),
  ]) {
    notes.push({ source: metric.source, text: metric.note ?? '' });
  }

  warmOtherClients(ctx, period);

  return {
    ctx,
    period,
    traffic,
    ads,
    positions,
    ai,
    social,
    imported,
    gaSource,
    adsSource: adsFrom,
    kpis,
    metrics,
    channels,
    trend,
    cityBands,
    notes,
    brief: buildBrief(metrics, period),
    live: gaSource != null || adsFrom != null || positions.status === 'live' || social.status === 'live' || yelpNow || gbpNow,
  };
}
