import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoPrint } from './AutoPrint';
import { ReportFocus } from './ReportFocus';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { loadClientContext, loadOverview, type OverviewData } from '@/lib/kleza/data';
import { SCREEN_HELP, metricHelp } from '@/lib/kleza/glossary';
import { gbpMetrics, yelpMetrics } from '@/lib/kleza/imported-metrics';
import { formatValue, type Metric } from '@/lib/kleza/metrics';
import type { ImportRef } from '@/lib/kleza/imports';
import { campaignMonth, platformMonths } from '@/lib/kleza/sheets';
import { AllFigures, BarList, KeywordPages, Means, MiniStat, MoreFigures, Panel, Tile, shown, type Fig } from './visual';
import { citySeries, loadCitySerp, type CityHistory } from '@/lib/kleza/city-serp';
import { isRange, periodQuery, reportPeriod, resolvePeriod, type Month, type Period } from '@/lib/kleza/period';
import { clientSessionEnded, lockedClient } from '@/lib/viewer';
import { keywordLabel } from '@/lib/kleza/position';
import { AGENCY } from '@/lib/kleza/brand';
import { smtpSettings } from '@/lib/kleza/mailer';
import { redirect } from 'next/navigation';
import { getReport, parseSections, periodForEntry, type ReportEntry, type ReportSectionKey } from '@/lib/kleza/reports';
import type { GbpLocation } from '@/lib/kleza/workbook';
import '@/components/kleza/kleza.css';
import './report.css';

export async function generateMetadata({ searchParams }: { searchParams?: Search }): Promise<Metadata> {
  const id = first(searchParams?.id);
  const locked = await lockedClient();
  const saved = id ? await getReport(id) : null;
  const entry = saved && (!locked || saved.domain === locked) ? saved : null;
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

function pagesFor(data: OverviewData, columns: Month[], citySerp: CityHistory | null): Record<ReportSectionKey, () => Page | null> {
  const { period } = data;
  const { month } = period;
  const imp = data.imported;
  const byKey = new Map(data.metrics.map((m) => [m.key, m]));
  const pick = (keys: string[], drop?: RegExp) => keys.map((k) => fig(byKey.get(k), drop)).filter(shown);
  const was = prevName(period);
  // The breakdowns' months, oldest first (Sep, Oct, Nov); a range shows its total beside the range before.
  const trail = isRange(month) ? null : period.trail;
  const months = trail?.map((m) => m.short);
  const overMonths = months ? `${months.slice(0, -1).join(', ')} and ${months[months.length - 1]}` : null;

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
              sub: overMonths ? `Each Google listing on its own · ${overMonths}` : 'Each Google listing on its own',
              body: (
                <BarList
                  format="int"
                  prevLabel={was}
                  months={months}
                  rows={listings.map((l) => ({
                    label: l.address ? `${l.name || l.store} · ${l.address}` : l.name || l.store,
                    value: l.calls ?? 0,
                    prev: before.find((b) => key(b) === key(l))?.calls ?? null,
                    series: trail?.map((m) => imp.gbp[m.key]?.locations.find((b) => key(b) === key(l))?.calls ?? null),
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
              title: 'Where the visitors came from',
              sub: overMonths ? `Website visitors by how they arrived · ${overMonths}` : `Website visitors in ${month.label}, by how they arrived`,
              body: (
                <BarList
                  format="int"
                  prevLabel={was}
                  months={months}
                  rows={rows.map((c) => ({ label: c.channel, value: c.cur, prev: c.prev, series: c.series ?? undefined }))}
                />
              ),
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
      // Each month's campaign table, for the campaigns' cost in Sep, Oct and Nov.
      const tables = trail?.map((m) => campaignMonth(data.ads, imp, m, source)) ?? null;
      const costIn = (name: string) => tables?.map((t) => t?.campaigns.find((c) => c.name === name)?.cost ?? null);
      const earlier = (name: string) =>
        tables && months
          ? tables
              .slice(0, -1)
              .map((t, i) => `${months[i]} ${formatValue(t?.campaigns.find((c) => c.name === name)?.cost ?? null, 'money2')}`)
              .join(' · ')
          : null;
      const plural = (n: number | null, one: string) => `${formatValue(n ?? 0, 'dec')} ${one}${n === 1 ? '' : 's'}`;
      // Every campaign that ran in any of the months, so one that stopped still shows what it cost before.
      const spent = (t: typeof table) => (t?.campaigns ?? []).filter((c) => (c.cost ?? 0) > 0 || (c.clicks ?? 0) > 0).map((c) => c.name);
      const names = tables ? [...new Set(tables.flatMap(spent))] : ran.map((c) => c.name);
      const nowOf = (name: string) => table?.campaigns.find((c) => c.name === name);
      return {
        tiles,
        more,
        chart: names.length
          ? {
              title: 'Spend by campaign',
              sub: overMonths ? `What each campaign cost · ${overMonths}` : `What each campaign cost in ${month.label}, and what it brought`,
              body: (
                <BarList
                  format="money2"
                  max={months ? 5 : 6}
                  months={months}
                  rows={names.map((name) => {
                    const c = nowOf(name);
                    return {
                      label: name,
                      value: c?.cost ?? 0,
                      series: costIn(name),
                      note: earlier(name) ?? `${plural(c?.clicks ?? 0, 'click')} · ${plural(c?.conversions ?? 0, 'conversion')}`,
                    };
                  })}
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
              sub: `How many people saw the posts on each platform (on Facebook, how many times)${overMonths ? ` · ${overMonths}` : ''}`,
              body: (
                <BarList
                  format="int"
                  months={months}
                  rows={platforms.map((p) => {
                    const now = p.byKey[month.key];
                    const before = p.byKey[prevKey];
                    return {
                      label: p.platform,
                      value: now.reach ?? 0,
                      series: trail?.map((m) => p.byKey[m.key]?.reach ?? null),
                      note: trail
                        ? undefined
                        : `${formatValue(now.engagements ?? 0, 'int')} engagements${before?.reach != null ? ` · ${was}: ${formatValue(before.reach, 'int')}` : ''}`,
                    };
                  })}
                />
              ),
            }
          : undefined,
      };
    },

    /*
     * Rankings: of the city searches (keyword in city), how many have the
     * website in the top 3, on page 1 and in the first 30, the last three
     * months beside each; then on page 1 by keyword, and every city on a
     * page of its own. Counts, not an average position: "84 of 120 on page
     * 1" says what matters, where "6.9" does not.
     */
    local: () => {
      const series = citySerp;
      if (!series) return null;
      const scans = rankingMonths(series, month.to);
      if (!scans.length) return null;
      const at = scans[scans.length - 1];
      const before = scans.length > 1 ? scans[scans.length - 2] : -1;
      const total = series.rows.length;
      const cities = new Set(series.rows.map((r) => r.location)).size;
      const dayOf = (i: number) => new Date(`${series.scans[i]}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const monthOf = (i: number) => new Date(`${series.scans[i]}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      const count = (i: number, test: (p: number | null) => boolean) => series.rows.filter((r) => test(r.positions[i] ?? null)).length;
      const BANDS: { key: string; label: string; test: (p: number | null) => boolean; help: string }[] = [
        { key: 'serpTop3', label: 'In the top 3', test: (p) => p != null && p <= 3, help: `Searches where the website is one of the first three Google results, out of ${total}. Higher is better.` },
        { key: 'serpTop10', label: 'On page 1', test: (p) => p != null && p <= 10, help: `Searches where the website is in the first 10 results, page 1 of Google, out of ${total}. Higher is better.` },
        { key: 'serpFound', label: 'In the first 30', test: (p) => p != null, help: `Searches where the website shows up anywhere on Google's first three pages, out of ${total}. Higher is better.` },
      ];
      const tiles: Fig[] = BANDS.map((b) => ({
        key: b.key,
        label: b.label,
        of: total,
        value: count(at, b.test),
        prev: before >= 0 ? count(before, b.test) : null,
        format: 'int',
        better: 'up',
        help: b.help,
        series: scans.map((i) => count(i, b.test)),
        seriesLabels: scans.map(monthOf),
      }));
      const keywords = [...new Set(series.rows.map((r) => r.keyword))];
      const pageOne = BANDS[1].test;
      const source = (i: number) => (series.origin[i] === 'google' ? 'Google search check' : 'monthly workbook');
      return {
        intro: `Where ${data.ctx.domain} shows up on Google for the words customers type, searched in each city: ${keywords.length} keyword${keywords.length === 1 ? '' : 's'} in ${cities} cit${cities === 1 ? 'y' : 'ies'}, ${total} searches. Google shows 10 results a page, so page 1 means positions 1 to 10.`,
        tiles,
        chart: {
          title: 'On page 1, by keyword',
          sub: `Cities where the website is on page 1, out of ${cities} · each month’s latest check (${scans.map(dayOf).join(', ')})`,
          body: (
            <BarList
              format="int"
              prevLabel={before >= 0 ? dayOf(before) : undefined}
              months={scans.length > 1 ? scans.map(monthOf) : undefined}
              rows={keywords.map((k) => {
                const rows = series.rows.filter((r) => r.keyword === k);
                const onPageOne = (i: number) => rows.filter((r) => pageOne(r.positions[i] ?? null)).length;
                return { label: keywordLabel(k), value: onPageOne(at), prev: before >= 0 ? onPageOne(before) : null, series: scans.map(onPageOne) };
              })}
            />
          ),
        },
        extra: [`Positions from the ${source(at)} of ${dayOf(at)}${before >= 0 ? `, compared with the ${source(before)} of ${dayOf(before)}` : ''}.`],
        after: (
          <KeywordPages
            title="Every keyword, city by city"
            sub={`Google position in each city · ${before >= 0 ? `${dayOf(before)} beside ${dayOf(at)}` : dayOf(at)}, ${source(at)}`}
            format="int"
            nowLabel={dayOf(at)}
            beforeLabel={before >= 0 ? dayOf(before) : undefined}
            rows={series.rows.map((r) => ({ location: r.location, keyword: keywordLabel(r.keyword), now: r.positions[at] ?? null, before: before >= 0 ? r.positions[before] ?? null : undefined }))}
          />
        ),
      };
    },
  };
}

/** The latest scan of each of the last three calendar months, on or before `upTo`, oldest first. */
function rankingMonths(series: CityHistory, upTo: string): number[] {
  const picked: number[] = [];
  for (let i = series.scans.length - 1; i >= 0 && picked.length < 3; i--) {
    if (series.scans[i] > upTo) continue;
    const m = series.scans[i].slice(0, 7);
    if (!picked.some((j) => series.scans[j].slice(0, 7) === m)) picked.unshift(i);
  }
  return picked;
}

function SectionPage({ keyName, page, period }: { keyName: ReportSectionKey; page: Page; period: Period }) {
  const { title, help } = SECTION_TITLE[keyName];
  const was = prevName(period);
  const hasSide = Boolean(page.chart || page.more?.length);
  return (
    <>
    <div className="vr-page" data-sec={keyName}>
      <header className="vr-head">
        {/* A blue mark in place of a section number: the title carries the page. */}
        <span className="vr-mark" aria-hidden="true" />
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

/**
 * The closing page: who to ask about the report, signed as the agency's email
 * is — sign-off and logo, website and address, badge — with the address of the
 * client's live dashboard.
 */
function ContactPage({ client, month }: { client: string; month: string }) {
  const site = smtpSettings().site;
  return (
    <div className="vr-page vr-contact" data-sec="contact">
      <section className="vr-contact-band">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
        <img src={AGENCY.logoWhite} alt={AGENCY.name} width={150} height={34} />
        <div className="vr-contact-lead">
          <div className="vr-kicker">Thank you</div>
          <h2>Questions about this report?</h2>
          <p>
            Reply to the report email, or get in touch with us below, and we will gladly walk you through any of {client}’s {month} figures.
          </p>
        </div>
        <div className="vr-contact-live">
          <span>Every figure, for any month, on your live dashboard</span>
          <b>{site.replace(/^https?:\/\//, '')}</b>
        </div>
      </section>
      <section className="vr-contact-sign">
        <div className="vr-sign-who">
          <div className="vr-sign-off">{AGENCY.signOff}</div>
          <div className="vr-sign-team">{AGENCY.team}</div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
          <img src={AGENCY.logo} alt={AGENCY.name} width={196} height={44} />
        </div>
        <ul className="vr-sign-contact">
          <li>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
            <img src={AGENCY.iconWeb} alt="" width={18} height={18} />
            <span>{AGENCY.web}</span>
          </li>
          <li>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
            <img src={AGENCY.iconPin} alt="" width={18} height={18} />
            <span>
              {AGENCY.address.map((line) => (
                <span key={line} className="vr-sign-line">
                  {line}
                </span>
              ))}
            </span>
          </li>
        </ul>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
        <img className="vr-sign-badge" src={AGENCY.badge} alt={AGENCY.badgeAlt} width={120} height={120} />
      </section>
    </div>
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
  // A client login opens only its own client's saved reports, while the login stands.
  if (await clientSessionEnded()) redirect('/api/auth/logout');
  const locked = await lockedClient();
  const saved = id ? await getReport(id) : null;
  const entry = saved && (!locked || saved.domain === locked) ? saved : null;
  const embed = first(searchParams?.embed) === '1';

  if (id && !entry) {
    return (
      <div className="kz rpt-root">
        <div className="rpt-sheet">
          <div className="empty">
            <h3>Report not found</h3>
            {locked ? (
              <>
                <p>This report is not available. Your dashboard has your latest figures.</p>
                <Link className="btn sm primary" href="/client/overview" target={embed ? '_top' : undefined}>
                  Open your dashboard
                </Link>
              </>
            ) : (
              <>
                <p>No saved report has the id “{id}”. Generate it again from Reports &amp; History.</p>
                <Link className="btn sm primary" href="/workspace/reports" target={embed ? '_top' : undefined}>
                  Open Reports &amp; History
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // The report sets the month beside the two before it (the screens show the filter's two months).
  const period = reportPeriod(entry ? safePeriod(entry) : resolvePeriod(searchParams));
  const sections = parseSections(entry ? entry.sections : searchParams?.sections);
  const data = await loadOverview(period, entry?.domain ?? first(searchParams?.client) ?? null);
  const { month, compare } = period;
  const prepared = longDate(entry?.createdAt ?? new Date().toISOString());
  const columns = columnsOf(period);
  const citySerp = citySeries(await loadCitySerp(data.ctx.domain), data.imported.serp);
  const build = pagesFor(data, columns, citySerp);
  const pages = sections
    .map((key) => ({ key, page: build[key]() }))
    .filter((p): p is { key: ReportSectionKey; page: Page } => p.page != null);
  const rankedAt = citySerp ? rankingMonths(citySerp, month.to).pop() : undefined;
  const sources = sourcesLine(data, citySerp != null && rankedAt != null && citySerp.origin[rankedAt] === 'google');
  const was = prevName(period);
  const glance = data.kpis.map((m) => fig(m)).filter(shown);

  return (
    <div className={embed ? 'kz rpt-root rpt-embed' : 'kz rpt-root'}>
      {!embed && (
        <div className="rpt-bar no-print">
          <div className="rpt-bar-l">
            <Link
              className="btn sm"
              href={
                locked
                  ? `/client/overview?${periodQuery(period)}`
                  : `/workspace/reports?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`
              }
            >
              ← {locked ? 'Dashboard' : 'Back'}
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
                entry && !locked
                  ? `/api/kleza/reports/${encodeURIComponent(entry.id)}/pdf`
                  : `/api/kleza/report-pdf?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}${
                      entry
                        ? `&sections=${encodeURIComponent(sections.join(','))}`
                        : first(searchParams?.sections)
                          ? `&sections=${encodeURIComponent(first(searchParams?.sections) ?? '')}`
                          : ''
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
                <b>How to read it:</b> each page shows this month’s number in large type and its change from {was}: ▲ went up, ▼ went down, in{' '}
                <span className="good">green when that is better</span> and <span className="bad">red when it is worse</span> (a lower cost is better). The
                small bars are the months compared, the darkest being {month.short || month.label}.
              </p>
              {sources && <p className="rpt-sourceline">Sources: {sources}</p>}
            </div>
            <Panel title="In this report">
              <ol className="vr-toc">
                {pages.map(({ key }) => (
                  <li key={key}>
                    <span className="vr-tocmark" aria-hidden="true" />
                    <div>
                      <b>{SECTION_TITLE[key].title}</b>
                      <span>{SECTION_TITLE[key].short}</span>
                    </div>
                  </li>
                ))}
                {pages.length > 0 && (
                  <li>
                    <span className="vr-tocmark" aria-hidden="true" />
                    <div>
                      <b>All the figures</b>
                      <span>Every figure in this report, month by month, with its change</span>
                    </div>
                  </li>
                )}
              </ol>

            </Panel>
          </div>
        </div>

        {pages.map(({ key, page }) => (
          <SectionPage key={key} keyName={key} page={page} period={period} />
        ))}

        {/* The detail behind the pages: every figure, month by month. */}
        <AllFigures
          groups={pages.map(({ key, page }) => ({ title: SECTION_TITLE[key].title, figs: [...page.tiles, ...(page.more ?? [])] }))}
          months={isRange(month) ? [compare.short || compare.label, month.short || month.label] : period.trail.map((m) => m.short)}
          subtitle={
            isRange(month)
              ? `${month.label} beside ${compare.label}, with the change`
              : `${period.trail.map((m) => m.short).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${month.label.slice(-4)}, with each figure’s change from ${compare.short}`
          }
        />

        <ContactPage client={data.ctx.name} month={month.label} />

        <p className="rpt-imprint">
          {data.ctx.name} · {month.label} · Prepared {prepared} by Kleza · kleza.io
        </p>
      </article>
      {embed && <ReportFocus initial={first(searchParams?.focus)} />}
    </div>
  );
}
