import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoPrint } from './AutoPrint';
import { ReportFocus } from './ReportFocus';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { loadClientContext, loadOverview, type OverviewData } from '@/lib/kleza/data';
import { SCREEN_HELP, metricHelp } from '@/lib/kleza/glossary';
import { cityRankingSummary, gbpMetrics, yelpMetrics } from '@/lib/kleza/imported-metrics';
import { formatValue, type Metric } from '@/lib/kleza/metrics';
import type { ImportRef } from '@/lib/kleza/imports';
import { campaignMonth, platformMonths } from '@/lib/kleza/sheets';
import { BarList, KeywordPages, Means, MiniStat, MoreFigures, Panel, Tile, shown, type Fig } from './visual';
import { cityHistory, citySerpSummary, loadCitySerp, type CityHistory } from '@/lib/kleza/city-serp';
import { isRange, periodQuery, resolvePeriod, type Month, type Period } from '@/lib/kleza/period';
import { getReport, parseSections, periodForEntry, type ReportEntry, type ReportSectionKey } from '@/lib/kleza/reports';
import type { GbpLocation } from '@/lib/kleza/workbook';
import '@/components/kleza/kleza.css';
import './report.css';

export async function generateMetadata({ searchParams }: { searchParams?: Search }): Promise<Metadata> {
  const id = first(searchParams?.id);
  const entry = id ? await getReport(id) : null;
  if (entry) return { title: { absolute: `${entry.clientName} · ${safePeriod(entry).month.label} report · Kleza Reports` } };
  const ctx = await loadClientContext(first(searchParams?.client) ?? null);
  return { title: { absolute: `${ctx.name} · ${resolvePeriod(searchParams).month.label} report · Kleza Reports` } };
}
export const dynamic = 'force-dynamic';

/**
 * The printable client report, made to be read by the client rather than a
 * marketer: a cover with the month at a glance and a short brief, then one
 * page per source (Business Profile, website, Google Ads, Yelp Ads, social
 * media, rankings). Each page shows its main figures as big numbers with the
 * change in words and the last three months as small bars, one breakdown
 * chart, and plain sentences on what moved and whether that is good.
 * On paper each page is one A4 landscape sheet (see report.css).
 *
 *   /client-report?client=<domain>&month=YYYY-MM&compare=YYYY-MM[&sections=a,b][&print=1]
 *   /client-report?id=<saved report id>[&print=1]
 *
 * A range report sets the range beside the range before it. A source with no
 * figures prints a one-line note or is left out, never a number. `print=1`
 * opens the print dialog; `embed=1` drops the toolbar for the preview frame
 * on Reports & History, where `focus=<section>` shows one section at a time.
 */

type Param = string | string[] | undefined;
type Search = {
  id?: Param;
  client?: Param;
  month?: Param;
  compare?: Param;
  sections?: Param;
  print?: Param;
  embed?: Param;
  /** With embed=1: the one section to show first (the preview's side tabs). */
  focus?: Param;
};

const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

function safePeriod(entry: ReportEntry): Period {
  try {
    return periodForEntry(entry);
  } catch {
    // A hand-edited history file; fall back to what the picker would choose.
    return resolvePeriod({ month: entry.month, compare: entry.compare });
  }
}

/** The months a report sets side by side, newest first: the month and the two before it, or a range and the range before it. */
function columnsOf(period: Period): Month[] {
  return isRange(period.month) ? [period.month, period.compare] : [...period.trail].reverse();
}

/** The month before, as the tiles say it: "Oct", or a range's short label. */
const prevName = (period: Period) => period.compare.short || period.compare.label;

function NotConnected({ source, note }: { source: string; note?: string }) {
  return (
    <p className="rpt-nc" title={note}>
      <span className="pill gray">Not connected</span>
      <span>{source} is not connected for this client, so this page has no figures.</span>
    </p>
  );
}

/* ── Sections: one page each ─────────────────────────────────────────── */

const SECTION_TITLE: Record<ReportSectionKey, { title: string; help: string; short: string }> = {
  gbp: { title: 'Google Business Profile', help: SCREEN_HELP['Google Business Profile'], short: 'Calls, website visits and directions from the Google listing' },
  channels: { title: 'Website visitors', help: SCREEN_HELP['Google Analytics'], short: 'How many people visited the website, and how they found it' },
  ads: { title: 'Google Ads', help: SCREEN_HELP['Google Ads'], short: 'Clicks and enquiries from the paid Google ads, and their cost' },
  yelp: { title: 'Yelp Ads', help: SCREEN_HELP['Yelp Ads'], short: 'Leads, calls and clicks from the Yelp ads, and their cost' },
  social: { title: 'Social media', help: SCREEN_HELP['Social Media'], short: 'Who saw and engaged with the posts, and new followers' },
  local: { title: 'Google search rankings', help: SCREEN_HELP['Local Rankings'], short: 'Where the business shows up in Google, city by city' },
};

/** A metric with its plain explanation, and without the source's name where the page already says it. */
function fig(metric: Metric | undefined, drop?: RegExp): Fig | null {
  if (!metric || metric.status !== 'live' || metric.value == null) return null;
  const label = drop ? metric.label.replace(drop, '') : metric.label;
  return { ...metric, label: label.charAt(0).toUpperCase() + label.slice(1), help: metricHelp(metric.key) };
}

type Page = {
  tiles: Fig[];
  more?: Fig[];
  chart?: { title: string; sub?: string; body: ReactNode };
  note?: ReactNode;
  extra?: string[];
  /** In place of the section's usual one-line explanation. */
  intro?: string;
  /** Pages printed straight after this one (every keyword, city by city). */
  after?: ReactNode;
};

function pagesFor(data: OverviewData, columns: Month[], citySerp: CityHistory): Record<ReportSectionKey, () => Page | null> {
  const { period } = data;
  const { month } = period;
  const imp = data.imported;
  const byKey = new Map(data.metrics.map((m) => [m.key, m]));
  const pick = (keys: string[], drop?: RegExp) => keys.map((k) => fig(byKey.get(k), drop)).filter(shown);
  const was = prevName(period);

  return {
    /* Business Profile: calls, website visits, directions and views, then the listings side by side. */
    gbp: () => {
      if (!imp.gbp[month.key]) return null;
      const g = gbpMetrics(imp, period);
      const tiles = [g.calls, g.visits, g.directions, g.views].map((m) => fig(m, /^Business Profile /)).filter(shown);
      if (!tiles.length) return null;
      const listings = imp.gbp[month.key].locations;
      const before = imp.gbp[period.compare.key]?.locations ?? [];
      const key = (l: GbpLocation) => (l.store || l.name || l.address).trim().toLowerCase();
      const chart =
        listings.length > 1
          ? {
              title: 'Calls by listing',
              sub: 'Each Google listing on its own',
              body: (
                <BarList
                  format="int"
                  prevLabel={was}
                  rows={listings.map((l) => ({
                    label: l.address ? `${l.name || l.store} · ${l.address}` : l.name || l.store,
                    value: l.calls ?? 0,
                    prev: before.find((b) => key(b) === key(l))?.calls ?? null,
                  }))}
                />
              ),
            }
          : undefined;
      const one = listings.length === 1 ? listings[0] : null;
      return {
        tiles,
        more: [fig(g.actions, /^Business Profile /)].filter(shown),
        chart,
        extra: one ? [`These figures are for the listing “${one.name || one.store}”${one.address ? ` at ${one.address}` : ''}.`] : [],
      };
    },

    /* Website: visitors and visits, then where the visits came from. */
    channels: () => {
      if (!data.gaSource) {
        return {
          tiles: [],
          note:
            data.traffic.status !== 'live' ? (
              <NotConnected source="Google Analytics" note={data.traffic.note} />
            ) : (
              <p className="rpt-nc">Google Analytics recorded no visits for {month.label}.</p>
            ),
        };
      }
      const tiles = pick(['users', 'sessions', 'engagement', 'organic']);
      const more = pick(['newUsers', 'pageviews', 'avgSession', 'bounce', 'direct', 'paid', 'socialSessions']);
      const rows = data.channels.filter((c) => c.cur > 0 || (c.prev ?? 0) > 0);
      return {
        tiles,
        more,
        chart: rows.length
          ? {
              title: 'Where the visits came from',
              sub: `Visits in ${month.label}, by how people arrived`,
              body: <BarList format="int" prevLabel={was} rows={rows.map((c) => ({ label: c.channel, value: c.cur, prev: c.prev }))} />,
            }
          : undefined,
      };
    },

    /* Google Ads: clicks, conversions and their cost, then the money by campaign. */
    ads: () => {
      const source = data.adsSource;
      if (!source) {
        return {
          tiles: [],
          note:
            data.ads.status !== 'live' ? (
              <NotConnected source="Google Ads" note={data.ads.note} />
            ) : (
              <p className="rpt-nc">Google Ads returned no report for {month.label}.</p>
            ),
        };
      }
      const drop = /^Google Ads /;
      const tiles = pick(['clicks', 'conversions', 'cpa', 'spend'], drop);
      const more = pick(['impressions', 'ctr', 'cpc', 'adsCalls'], drop);
      const table = campaignMonth(data.ads, imp, month, source);
      const ran = (table?.campaigns ?? []).filter((c) => (c.cost ?? 0) > 0 || (c.clicks ?? 0) > 0);
      const plural = (n: number | null, one: string) => `${formatValue(n ?? 0, 'dec')} ${one}${n === 1 ? '' : 's'}`;
      return {
        tiles,
        more,
        chart: ran.length
          ? {
              title: 'Spend by campaign',
              sub: `What each campaign cost in ${month.label}, and what it brought`,
              body: (
                <BarList
                  format="money2"
                  max={6}
                  rows={ran.map((c) => ({ label: c.name, value: c.cost ?? 0, note: `${plural(c.clicks, 'click')} · ${plural(c.conversions, 'conversion')}` }))}
                />
              ),
            }
          : undefined,
      };
    },

    /* Yelp Ads: leads, calls and clicks against the spend. */
    yelp: () => {
      if (!imp.yelp[month.key]) return null;
      const y = yelpMetrics(imp, period);
      const drop = /^Yelp /;
      const tiles = [y.leads, y.calls, y.clicks, y.spend].map((m) => fig(m, drop)).filter(shown);
      const more = [y.impressions, y.cpc, y.cpl, y.avgCall].map((m) => fig(m, drop)).filter(shown);
      const calls = imp.yelpCalls[month.key]?.length ?? 0;
      return { tiles, more, extra: calls ? [`${calls} call${calls === 1 ? ' was' : 's were'} logged from Yelp in ${month.label}.`] : [] };
    },

    /* Social media: engagement and reach, then each platform's reach. */
    social: () => {
      const social = data.metrics.filter((m) => m.status === 'live' && /^Social|Facebook|Instagram|Meta/.test(m.source) && !['socialSessions'].includes(m.key));
      const figs = social.map((m) => fig(m)).filter(shown);
      const platforms = platformMonths(data.social, imp, columns).filter((p) => p.byKey[month.key]);
      if (!figs.length && !platforms.length) return null;
      const prevKey = period.compare.key;
      return {
        tiles: figs.slice(0, 4),
        more: figs.slice(4, 9),
        chart: platforms.length
          ? {
              title: 'People reached, by platform',
              sub: 'How many people saw the posts on each platform (on Facebook, how many times)',
              body: (
                <BarList
                  format="int"
                  rows={platforms.map((p) => {
                    const now = p.byKey[month.key];
                    const before = p.byKey[prevKey];
                    return {
                      label: p.platform,
                      value: now.reach ?? 0,
                      note: `${formatValue(now.engagements ?? 0, 'int')} engagements${before?.reach != null ? ` · ${was}: ${formatValue(before.reach, 'int')}` : ''}`,
                    };
                  })}
                />
              ),
            }
          : undefined,
      };
    },

    /* Rankings: the average position, keywords at the top, and city by city. */
    local: () => {
      // Google search positions checked through Serper come first, when a check falls on or before the month's end.
      // Used when the month's latest scan is a Google search check; a workbook-only month keeps the workbook's page below.
      const found = citySerpSummary(citySerp, month.to);
      const live = found && citySerp.origin[found.latest] === 'google' ? found : null;
      if (live) {
        const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        const checked = dayOf(citySerp.scans[live.latest]);
        const before = live.prev >= 0 ? `${dayOf(citySerp.scans[live.prev])}${citySerp.origin[live.prev] === 'workbook' ? ' (workbook)' : ''}` : '';
        const tiles: Fig[] = [
          { key: 'serpTop3', label: 'In the top 3 results', value: live.top3, prev: live.prevTop3, format: 'int', better: 'up', help: `Searches where the website is one of the first three Google results, out of ${live.tracked}.` },
          { key: 'serpTop10', label: 'On the first page', value: live.top10, prev: live.prevTop10, format: 'int', better: 'up', help: 'Searches where the website is in the top 10, the first page of Google. Higher is better.' },
          { key: 'serpFound', label: 'Found in the top 30', value: live.found, prev: live.prevFound, format: 'int', better: 'up', help: 'Searches where the website shows up anywhere in the first 30 results (three pages of Google).' },
          { key: 'position', label: 'Average position', value: live.average, prev: live.prevAverage, format: 'pos', better: 'down', help: 'Where the website comes up on average, when it is found. 1 is the first result, so lower is better.' },
        ].filter((t) => t.value != null) as Fig[];
        const col = (i: number) => citySerp.rows.map((r) => (i < 0 ? null : r.positions[i] ?? null));
        const BANDS: { label: string; test: (p: number | null) => boolean }[] = [
          { label: 'Positions 1 – 3', test: (p) => p != null && p <= 3 },
          { label: 'Positions 4 – 10 (first page)', test: (p) => p != null && p > 3 && p <= 10 },
          { label: 'Positions 11 – 20 (second page)', test: (p) => p != null && p > 10 && p <= 20 },
          { label: 'Positions 21 – 30', test: (p) => p != null && p > 20 },
          { label: 'Not in the top 30', test: (p) => p == null },
        ];
        return {
          intro: `Where ${data.ctx.domain} shows up in Google search results for the words customers type, searched from each city. Position 1 is the first result, so a lower number is better.`,
          tiles,
          chart: {
            title: 'How high the website shows up',
            sub: `${live.tracked} searches across ${live.locations} cities · Google search on ${checked}${before ? `, with ${before} beside it` : ''}`,
            body: (
              <BarList
                format="int"
                ordered
                prevLabel={before || undefined}
                rows={BANDS.map((b) => ({ label: b.label, value: col(live.latest).filter(b.test).length, prev: live.prev >= 0 ? col(live.prev).filter(b.test).length : null }))}
              />
            ),
          },
          extra: before
            ? [`${live.improved} keyword${live.improved === 1 ? '' : 's'} climbed and ${live.declined} slipped since ${before}.`]
            : [`This is the first Google search check (${checked}); the next one will show what moved.`],
          after: (
            <KeywordPages
              title="Every keyword, city by city"
              sub={`Where ${data.ctx.domain} comes up in Google search · ${checked}${before ? ` · change since ${before}` : ''}`}
              format="int"
              rows={citySerp.rows.map((r) => ({ location: r.location, keyword: r.keyword, now: r.positions[live.latest] ?? null, before: live.prev >= 0 ? r.positions[live.prev] ?? null : undefined }))}
            />
          ),
        };
      }
      const serp = imp.serp;
      const s = serp ? cityRankingSummary(serp, period) : null;
      if (!serp || !s) return null;
      const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const prevScan = s.prev >= 0 ? day(serp.scans[s.prev]) : '';
      const ranked: Fig[] = [
        {
          key: 'position',
          label: 'Average position',
          value: s.average,
          prev: s.prevAverage,
          format: 'pos',
          better: 'down',
          help: 'Where the business shows up in Google, on average over every keyword and city. 1 is the top of the page, so lower is better.',
        },
        {
          key: 'ones',
          label: 'Keywords at number 1',
          value: s.ones,
          prev: s.prevOnes,
          format: 'int',
          better: 'up',
          help: `Searches where the business is the very first result, out of ${s.tracked} tracked.`,
        },
        { key: 'improved', label: 'Keywords that climbed', value: s.improved, prev: null, noCompare: true, format: 'int', better: 'up', help: 'Searches where the business moved up the page since the last check.' },
        { key: 'declined', label: 'Keywords that slipped', value: s.declined, prev: null, noCompare: true, format: 'int', better: 'down', help: 'Searches where the business moved down the page since the last check.' },
      ];
      const tiles = ranked.filter(shown);
      // How high the business shows up: every tracked search in a position band.
      const BANDS: { label: string; test: (p: number | null) => boolean }[] = [
        { label: 'Number 1', test: (p) => p != null && p < 2 },
        { label: 'Positions 2 – 3', test: (p) => p != null && p >= 2 && p <= 3 },
        { label: 'Positions 4 – 10 (first page)', test: (p) => p != null && p > 3 && p <= 10 },
        { label: 'Positions 11 – 20 (second page)', test: (p) => p != null && p > 10 && p <= 20 },
        { label: 'Lower, or not found', test: (p) => p == null || p > 20 },
      ];
      const count = (scan: number, band: (typeof BANDS)[number]) => serp.rows.filter((r) => band.test(r.positions[scan])).length;
      return {
        tiles,
        chart: {
          title: 'How high the business shows up',
          sub: `${s.tracked} searches across ${s.locations} cit${s.locations === 1 ? 'y' : 'ies'} · check of ${day(serp.scans[s.latest])}${prevScan ? `, with ${prevScan} beside it` : ''}`,
          body: (
            <BarList
              format="int"
              ordered
              prevLabel={prevScan || undefined}
              rows={BANDS.map((band) => ({ label: band.label, value: count(s.latest, band), prev: s.prev >= 0 ? count(s.prev, band) : null }))}
            />
          ),
        },
        extra: [`${s.unchanged} keyword${s.unchanged === 1 ? '' : 's'} kept the same place across ${s.locations} cit${s.locations === 1 ? 'y' : 'ies'}.`],
        after: (
          <KeywordPages
            title="Every keyword, city by city"
            sub={`Google positions from the monthly workbook · check of ${day(serp.scans[s.latest])}${prevScan ? ` · change since ${prevScan}` : ''}`}
            format="int"
            rows={serp.rows.map((r) => ({ location: r.location, keyword: r.keyword, now: r.positions[s.latest] ?? null, before: s.prev >= 0 ? r.positions[s.prev] ?? null : undefined }))}
          />
        ),
      };
    },
  };
}

function SectionPage({ n, keyName, page, period }: { n: number; keyName: ReportSectionKey; page: Page; period: Period }) {
  const { title, help } = SECTION_TITLE[keyName];
  const was = prevName(period);
  const hasSide = Boolean(page.chart || page.more?.length);
  return (
    <>
    <div className="vr-page" data-sec={keyName}>
      <header className="vr-head">
        <span className="vr-num">{String(n).padStart(2, '0')}</span>
        <div>
          <h2>{title}</h2>
          <div className="vr-period">
            {period.month.label} compared with {period.compare.label}
          </div>
        </div>
      </header>
      <p className="vr-intro">{page.intro ?? help}</p>
      {page.note}
      {page.tiles.length > 0 && (
        <div className={`vr-tiles n${Math.min(page.tiles.length, 4)}`}>
          {page.tiles.map((t) => (
            <Tile key={t.key} fig={t} prevLabel={was} />
          ))}
        </div>
      )}
      {page.chart && page.more?.length ? (
        <div className="vr-strip">
          {page.more.slice(0, 5).map((f) => (
            <MiniStat key={f.key} fig={f} prevLabel={was} />
          ))}
        </div>
      ) : null}
      {(page.tiles.length > 0 || hasSide) && (
        <div className={hasSide ? 'vr-split' : 'vr-split one'}>
          {hasSide && (
            <div className="vr-col">
              {page.chart && (
                <Panel title={page.chart.title} sub={page.chart.sub}>
                  {page.chart.body}
                </Panel>
              )}
              {!page.chart && page.more?.length ? (
                <Panel title="More figures" sub={`${period.month.label}, with ${was} beside each`}>
                  <MoreFigures figs={page.more} prevLabel={was} />
                </Panel>
              ) : null}
            </div>
          )}
          <Panel title="What this means" className="vr-meaning">
            <Means figs={[...page.tiles, ...(page.more ?? [])]} extra={page.extra} />
          </Panel>
        </div>
      )}
    </div>
    {page.after}
    </>
  );
}

/** The sources the report's figures came from, in one line. */
function sourcesLine(data: OverviewData, searchChecked: boolean) {
  const { month } = data.period;
  const imp = data.imported;
  const savedAs = (ref: ImportRef | undefined) => (ref?.live ? 'live' : ref?.entered ? 'entered' : 'workbook');
  const parts = [
    data.gaSource && `Google Analytics (${data.gaSource === 'ga4' ? 'live' : 'workbook'})`,
    data.adsSource && `Google Ads (${data.adsSource === 'live' ? 'live' : 'workbook'})`,
    imp.gbp[month.key] && `Business Profile (${savedAs(imp.from.gbp?.[month.key])})`,
    imp.yelp[month.key] && `Yelp Ads (${savedAs(imp.from.yelp?.[month.key])})`,
    data.social.status === 'live' ? 'Facebook & Instagram (live)' : imp.social[month.key] ? 'Social media (workbook)' : null,
    searchChecked ? 'Google search rankings (Serper)' : imp.serp && 'City rankings (workbook)',
  ].filter(Boolean);
  return parts.join(' · ');
}

/* ── Page ────────────────────────────────────────────────────────────── */

export default async function ClientReportPage({ searchParams }: { searchParams?: Search }) {
  const id = first(searchParams?.id);
  const entry = id ? await getReport(id) : null;
  const embed = first(searchParams?.embed) === '1';

  if (id && !entry) {
    return (
      <div className="kz rpt-root">
        <div className="rpt-sheet">
          <div className="empty">
            <h3>Report not found</h3>
            <p>No saved report has the id “{id}”. Generate it again from Reports &amp; History.</p>
            <Link className="btn sm primary" href="/workspace/reports" target={embed ? '_top' : undefined}>
              Open Reports &amp; History
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const period = entry ? safePeriod(entry) : resolvePeriod(searchParams);
  const sections = parseSections(entry ? entry.sections : searchParams?.sections);
  const data = await loadOverview(period, entry?.domain ?? first(searchParams?.client) ?? null);
  const { month, compare } = period;
  const prepared = longDate(entry?.createdAt ?? new Date().toISOString());
  const columns = columnsOf(period);
  const citySerp = cityHistory(await loadCitySerp(data.ctx.domain), data.imported.serp);
  const build = pagesFor(data, columns, citySerp);
  const pages = sections
    .map((key) => ({ key, page: build[key]() }))
    .filter((p): p is { key: ReportSectionKey; page: Page } => p.page != null);
  const checked = citySerpSummary(citySerp, month.to);
  const sources = sourcesLine(data, checked != null && citySerp.origin[checked.latest] === 'google');
  const was = prevName(period);
  const glance = data.kpis.map((m) => fig(m)).filter(shown);

  return (
    <div className={embed ? 'kz rpt-root rpt-embed' : 'kz rpt-root'}>
      {!embed && (
        <div className="rpt-bar no-print">
          <div className="rpt-bar-l">
            <Link className="btn sm" href={`/workspace/reports?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`}>
              ← Back
            </Link>
            <span className="foot-note">
              {data.ctx.name} · {month.label}
              {entry ? ` · saved ${prepared}` : ''}
            </span>
          </div>
          <div className="rpt-actions">
            <span className="rpt-print">
              <AutoPrint auto={first(searchParams?.print) === '1'} />
            </span>
            <KzPdfButton
              className="btn sm primary"
              href={
                entry
                  ? `/api/kleza/reports/${encodeURIComponent(entry.id)}/pdf`
                  : `/api/kleza/report-pdf?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}${
                      first(searchParams?.sections) ? `&sections=${encodeURIComponent(first(searchParams?.sections) ?? '')}` : ''
                    }`
              }
            />
          </div>
        </div>
      )}

      <article className="rpt-sheet">
        <div className="vr-page vr-cover" data-sec="cover">
          <header className="vr-band">
            {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
            <img className="rpt-logo" src="/brand/kleza-logo-white.png" alt="Kleza" width={133} height={30} />
            <div className="vr-band-main">
              <div className="vr-kicker">{isRange(month) ? 'Digital marketing report' : 'Monthly marketing report'}</div>
              <h1>{data.ctx.name}</h1>
              <div className="vr-band-sub">
                {month.label} · compared with {compare.label}
              </div>
            </div>
            <div className="vr-band-meta">
              <span>{data.ctx.domain}</span>
              <span>Prepared {prepared}</span>
            </div>
          </header>

          {glance.length > 0 && (
            <>
              <h2 className="vr-h2">The month at a glance</h2>
              <div className={`vr-tiles n${Math.min(glance.length, 5)}`}>
                {glance.map((t) => (
                  <Tile key={t.key} fig={t} prevLabel={was} />
                ))}
              </div>
            </>
          )}

          <div className="vr-split">
            <div className="vr-col">
              <Panel title="In brief" className="vr-brief">
                {data.brief.text && <p className="vr-brief-text">{data.brief.text}</p>}
                <div className="vr-brief-lists">
                  {data.brief.good.length > 0 && (
                    <div>
                      <h4 className="good">▲ Going well</h4>
                      <ul>
                        {data.brief.good.slice(0, 4).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {data.brief.watch.length > 0 && (
                    <div>
                      <h4 className="bad">▼ To watch</h4>
                      <ul>
                        {data.brief.watch.slice(0, 4).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Panel>
              <p className="vr-how">
                <b>How to read it:</b> each page shows this month’s number in large type, the change from {was} (
                <span className="good">▲ better</span> or <span className="bad">▼ worse</span>), and the last three months as small bars, the darkest bar
                being {month.short || month.label}.
              </p>
              {sources && <p className="rpt-sourceline">Sources: {sources}</p>}
            </div>
            <Panel title="In this report">
              <ol className="vr-toc">
                {pages.map(({ key }, i) => (
                  <li key={key}>
                    <span className="vr-num sm">{String(i + 1).padStart(2, '0')}</span>
                    <div>
                      <b>{SECTION_TITLE[key].title}</b>
                      <span>{SECTION_TITLE[key].short}</span>
                    </div>
                  </li>
                ))}
              </ol>

            </Panel>
          </div>
        </div>

        {pages.map(({ key, page }, i) => (
          <SectionPage key={key} n={i + 1} keyName={key} page={page} period={period} />
        ))}

        <p className="rpt-imprint">
          {data.ctx.name} · {month.label} · Prepared {prepared} by Kleza · kleza.io
        </p>
      </article>
      {embed && <ReportFocus initial={first(searchParams?.focus)} />}
    </div>
  );
}
