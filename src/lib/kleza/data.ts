/**
 * Server-side data for the client screens.
 *
 * Every figure comes from a provider the app already had — GA4 through
 * getTrafficReport, Google Ads through getAdsReport, rankings from the SERP
 * Agent's stored runs (or Search Console), AI answers from the stored Gemini
 * runs — scoped to one client from the roster and one reporting month.
 *
 * Seeded provider output is never shown here. These screens put a real
 * client's name above every number, so a provider without a live account
 * yields a `missing` metric carrying the provider's own explanation instead.
 */
import { loadClients, type Client } from '@/lib/clients';
import { cookies } from 'next/headers';
import { DOMAIN_COOKIE, getActiveDomain } from '@/lib/domain';
import { normalizeDomain } from '@/lib/env';
import { getAdsReport, type AdsReport } from '@/lib/providers/ads';
import { loadAiVisibility, type AiVisibilityStore } from '@/lib/providers/aiVisibility';
import type { Ga4Report } from '@/lib/providers/ga4';
import { getKeywordReport } from '@/lib/providers/keywords';
import { getSocialMonth, resolveMetaPage, type MetaPage, type SocialMonth } from '@/lib/providers/meta';
import { loadSerp } from '@/lib/providers/serp';
import { getTrafficReport } from '@/lib/providers/traffic';
import { compareSnapshots, serpTrend, type SerpRow, type SerpSummary } from '@/lib/serp';
import { diskCached, monthTtl } from './cache';
import { gbpMetrics, importedMetric, OFF_META, provenance, socialImportMetrics, yelpMetrics } from './imported-metrics';
import { loadImported, type ImportedView } from './imports';
import { change, isLive, missing, movement, type Metric, type MetricFormat } from './metrics';
import type { Month, Period } from './period';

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
  const chosen = cookies().get(DOMAIN_COOKIE)?.value;
  const wanted = domain
    ? normalizeDomain(domain)
    : !chosen && clients.length > 0
      ? clients[0].domain
      : getActiveDomain();
  const client = clients.find((entry) => entry.domain === wanted) ?? null;
  return { clients, domain: wanted, client, name: client?.name ?? wanted };
}

/** Months a period needs fetched: its trend trail plus the comparison month. */
export function periodMonths(period: Period): Month[] {
  const all = new Map<string, Month>();
  for (const month of [...period.trail, period.compare]) all.set(month.key, month);
  return [...all.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const daysIn = (month: Month) => Number(month.to.slice(8, 10));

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
    // v2: channel rows carry users and bounce rate.
    reports.push(await diskCached(`ga4v2:${domain}:${month.key}`, monthTtl(month.key), fetchMonth, (r) => r.data != null));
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
export const isOrganic = (channel: string) => channel === 'Organic Search';
export const isPaid = (channel: string) => /^paid|cross-network/i.test(channel);
export const isDirect = (channel: string) => channel === 'Direct';

/* ── Google Ads ──────────────────────────────────────────────────────── */

export type AdsByMonth = {
  status: 'live' | 'missing';
  note: string;
  provider: string;
  byKey: Record<string, AdsReport | null>;
};

export async function loadAds(domain: string, months: Month[]): Promise<AdsByMonth> {
  // Seeded campaigns are fiction; only a live account counts.
  const usable = (report: AdsReport) => report.available && report.provider.mode === 'live';
  const reports = await Promise.all(
    months.map((month) =>
      diskCached(
        // v2: campaigns carry bid strategy, budget period, calls and video views.
        `adsv2:${domain}:${month.key}`,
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
          ? 'No Google Ads account is configured for this client. Set its customer id under Settings → Client integrations.'
          : 'Google Ads is not connected; set ADS_PROVIDER=google with credentials to report live campaigns.'),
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
      prevLabel: 'Prev run',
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
      prevLabel: 'Prev period',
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
    prevLabel: 'Prev run',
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
  const reports = await Promise.all(
    months.map((month) =>
      diskCached(
        `meta:${page.id}:${month.key}`,
        monthTtl(month.key),
        () => getSocialMonth(page, month.from, month.to).catch(() => null),
        (report) => report != null,
      ),
    ),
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
    pageviews: m('pageviews', 'Pageviews', (r) => r.totals.pageviews),
    bounce: m('bounce', 'Bounce rate', (r) => r.totals.bounceRate, 'pct', 'down'),
    avgSession: m('avgSession', 'Avg. session', (r) => r.totals.avgSessionSeconds, 'dur'),
    organic: m('organic', 'Organic sessions', (r) => channelSessions(r, isOrganic)),
    paid: m('paid', 'Paid sessions', (r) => channelSessions(r, isPaid)),
    direct: m('direct', 'Direct sessions', (r) => channelSessions(r, isDirect)),
  };
}

export function adsMetrics(ads: AdsByMonth, period: Period): Record<string, Metric> {
  const m = (key: string, label: string, pick: (r: AdsReport) => number | null, format: MetricFormat = 'int', better: Metric['better'] = 'up') =>
    fromMonths(key, label, 'Google Ads', ads, pick, period, format, better);
  return {
    impressions: m('impressions', 'Ads impressions', (r) => r.summary.impressions),
    clicks: m('clicks', 'Google Ads clicks', (r) => r.summary.clicks),
    ctr: m('ctr', 'Ads CTR', (r) => r.summary.ctr, 'pct'),
    cpc: m('cpc', 'Avg. CPC', (r) => r.summary.cpc, 'money2', 'down'),
    // Spend is a budget decision, not an outcome: neither a win nor a concern.
    spend: m('spend', 'Ads spend', (r) => r.summary.spend, 'money2', 'none'),
    conversions: m('conversions', 'Ads conversions', (r) => r.summary.conversions, 'dec'),
    // The report's own cpa divides by max(1, conversions), which shows all of
    // a zero-conversion month's spend as its cost per conversion.
    cpa: m(
      'cpa',
      'Cost / conversion',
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
    newFollows: m('fbNewFollows', 'New Facebook follows', (r) => r.facebook.newFollows),
    visits: m('socialVisits', 'Page & profile visits', (r) => r.facebook.pageVisits + (r.instagram?.profileViews ?? 0)),
  };
}

/** Sources with no API in the app yet — shown honestly as not connected. */
export const NOT_CONNECTED = {
  yelp: missing('yelpLeads', 'Yelp leads', 'Yelp Ads', 'Yelp Ads is not connected yet.'),
  gbp: missing(
    'gbpCalls',
    'GBP calls',
    'Business Profile',
    'Business Profile calls and visits need the Performance API, which is not connected yet.',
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
  kpis: Metric[];
  /** Every metric, for the All metrics table and the report. */
  metrics: Metric[];
  channels: { channel: string; cur: number; prev: number | null }[];
  /** Organic vs paid sessions per trail month. */
  trend: { labels: string[]; organic: (number | null)[]; paid: (number | null)[] } | null;
  notes: { source: string; text: string }[];
  brief: Brief;
  /** At least one provider returned live data. */
  live: boolean;
};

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

  let text: string;
  if (!scored.length) {
    text = `No comparable figures for ${period.month.label} yet — connect a data source or pick another month.`;
  } else {
    const parts: string[] = [];
    if (good[0]) parts.push(`${good[0].metric.label.toLowerCase()} improved (${good[0].delta!.text.replace(/^[▲▼] /, '')})`);
    if (good[1]) parts.push(`${good[1].metric.label.toLowerCase()} improved too`);
    const head = parts.length ? `In ${period.month.label}, ${parts.join(' and ')}` : `In ${period.month.label}, nothing improved on ${period.compare.label}`;
    const tail = bad[0]
      ? `, while ${bad[0].metric.label.toLowerCase()} moved the wrong way (${bad[0].delta!.text.replace(/^[▲▼] /, '')}).`
      : ' with no metric moving the wrong way.';
    text = head + tail;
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

export async function loadOverview(period: Period, domain?: string | null): Promise<OverviewData> {
  const ctx = await loadClientContext(domain);
  const months = periodMonths(period);
  const [traffic, ads, positions, ai, social, imported] = await Promise.all([
    loadTraffic(ctx.domain, months),
    loadAds(ctx.domain, months),
    loadPositions(ctx.domain),
    loadAi(ctx.domain),
    loadSocial(ctx.domain, months),
    loadImported(ctx.domain),
  ]);

  const t = trafficMetrics(traffic, period);
  const a = adsMetrics(ads, period);
  const position = positionMetric(positions);

  const sm = socialMetrics(social, period);
  // A month the workbook covers is reported as the workbook has it, every
  // platform included; other months use Meta's live Facebook and Instagram.
  const wbSocial = Boolean(imported.social[period.month.key]?.platforms.length);
  const socialKpi = wbSocial
    ? importedMetric('socialEng', 'Social engagements', 'Social (workbook)', imported.social, (r) => {
        const values = r.platforms.map((p) => p.engagements).filter((v): v is number => v != null);
        return values.length ? values.reduce((a, b) => a + b, 0) : null;
      }, period)
    : social.status === 'live'
      ? sm.engagements
      : { ...NOT_CONNECTED.social, note: social.note };
  // Yelp and Business Profile have no live connection: imported workbooks fill them.
  const y = yelpMetrics(imported, period);
  const g = gbpMetrics(imported, period);
  const hasYelp = Object.keys(imported.yelp).length > 0;
  const hasGbp = Object.keys(imported.gbp).length > 0;
  const yelpNow = Boolean(imported.yelp[period.month.key]);
  const gbpNow = Boolean(imported.gbp[period.month.key]);
  const workbookSocial = wbSocial ? socialImportMetrics(imported, period, ['Facebook', 'Instagram', ...OFF_META]) : [];
  const kpis = [t.users, position, a.clicks, socialKpi, hasYelp ? y.leads : NOT_CONNECTED.yelp, hasGbp ? g.calls : NOT_CONNECTED.gbp];
  const metrics = [
    t.users, t.newUsers, t.sessions, t.pageviews, t.bounce, t.avgSession, t.organic, t.paid, t.direct,
    a.impressions, a.clicks, a.ctr, a.cpc, a.spend, a.conversions, a.cpa,
    position,
    ...(wbSocial ? [socialKpi, ...workbookSocial] : social.status === 'live' ? [sm.engagements, sm.views, sm.igReach, sm.newFollows, sm.visits] : []),
    ...(gbpNow ? [g.calls, g.visits] : []),
    ...(yelpNow ? [y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.spend, y.cpl] : []),
  ];

  const cur = traffic.byKey[period.month.key];
  const prev = traffic.byKey[period.compare.key];
  const channels = cur
    ? cur.channels
        .map((row) => ({
          channel: row.channel,
          cur: row.sessions,
          prev: prev ? (prev.channels.find((p) => p.channel === row.channel)?.sessions ?? 0) : null,
        }))
        .sort((x, y) => y.cur - x.cur)
    : [];

  const trend =
    traffic.status === 'live'
      ? {
          labels: period.trail.map((month) => month.short),
          organic: period.trail.map((month) => {
            const report = traffic.byKey[month.key];
            return report ? channelSessions(report, isOrganic) : null;
          }),
          paid: period.trail.map((month) => {
            const report = traffic.byKey[month.key];
            return report ? channelSessions(report, isPaid) : null;
          }),
        }
      : null;

  const notes: OverviewData['notes'] = [];
  if (traffic.status !== 'live') notes.push({ source: 'Google Analytics', text: traffic.note });
  if (ads.status !== 'live') notes.push({ source: 'Google Ads', text: ads.note });
  if (positions.status !== 'live') notes.push({ source: 'Rankings', text: positions.note });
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
  if (yelpNow) notes.push({ source: 'Yelp Ads', text: `Imported from ${provenance(imported.from.yelp?.[period.month.key])}.` });
  if (gbpNow) notes.push({ source: 'Business Profile', text: `Calls and visits imported from ${provenance(imported.from.gbp?.[period.month.key])}.` });
  if (wbSocial) {
    notes.push({
      source: 'Social',
      text: `Every platform's figures for ${period.month.label} are the imported workbook's (${provenance(imported.from.social?.[period.month.key])}); Meta's live figures are on the Social Media screen.`,
    });
  }
  for (const metric of [
    ...(yelpNow ? [] : [hasYelp ? y.leads : NOT_CONNECTED.yelp]),
    ...(gbpNow ? [] : [hasGbp ? g.calls : NOT_CONNECTED.gbp]),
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
    kpis,
    metrics,
    channels,
    trend,
    notes,
    brief: buildBrief(metrics, period),
    live: traffic.status === 'live' || ads.status === 'live' || positions.status === 'live' || social.status === 'live' || yelpNow || gbpNow,
  };
}
