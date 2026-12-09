import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoPrint } from './AutoPrint';
import { ReportFocus } from './ReportFocus';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { KzCard, KzKpiStrip, KzMetricTable } from '@/components/kleza/KzBlocks';
// The report keeps the fixed-frame charts it was designed with.
import { KzHBars, KzLineChartPrint as KzLineChart } from '@/components/kleza/KzCharts';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { loadClientContext, loadOverview, type OverviewData } from '@/lib/kleza/data';
import { cityRankingGroups, cityRankingSummary, gbpMetrics, yelpMetrics } from '@/lib/kleza/imported-metrics';
import type { ImportRef } from '@/lib/kleza/imports';
import { campaignMonths, channelGrid, platformSheets, workbookSheets } from '@/lib/kleza/sheets';
import {
  followerLine,
  KzBoostTable,
  KzCallLog,
  KzCampaignMonths,
  KzChannelCharts,
  KzChannelGrid,
  KzCityLegend,
  KzCityPivot,
  KzPlatformPosts,
  KzPlatformSummary,
  KzYelpTable,
  monthSpan,
} from '@/components/kleza/KzSheets';
import { fmt, type Metric } from '@/lib/kleza/metrics';
import { datesLabel, periodQuery, resolvePeriod, type Month, type Period } from '@/lib/kleza/period';
import {
  getReport,
  parseSections,
  periodForEntry,
  type ReportEntry,
  type ReportSectionKey,
} from '@/lib/kleza/reports';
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
 * The printable client report, in the Kleza design and without the sidebar.
 *
 *   /client-report?client=<domain>&month=YYYY-MM&compare=YYYY-MM[&sections=a,b][&print=1]
 *   /client-report?id=<saved report id>[&print=1]
 *
 * Every figure comes from loadOverview — the numbers the Overview shows — and
 * a source that is not connected prints a one-line "not connected" note, never
 * a figure. `print=1` opens the print dialog (Save as PDF); `embed=1` drops the
 * toolbar for the preview frame on Reports & History, where `focus=<section>`
 * shows one section at a time (ReportFocus).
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

/** "October 1 – 31, 2026", or "August 1 – October 31, 2026" for a range. */
const monthRange = (month: Month) => datesLabel(month);

function safePeriod(entry: ReportEntry): Period {
  try {
    return periodForEntry(entry);
  } catch {
    // A hand-edited history file; fall back to what the picker would choose.
    return resolvePeriod({ month: entry.month, compare: entry.compare });
  }
}

/* ── Small blocks ────────────────────────────────────────────────────── */

function NotConnected({ source, note }: { source: string; note?: string }) {
  return (
    <p className="rpt-nc" title={note}>
      <span className="pill gray">Not connected</span>
      <span>{source} is not connected for this client, so this part of the report has no figures.</span>
    </p>
  );
}

/** Sources of the metrics that have no provider, once each. */
function missingSources(metrics: Metric[]) {
  return [...new Set(metrics.filter((metric) => metric.status !== 'live').map((metric) => metric.source))];
}

function MissingLine({ metrics }: { metrics: Metric[] }) {
  const sources = missingSources(metrics);
  if (!sources.length) return null;
  return (
    <p className="rpt-nc">
      <span className="pill gray">Not connected</span>
      <span>{sources.join(', ')} — no figures are reported for {sources.length === 1 ? 'this source' : 'these sources'}.</span>
    </p>
  );
}

function posClass(position: number | null) {
  if (position == null) return 'pos pna';
  if (position <= 3) return 'pos p1';
  if (position <= 10) return 'pos p2';
  return 'pos p3';
}

/* ── Sections ────────────────────────────────────────────────────────── */

function sectionsFor(data: OverviewData, recs: string[]): Record<ReportSectionKey, () => ReactNode> {
  const { period } = data;
  const { month, compare } = period;
  const byKey = Object.fromEntries(data.metrics.map((metric) => [metric.key, metric])) as Record<string, Metric>;
  const pick = (...keys: string[]) => keys.map((key) => byKey[key]).filter((metric): metric is Metric => !!metric);
  const liveOnly = (metrics: Metric[]) => metrics.filter((metric) => metric.status === 'live');
  const vs = `${month.label} compared with ${compare.label}`;

  return {
    summary: () => (
      <KzCard title="Executive summary" sub={vs}>
        <div className="ai-body">
          <p>{data.brief.text}</p>
        </div>
        <div className="grid g3">
          <div className="ai-sec">
            <div className="ai-h" style={{ color: '#15803D' }}>
              Wins
            </div>
            <ul>{(data.brief.good.length ? data.brief.good : ['No metric improved this month.']).map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
          <div className="ai-sec">
            <div className="ai-h" style={{ color: '#B91C1C' }}>
              Areas of concern
            </div>
            <ul>{(data.brief.watch.length ? data.brief.watch : ['Nothing moved the wrong way.']).map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
        </div>
      </KzCard>
    ),

    kpis: () => {
      const live = liveOnly(data.kpis);
      return (
        <KzCard title="Key performance indicators" sub={vs}>
          <div className="rpt-stack">
            {live.length > 0 && <KzKpiStrip metrics={live} compareShort={compare.short} />}
            <MissingLine metrics={data.kpis} />
          </div>
        </KzCard>
      );
    },

    metrics: () => {
      const live = liveOnly(data.metrics);
      return (
        <KzCard
          title="All metrics"
          sub={`${vs}${
            data.positions.status !== 'live'
              ? ''
              : data.positions.source === 'SERP Agent'
                ? ' · Google position compares SERP runs, not months'
                : ' · Google position compares Search Console’s last 28 days with the 28 before'
          }`}
        >
          <div className="rpt-stack">
            {live.length > 0 ? (
              <KzMetricTable metrics={live} curLabel={month.short} prevLabel={compare.short} />
            ) : (
              <p className="rpt-nc">No source returned figures for {month.label}.</p>
            )}
            <MissingLine metrics={[...data.metrics, ...data.kpis]} />
          </div>
        </KzCard>
      );
    },

    traffic: () => {
      if (!data.gaSource) {
        return (
          <KzCard title="Website traffic" sub="Google Analytics 4">
            <NotConnected source="Google Analytics" note={data.traffic.note} />
          </KzCard>
        );
      }
      // The workbook records users, sessions, bounce and engagement rate; GA4 adds new users and session length.
      const metrics = liveOnly(pick('users', 'newUsers', 'sessions', 'bounce', 'engagement', 'avgSession'));
      const users = byKey.users;
      const sessions = byKey.sessions;
      const source = data.gaSource === 'workbook' ? 'Google Analytics' : data.traffic.provider;
      return (
        <KzCard title="Website traffic" sub={`${source} · ${vs}`}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={metrics} compareShort={compare.short} />
            {users && sessions && (
              <KzLineChart
                height={150}
                label="Website users and sessions by month"
                labels={users.seriesLabels ?? period.trail.map((m) => m.short)}
                series={[
                  { name: 'Website users', values: users.series },
                  { name: 'Sessions', values: sessions.series },
                ]}
              />
            )}
          </div>
        </KzCard>
      );
    },

    channels: () => {
      const grid = channelGrid(data.traffic, data.imported, period);
      if (!grid) {
        return (
          <KzCard title="Traffic by channel" sub="Google Analytics 4">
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
          ? 'Google Analytics · users coloured against the month before · Total: users and sessions added up, rates averaged across the channels'
          : `${data.traffic.provider} · users coloured against the month before · Total = the site’s unique users`;
      return (
        <KzCard title={period.month.months.length > 1 ? 'Traffic by channel · month by month' : 'Traffic by channel · last three months'} sub={sub}>
          <div className="rpt-stack">
            <KzChannelGrid grid={grid} />
            {KzChannelCharts({ grid, height: 160, print: true }).users}
          </div>
        </KzCard>
      );
    },

    ads: () => {
      if (!data.adsSource) {
        return (
          <KzCard title="Google Ads" sub="Paid search">
            {data.ads.status !== 'live' ? (
              <NotConnected source="Google Ads" note={data.ads.note} />
            ) : (
              <p className="rpt-nc">Google Ads returned no report for {month.label}.</p>
            )}
          </KzCard>
        );
      }
      // The workbook's tab when it covers the month: its own figures, totals worked out as it does.
      const fromWorkbook = data.adsSource === 'workbook';
      const metrics = liveOnly(pick('clicks', 'impressions', 'ctr', 'cpc', 'spend', 'conversions', 'cpa', ...(fromWorkbook ? ['adsCalls'] : [])));
      const clicks = byKey.clicks;
      const conversions = byKey.conversions;
      const tables = campaignMonths(data.ads, data.imported, period);
      const sub = fromWorkbook
        ? `Google Ads · ${vs} · Total: campaigns added up, CTR and avg. cost averaged across the campaigns`
        : `${data.ads.provider} · ${vs}`;
      return (
        <KzCard title="Google Ads" sub={sub}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={metrics} compareShort={compare.short} />
            {clicks && conversions && (
              <KzLineChart
                height={150}
                label="Google Ads clicks and conversions by month"
                labels={clicks.seriesLabels ?? period.trail.map((m) => m.short)}
                series={[
                  { name: 'Clicks', values: clicks.series },
                  { name: 'Conversions', values: conversions.series },
                ]}
              />
            )}
            {tables.length > 0 ? (
              <KzCampaignMonths tables={tables} />
            ) : (
              <p className="rpt-nc">No campaign ran in {month.label}.</p>
            )}
          </div>
        </KzCard>
      );
    },

    social: () => {
      // A month the workbook covers is reported as the workbook has it (every
      // platform); otherwise Facebook and Instagram come from Meta.
      const fromWorkbook = Boolean(data.imported.social[month.key]?.platforms.length);
      const sheets = fromWorkbook ? workbookSheets(data.imported, period) : platformSheets(data.social, data.imported, period);
      if (!sheets.length) return null;
      return (
        <KzCard title="Social media" sub={`${sheets.map((s) => s.platform).join(', ')} · ${vs}`}>
          <div className="rpt-stack">
            {sheets.map((sheet) => (
              <div key={sheet.platform} className="rpt-platform">
                <div className="rpt-platform-h">
                  <b>{sheet.platform}</b> <span className="muted">{followerLine(sheet, compare)}</span>
                </div>
                <div className="rpt-pair">
                  <div className="rpt-stack">
                    <KzPlatformSummary sheet={sheet} month={month} prev={compare} />
                    <KzBoostTable sheet={sheet} month={month} />
                  </div>
                  <div>
                    <div className="rpt-sub-h">Top posts · {sheet.posts.length} this month</div>
                    <KzPlatformPosts sheet={sheet} limit={5} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </KzCard>
      );
    },

    gbp: () => {
      const cur = data.imported.gbp[month.key];
      if (!cur) return null;
      const g = gbpMetrics(data.imported, period);
      const rows = [...period.trail].reverse().filter((m) => data.imported.gbp[m.key]);
      // Direction requests and profile views exist only in Google's own figures.
      const extra = (['directions', 'views'] as const).filter((field) => rows.some((m) => data.imported.gbp[m.key].locations.some((l) => l[field] != null)));
      return (
        <KzCard title="Google Business Profile" sub={`Calls and website visits from the listing · ${vs}`}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={liveOnly([g.calls, g.visits, ...[g.directions, g.views].filter((metric) => metric.value != null)])} compareShort={compare.short} />
            <div className="tbl-wrap">
              <table className="tbl sh-grid">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Store code</th>
                    <th>Business name</th>
                    <th>Address</th>
                    <th className="num">Phone calls</th>
                    <th className="num">Website visits</th>
                    {extra.map((field) => (
                      <th key={field} className="num">
                        {field === 'directions' ? 'Directions' : 'Profile views'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.flatMap((m) =>
                    data.imported.gbp[m.key].locations.map((l, i) => (
                      <tr key={`${m.key}-${l.store}-${i}`}>
                        <td>
                          <b>{monthSpan(m)}</b>
                        </td>
                        <td>{l.store}</td>
                        <td>{l.name}</td>
                        <td>{l.address}</td>
                        <td className="num">{fmt({ value: l.calls, format: 'int' })}</td>
                        <td className="num">{fmt({ value: l.visits, format: 'int' })}</td>
                        {extra.map((field) => (
                          <td key={field} className="num">
                            {fmt({ value: l[field] ?? null, format: 'int' })}
                          </td>
                        ))}
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </KzCard>
      );
    },

    yelp: () => {
      if (!data.imported.yelp[month.key]) return null;
      const y = yelpMetrics(data.imported, period);
      const rows = period.trail.filter((m) => data.imported.yelp[m.key]).map((m) => ({ month: m, y: data.imported.yelp[m.key] }));
      const calls = data.imported.yelpCalls[month.key];
      return (
        <KzCard title="Yelp Ads" sub={`Yelp Ad Report · ${vs}`}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={liveOnly([y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.spend, y.avgCall])} compareShort={compare.short} />
            <KzYelpTable rows={rows} />
            {calls?.length ? <KzCallLog month={month} calls={calls} /> : null}
          </div>
        </KzCard>
      );
    },

    local: () => {
      const serp = data.imported.serp;
      const s = serp ? cityRankingSummary(serp, period) : null;
      if (!serp || !s) return null;
      const { keywords } = cityRankingGroups(serp, s.latest, s.prev);
      const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const prevLabel = s.prev >= 0 ? day(serp.scans[s.prev]) : '—';
      const p2 = (v: number | null) => (v == null ? '—' : v.toFixed(2));
      return (
        <KzCard
          title="Local rankings by city"
          sub={`${s.tracked} keywords across ${s.locations} locations · scan of ${day(serp.scans[s.latest])} against ${prevLabel} · positions as recorded, lower is better`}
        >
          <div className="rpt-stack">
            <div className="stats">
              <div className="stat">
                <b className="good">{s.improved}</b>
                <span>Improved</span>
              </div>
              <div className="stat">
                <b className="bad">{s.declined}</b>
                <span>Declined</span>
              </div>
              <div className="stat">
                <b>{s.unchanged}</b>
                <span>Unchanged</span>
              </div>
              <div className="stat">
                <b>{p2(s.average)}</b>
                <span>Average position ({prevLabel}: {p2(s.prevAverage)})</span>
              </div>
              <div className="stat">
                <b>{s.ones ?? '—'}</b>
                <span>Keywords at 1.x</span>
              </div>
            </div>
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 0 }}>
                <thead>
                  <tr>
                    <th>Keyword (average of all cities)</th>
                    <th className="num">{day(serp.scans[s.latest])}</th>
                    <th className="num">{prevLabel}</th>
                  </tr>
                </thead>
                <tbody>
                  {keywords.map((k) => (
                    <tr key={k.name}>
                      <td>{k.name}</td>
                      <td className="num">
                        <b>{p2(k.now)}</b>
                      </td>
                      <td className="num">{p2(k.before)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <KzCityPivot serp={serp} latest={s.latest} prev={s.prev} />
            <KzCityLegend />
          </div>
        </KzCard>
      );
    },

    rankings: () => {
      const positions = data.positions;
      if (positions.status !== 'live') {
        return (
          <KzCard title="Google rankings" sub="SERP Agent or Search Console">
            <NotConnected source="Rank tracking" note={positions.note} />
          </KzCard>
        );
      }
      const position = byKey.position;
      const runs = positions.trend.slice(-8);
      const keywords = [...positions.rows]
        .sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
        .slice(0, 15);
      const asOf = positions.at ? longDate(positions.at) : null;
      return (
        <KzCard
          title="Google rankings"
          sub={`${positions.source}${asOf ? ` · latest check ${asOf}` : ''} · compared with ${positions.prevLabel.toLowerCase()}, not by calendar month`}
        >
          <div className="rpt-stack">
            {position && <KzKpiStrip metrics={[position]} compareShort={compare.short} />}
            <div className="stats">
              {positions.summary && (
                <div className="stat">
                  <b>{positions.summary.tracked}</b>
                  <span>Keywords tracked</span>
                </div>
              )}
              <div className="stat">
                <b>{positions.top3 ?? '—'}</b>
                <span>In the top 3</span>
              </div>
              <div className="stat">
                <b>{positions.top10 ?? '—'}</b>
                <span>In the top 10</span>
              </div>
              {positions.summary && (
                <>
                  <div className="stat">
                    <b className="good">{positions.summary.improved}</b>
                    <span>Improved</span>
                  </div>
                  <div className="stat">
                    <b className="bad">{positions.summary.declined}</b>
                    <span>Declined</span>
                  </div>
                </>
              )}
            </div>
            {runs.length > 1 && (
              <KzLineChart
                label="Average Google position by check"
                invert
                labels={runs.map((run) => run.date.slice(5))}
                series={[{ name: 'Average position (lower is better)', values: runs.map((run) => run.averagePosition) }]}
              />
            )}
            {keywords.length > 0 && (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Keyword</th>
                      <th className="num">Position</th>
                      <th className="num">Before</th>
                      <th className="num">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keywords.map((row) => (
                      <tr key={row.keyword}>
                        <td>{row.keyword}</td>
                        <td className="num">
                          <span className={posClass(row.position)}>{row.position ?? '—'}</span>
                        </td>
                        <td className="num">{row.before ?? '—'}</td>
                        <td className="num">
                          {row.change == null ? (
                            <span className="chg flat">{row.isNew ? 'new' : '—'}</span>
                          ) : row.change === 0 ? (
                            <span className="chg flat">0</span>
                          ) : (
                            // Negative is an improvement: rank 8 → 3 is −5.
                            <span className={`chg ${row.change < 0 ? 'good' : 'bad'}`}>
                              {row.change < 0 ? `▲ ${-row.change}` : `▼ ${row.change}`}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </KzCard>
      );
    },

    ai: () => {
      const ai = data.ai;
      if (ai.status !== 'live') {
        return (
          <KzCard title="AI search visibility" sub="Gemini, answering with Google Search">
            <NotConnected source="AI visibility tracking" note={ai.note} />
          </KzCard>
        );
      }
      return (
        <KzCard title="AI search visibility" sub={`Latest Gemini check${ai.at ? ` · ${longDate(ai.at)}` : ''} · not by calendar month`}>
          <div className="rpt-stack">
            <div className="stats">
              <div className="stat">
                <b>
                  {ai.cited} of {ai.checked}
                </b>
                <span>Answers citing the site</span>
              </div>
              <div className="stat">
                <b>{ai.mentioned}</b>
                <span>Answers naming the business</span>
              </div>
            </div>
            <KzHBars
              rows={[
                { label: 'Cited as a source', value: ai.cited },
                { label: 'Named in the answer', value: ai.mentioned },
                { label: 'Answers checked', value: ai.checked },
              ]}
              unit="answers"
            />
          </div>
        </KzCard>
      );
    },

    recs: () => (
      <KzCard title="Recommended next steps" sub={`Based on how ${month.label} compared with ${compare.label}`}>
        <ol className="rpt-recs">
          {(recs.length ? recs : ['Keep the current plan — nothing in the figures calls for a change.']).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </KzCard>
    ),
  };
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
  const recs = buildAnalyst(data).answers.next.recs;
  const { month, compare } = period;
  const prepared = longDate(entry?.createdAt ?? new Date().toISOString());
  const render = sectionsFor(data, recs);

  const imp = data.imported;
  const importedSocial = Boolean(imp.social[month.key]?.platforms.length);
  // Yelp and Business Profile figures may be the workbook's or entered on Data Import.
  const enteredOr = (label: string, live: boolean, ref: ImportRef | undefined) =>
    ref?.live
      ? { label, live, detail: 'Google Business Profile' }
      : ref?.entered
        ? { label, live, detail: ref.file ? 'spreadsheet' : 'entered by hand', imported: true, entered: true }
        : { label, live, detail: 'monthly workbook', imported: true };
  const sources: { label: string; live: boolean; detail: string; imported?: boolean; entered?: boolean }[] = [
    data.gaSource === 'workbook'
      ? { label: 'Website traffic', live: true, detail: 'monthly workbook', imported: true }
      : { label: 'Website traffic', live: data.traffic.status === 'live', detail: data.traffic.provider },
    data.adsSource === 'workbook'
      ? { label: 'Google Ads', live: true, detail: 'monthly workbook', imported: true }
      : { label: 'Google Ads', live: data.ads.status === 'live', detail: data.ads.provider },
    { label: 'Rankings', live: data.positions.status === 'live', detail: data.positions.source },
    { label: 'AI visibility', live: data.ai.status === 'live', detail: 'Gemini' },
    enteredOr('Yelp Ads', Boolean(imp.yelp[month.key]), imp.from.yelp?.[month.key]),
    enteredOr('Business Profile', Boolean(imp.gbp[month.key]), imp.from.gbp?.[month.key]),
    // A month the workbook covers is reported from it for every platform.
    importedSocial || data.social.status !== 'live'
      ? { label: 'Social media', live: importedSocial, detail: 'monthly workbook', imported: true }
      : { label: 'Social media', live: true, detail: data.social.page?.name ?? 'Facebook + Instagram' },
    ...(imp.serp ? [{ label: 'City rankings', live: Boolean(cityRankingSummary(imp.serp, period)), detail: 'monthly workbook', imported: true }] : []),
  ];
  const liveSources = sources.filter((source) => source.live).map((source) => source.label);
  const dataSources = <DataSources sources={sources} month={month} compare={compare} />;
  // One section, marked so the preview's side tabs can show it on its own;
  // nothing at all when it is not chosen or has nothing to report.
  const section = (key: ReportSectionKey) => {
    if (!sections.includes(key)) return null;
    const node = render[key]();
    return node ? <div data-sec={key}>{node}</div> : null;
  };

  return (
    <div className={embed ? 'kz rpt-root rpt-embed' : 'kz rpt-root'}>
      {!embed && (
        <div className="rpt-bar no-print">
          <div className="rpt-bar-l">
            <Link className="btn sm" href={`/workspace/reports?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`}>
              ← Back
            </Link>
            <span className="foot-note">
              {data.ctx.name} · {month.label} vs {compare.label}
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
        <header className="rpt-cover">
          <div className="rpt-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file, printed */}
            <img className="rpt-logo" src="/brand/kleza-logo-white.png" alt="Kleza" width={133} height={30} />
            <span>kleza.io</span>
          </div>
          <div>
            <div className="rpt-eyebrow">{period.month.months.length > 1 ? 'Digital marketing report' : 'Monthly digital marketing report'}</div>
            <h1>{data.ctx.name}</h1>
            <div className="rpt-period">
              {monthRange(month)} · compared with {compare.label}
            </div>
          </div>
          <dl className="rpt-meta">
            <div>
              <dt>Website</dt>
              <dd>{data.ctx.domain}</dd>
            </div>
            <div>
              <dt>Reporting period</dt>
              <dd>{month.label}</dd>
            </div>
            <div>
              <dt>Prepared</dt>
              <dd>{prepared}</dd>
            </div>
            <div>
              <dt>Live sources</dt>
              <dd>{liveSources.length ? liveSources.join(', ') : 'None connected yet'}</dd>
            </div>
          </dl>
        </header>

        {(['summary', 'kpis', 'traffic', 'channels', 'ads'] as const)
          .filter((key) => sections.includes(key))
          .map((key) => (
            <div key={key} data-sec={key}>
              {render[key]()}
            </div>
          ))}

        {section('social')}
        {section('gbp')}
        {section('yelp')}
        {/* Short sections side by side: two half pages instead of two pages. */}
        {pair(section('rankings'), section('ai'))}
        {section('local')}
        {section('recs')}
        {/* Full width: the list runs two columns instead of one long one. */}
        <div data-sec="sources">{dataSources}</div>

        {sections.includes('metrics') && (
          <div className="rpt-appendix" data-sec="metrics">
            {render.metrics()}
          </div>
        )}

        <p className="rpt-imprint">
          {data.ctx.name} · {month.label} · Prepared {prepared} by Kleza · kleza.io
        </p>
      </article>
      {embed && <ReportFocus initial={first(searchParams?.focus)} />}
    </div>
  );
}

/** Two cards side by side, or the one that exists on its own. */
function pair(a: ReactNode, b: ReactNode) {
  if (a && b) {
    return (
      <div className="rpt-pair">
        {a}
        {b}
      </div>
    );
  }
  return a ?? b ?? null;
}

function DataSources({
  sources,
  month,
  compare,
}: {
  sources: { label: string; live: boolean; detail: string; imported?: boolean; entered?: boolean }[];
  month: Month;
  compare: Month;
}) {
  return (
        <KzCard title="Data sources" sub="Where every figure in this report comes from">
          <ul className="rpt-sources">
            {sources.map((source) => (
              <li key={source.label}>
                <span>{source.label}</span>
                {source.live ? (
                  source.imported ? (
                    <span className="pill blue">{source.entered && source.detail === 'entered by hand' ? 'Entered by hand' : `Imported · ${source.detail}`}</span>
                  ) : (
                    <span className="pill green">Live · {source.detail}</span>
                  )
                ) : (
                  <span className="pill gray">Not connected</span>
                )}
              </li>
            ))}
          </ul>
          <p className="foot-note" style={{ margin: '12px 0 0' }}>
            {month.label} and {compare.label} figures from the connected sources
            {sources.some((source) => source.live && source.entered)
              ? ' and figures imported or entered for this client'
              : sources.some((source) => source.live && source.imported)
                ? ' and the client’s imported monthly workbook'
                : ''}
            . A source marked
            not connected has no figures here, never estimates.
          </p>
        </KzCard>
  );
}
