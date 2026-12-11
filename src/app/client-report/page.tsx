import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoPrint } from './AutoPrint';
import { ReportFocus } from './ReportFocus';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { KzCard } from '@/components/kleza/KzBlocks';
import { loadClientContext, loadOverview, type OverviewData } from '@/lib/kleza/data';
import { cityRankingSummary, gbpSum } from '@/lib/kleza/imported-metrics';
import type { ImportRef } from '@/lib/kleza/imports';
import { campaignMonth, channelGrid, platformMonths } from '@/lib/kleza/sheets';
import { KzCallLog, KzCampaignMonths, KzChannelGrid, KzCityLegend, KzCityPivot, KzYelpTable, monthSpan } from '@/components/kleza/KzSheets';
import { isRange, periodQuery, resolvePeriod, spanLabel, type Month, type Period } from '@/lib/kleza/period';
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
 * The printable client report, laid out as the monthly workbook the client
 * is sent: one section per tab (Business Profile, Google Analytics, Google
 * Ads, Yelp Ads, social media, city rankings), each with the report month and
 * the two before it side by side, newest first, in plain tables. No charts,
 * summaries or appendix.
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

const int = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));
const pct = (value: number | null | undefined) => (value == null ? '—' : `${value.toFixed(2)}%`);

/** Green when up on the older column, red when down, as the workbook colours them. */
function tone(now: number | null | undefined, before: number | null | undefined) {
  if (now == null || before == null || now === before) return '';
  return now > before ? 'sh-up' : 'sh-down';
}

function NotConnected({ source, note }: { source: string; note?: string }) {
  return (
    <p className="rpt-nc" title={note}>
      <span className="pill gray">Not connected</span>
      <span>{source} is not connected for this client, so this part of the report has no figures.</span>
    </p>
  );
}

/* ── Sections ────────────────────────────────────────────────────────── */

// Short headings, so four figures × three months fit across the page; the card names them in full.
const GBP_FIELDS = [
  { field: 'calls', label: 'Calls' },
  { field: 'visits', label: 'Visits' },
  { field: 'directions', label: 'Directions' },
  { field: 'views', label: 'Views' },
] as const;

const listingKey = (l: GbpLocation) => (l.store || l.name || l.address).trim().toLowerCase();

function sectionsFor(data: OverviewData, columns: Month[]): Record<ReportSectionKey, () => ReactNode> {
  const { period } = data;
  const { month } = period;
  const imp = data.imported;

  return {
    /* Business Profile: a row per listing, each month's figures across (the GMB Report tab). */
    gbp: () => {
      const months = columns.filter((c) => imp.gbp[c.key]);
      if (!months.length) return null;
      const listings = new Map<string, GbpLocation>();
      for (const c of months) for (const l of imp.gbp[c.key].locations) if (!listings.has(listingKey(l))) listings.set(listingKey(l), l);
      // Directions and profile views exist only in Google's own figures.
      const fields = GBP_FIELDS.filter(({ field }) => field === 'calls' || field === 'visits' || months.some((c) => imp.gbp[c.key].locations.some((l) => l[field] != null)));
      const cell = (c: Month, id: string, field: (typeof GBP_FIELDS)[number]['field']) => imp.gbp[c.key]?.locations.find((l) => listingKey(l) === id)?.[field] ?? null;
      const many = listings.size > 1;
      return (
        <KzCard
          title="Google Business Profile"
          sub={`Phone calls, website visits${fields.length > 2 ? ', direction requests and profile views' : ''} by listing · newest month first · green/red against the month before`}
        >
          <div className="tbl-wrap">
            <table className="tbl sh-grid">
              <thead>
                <tr>
                  <th rowSpan={2}>Store code</th>
                  <th rowSpan={2} className="rpt-name">
                    Business name
                  </th>
                  {months.map((c) => (
                    <th key={c.key} colSpan={fields.length} className="sh-month">
                      {monthSpan(c)}
                    </th>
                  ))}
                </tr>
                <tr>
                  {months.flatMap((c) =>
                    fields.map(({ field, label }, i) => (
                      <th key={`${c.key}-${field}`} className={i === 0 ? 'num sh-first' : 'num'}>
                        {label}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {[...listings.entries()].map(([id, l]) => (
                  <tr key={id}>
                    <td>{l.store}</td>
                    <td className="rpt-name">
                      {l.name}
                      {l.address && <div className="rpt-addr">{l.address}</div>}
                    </td>
                    {months.flatMap((c, mi) =>
                      fields.map(({ field }, i) => {
                        const now = cell(c, id, field);
                        const before = months[mi + 1] ? cell(months[mi + 1], id, field) : null;
                        return (
                          <td key={`${c.key}-${field}`} className={`num ${i === 0 ? 'sh-first' : ''} ${tone(now, before)}`}>
                            {int(now)}
                          </td>
                        );
                      }),
                    )}
                  </tr>
                ))}
                {many && (
                  <tr className="total">
                    <td colSpan={2}>
                      <b>Total</b>
                    </td>
                    {months.flatMap((c, mi) =>
                      fields.map(({ field }, i) => {
                        const now = gbpSum(imp.gbp[c.key], field);
                        const before = months[mi + 1] ? gbpSum(imp.gbp[months[mi + 1].key], field) : null;
                        return (
                          <td key={`${c.key}-${field}`} className={`num ${i === 0 ? 'sh-first' : ''} ${tone(now, before)}`}>
                            <b>{int(now)}</b>
                          </td>
                        );
                      }),
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </KzCard>
      );
    },

    /* Google Analytics: channels × months (the Google Analysis tab). */
    channels: () => {
      const grid = channelGrid(data.traffic, imp, period, columns);
      if (!grid) {
        return (
          <KzCard title="Google Analytics" sub="Website traffic by channel">
            {data.traffic.status !== 'live' ? (
              <NotConnected source="Google Analytics" note={data.traffic.note} />
            ) : (
              <p className="rpt-nc">Google Analytics recorded no sessions for {month.label}.</p>
            )}
          </KzCard>
        );
      }
      const sub =
        grid.source === 'workbook'
          ? 'Users, sessions, bounce and engagement rate by channel · newest month first · Total: users and sessions added up, rates averaged'
          : 'Users, sessions, bounce and engagement rate by channel · newest month first · Total: the site’s unique users';
      return (
        <KzCard title="Google Analytics" sub={sub}>
          <KzChannelGrid grid={grid} />
        </KzCard>
      );
    },

    /* Google Ads: each month's campaign table (the Google Ads tab). */
    ads: () => {
      const source = data.adsSource;
      if (!source) {
        return (
          <KzCard title="Google Ads" sub="Paid campaigns">
            {data.ads.status !== 'live' ? <NotConnected source="Google Ads" note={data.ads.note} /> : <p className="rpt-nc">Google Ads returned no report for {month.label}.</p>}
          </KzCard>
        );
      }
      const tables = columns.map((c) => campaignMonth(data.ads, imp, c, source)).filter((t): t is NonNullable<typeof t> => t != null);
      return (
        <KzCard title="Google Ads" sub="Every campaign, newest month first · Total: campaigns added up">
          {tables.length ? <KzCampaignMonths tables={tables} /> : <p className="rpt-nc">No campaign ran in {month.label}.</p>}
        </KzCard>
      );
    },

    /* Yelp Ads: the months as rows, then the month's calls (the Yelp Ads tab). */
    yelp: () => {
      const rows = [...columns]
        .reverse()
        .filter((c) => imp.yelp[c.key])
        .map((c) => ({ month: c, y: imp.yelp[c.key] }));
      if (!rows.length) return null;
      const calls = imp.yelpCalls[month.key];
      return (
        <KzCard title="Yelp Ads" sub="Yelp Ad Report · green/red against the month before">
          <div className="rpt-stack">
            <KzYelpTable rows={rows} />
            {calls?.length ? <KzCallLog month={month} calls={calls} /> : null}
          </div>
        </KzCard>
      );
    },

    /* Social media: a row per platform, each month's figures across (the SM Insights tab). */
    social: () => {
      const platforms = platformMonths(data.social, imp, columns).filter((p) => columns.some((c) => p.byKey[c.key]));
      if (!platforms.length) return null;
      const months = columns.filter((c) => platforms.some((p) => p.byKey[c.key]));
      const head = ['Reach', 'Engagements', 'Eng. rate', 'Followers'];
      return (
        <KzCard title="Social media" sub="By platform · newest month first · reach is views on Facebook (Meta) · green/red against the month before">
          <div className="tbl-wrap">
            <table className="tbl sh-grid">
              <thead>
                <tr>
                  <th rowSpan={2}>Platform</th>
                  {months.map((c) => (
                    <th key={c.key} colSpan={head.length} className="sh-month">
                      {monthSpan(c)}
                    </th>
                  ))}
                </tr>
                <tr>
                  {months.flatMap((c) =>
                    head.map((label, i) => (
                      <th key={`${c.key}-${label}`} className={i === 0 ? 'num sh-first' : 'num'}>
                        {label}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {platforms.map((p) => (
                  <tr key={p.platform}>
                    <td>
                      <b>{p.platform}</b>
                    </td>
                    {months.flatMap((c, mi) => {
                      const now = p.byKey[c.key];
                      const before = months[mi + 1] ? p.byKey[months[mi + 1].key] : undefined;
                      return [
                        <td key={`${c.key}-r`} className={`num sh-first ${tone(now?.reach, before?.reach)}`}>
                          {int(now?.reach)}
                        </td>,
                        <td key={`${c.key}-e`} className={`num ${tone(now?.engagements, before?.engagements)}`}>
                          {int(now?.engagements)}
                        </td>,
                        <td key={`${c.key}-t`} className="num">
                          {pct(now?.rate)}
                        </td>,
                        <td key={`${c.key}-f`} className="num">
                          {int(now?.followers)}
                        </td>,
                      ];
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </KzCard>
      );
    },

    /* City rankings: keyword positions city by city (the SERP tab). */
    local: () => {
      const serp = imp.serp;
      const s = serp ? cityRankingSummary(serp, period) : null;
      if (!serp || !s) return null;
      const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      return (
        <KzCard
          title="City rankings"
          sub={`Scan of ${day(serp.scans[s.latest])}${s.prev >= 0 ? ` against ${day(serp.scans[s.prev])}` : ''} · positions as recorded, lower is better`}
        >
          {/* The legend first, so it never lands alone on the page after a long table. */}
          <div className="rpt-stack">
            <KzCityLegend />
            <KzCityPivot serp={serp} latest={s.latest} prev={s.prev} />
          </div>
        </KzCard>
      );
    },
  };
}

/** The sources the report's figures came from, in one line. */
function sourcesLine(data: OverviewData) {
  const { month } = data.period;
  const imp = data.imported;
  const savedAs = (ref: ImportRef | undefined) => (ref?.live ? 'live' : ref?.entered ? 'entered' : 'workbook');
  const parts = [
    data.gaSource && `Google Analytics (${data.gaSource === 'ga4' ? 'live' : 'workbook'})`,
    data.adsSource && `Google Ads (${data.adsSource === 'live' ? 'live' : 'workbook'})`,
    imp.gbp[month.key] && `Business Profile (${savedAs(imp.from.gbp?.[month.key])})`,
    imp.yelp[month.key] && `Yelp Ads (${savedAs(imp.from.yelp?.[month.key])})`,
    data.social.status === 'live' ? 'Facebook & Instagram (live)' : imp.social[month.key] ? 'Social media (workbook)' : null,
    imp.serp && 'City rankings (workbook)',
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
  const render = sectionsFor(data, columns);
  const sources = sourcesLine(data);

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
        <header className="rpt-head">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
          <img className="rpt-logo" src="/brand/kleza-logo-white.png" alt="Kleza" width={133} height={30} />
          <div className="rpt-head-main">
            <h1>
              {data.ctx.name} <span>· {isRange(month) ? 'Digital marketing report' : 'Monthly report'}</span>
            </h1>
            <div className="rpt-head-sub">
              {isRange(month) ? `${month.label} against ${compare.label}` : `${month.label} · with ${spanLabel([...columns].reverse())}`} · {data.ctx.domain}
            </div>
          </div>
          <div className="rpt-head-meta">
            <span>Prepared {prepared}</span>
            <span>kleza.io</span>
          </div>
        </header>
        {sources && <p className="rpt-sourceline">Sources: {sources}</p>}

        {sections.map((key) => {
          const node = render[key]();
          // Marked so the preview's side tabs can show one section on its own.
          return node ? (
            <div key={key} data-sec={key}>
              {node}
            </div>
          ) : null;
        })}

        <p className="rpt-imprint">
          {data.ctx.name} · {month.label} · Prepared {prepared} by Kleza · kleza.io
        </p>
      </article>
      {embed && <ReportFocus initial={first(searchParams?.focus)} />}
    </div>
  );
}
