import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoPrint } from './AutoPrint';
import { ReportFocus } from './ReportFocus';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { KzCard, KzKpiStrip, KzMetricTable } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { loadClientContext, loadOverview, type OverviewData } from '@/lib/kleza/data';
import { cityRankingGroups, cityRankingSummary, gbpMetrics, OFF_META, platformOf, yelpMetrics } from '@/lib/kleza/imported-metrics';
import { change, fmt, type Metric } from '@/lib/kleza/metrics';
import { periodQuery, resolvePeriod, type Month, type Period } from '@/lib/kleza/period';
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

/** "October 1 – 31, 2026" */
const monthRange = (month: Month) =>
  `${month.label.split(' ')[0]} 1 – ${Number(month.to.slice(8, 10))}, ${month.key.slice(0, 4)}`;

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

function ChangeText({ value, prev }: { value: number; prev: number | null }) {
  const delta = change({ value, prev, format: 'int', better: 'up' });
  if (!delta) return <span className="chg flat">—</span>;
  return <span className={`chg ${delta.tone}`}>{delta.text}</span>;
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
        <KzCard title="All metrics" sub={`${vs} · rankings compare SERP runs, not months`}>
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
      if (data.traffic.status !== 'live') {
        return (
          <KzCard title="Website traffic" sub="Google Analytics 4">
            <NotConnected source="Google Analytics" note={data.traffic.note} />
          </KzCard>
        );
      }
      const metrics = liveOnly(pick('users', 'newUsers', 'sessions', 'pageviews', 'bounce', 'avgSession'));
      const users = byKey.users;
      const sessions = byKey.sessions;
      return (
        <KzCard title="Website traffic" sub={`${data.traffic.provider} · ${vs}`}>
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
      if (data.traffic.status !== 'live') {
        return (
          <KzCard title="Traffic by channel" sub="Google Analytics 4">
            <NotConnected source="Google Analytics" note={data.traffic.note} />
          </KzCard>
        );
      }
      if (!data.channels.length) {
        return (
          <KzCard title="Traffic by channel" sub={data.traffic.provider}>
            <p className="rpt-nc">Google Analytics recorded no sessions for {month.label}.</p>
          </KzCard>
        );
      }
      const top = data.channels.slice(0, 6);
      const total = data.channels.reduce((sum, row) => sum + row.cur, 0);
      return (
        <KzCard title="Traffic by channel" sub={`Sessions · ${vs}`}>
          <div className="rpt-stack">
            <KzBarChart
              height={180}
              label="Sessions by channel"
              categories={top.map((row) => row.channel)}
              series={[
                { name: compare.label, values: top.map((row) => row.prev) },
                { name: month.label, values: top.map((row) => row.cur) },
              ]}
            />
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th className="num">{month.short}</th>
                    <th className="num">{compare.short}</th>
                    <th className="num">Change</th>
                    <th className="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data.channels.map((row) => (
                    <tr key={row.channel}>
                      <td>{row.channel}</td>
                      <td className="num">
                        <b>{row.cur.toLocaleString('en-US')}</b>
                      </td>
                      <td className="num">{row.prev == null ? '—' : row.prev.toLocaleString('en-US')}</td>
                      <td className="num">
                        <ChangeText value={row.cur} prev={row.prev} />
                      </td>
                      <td className="num">{total > 0 ? `${((row.cur / total) * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </KzCard>
      );
    },

    ads: () => {
      if (data.ads.status !== 'live') {
        return (
          <KzCard title="Google Ads" sub="Paid search">
            <NotConnected source="Google Ads" note={data.ads.note} />
          </KzCard>
        );
      }
      const metrics = liveOnly(pick('clicks', 'impressions', 'ctr', 'cpc', 'spend', 'conversions', 'cpa'));
      const clicks = byKey.clicks;
      const conversions = byKey.conversions;
      const campaigns = (data.ads.byKey[month.key]?.campaigns ?? [])
        .filter((campaign) => campaign.spend > 0 || campaign.clicks > 0)
        .sort((a, b) => b.spend - a.spend)
        .slice(0, 10);
      return (
        <KzCard title="Google Ads" sub={`${data.ads.provider} · ${vs}`}>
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
            {campaigns.length > 0 ? (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Campaign · {month.short}</th>
                      <th className="num">Spend</th>
                      <th className="num">Clicks</th>
                      <th className="num">CTR</th>
                      <th className="num">Conv.</th>
                      <th className="num">Cost / conv.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((campaign) => (
                      <tr key={campaign.id || campaign.name}>
                        <td>
                          {campaign.name} <span className="src">{campaign.channel}</span>
                        </td>
                        <td className="num">
                          <b>{fmt({ value: campaign.spend, format: 'money2' })}</b>
                        </td>
                        <td className="num">{fmt({ value: campaign.clicks, format: 'int' })}</td>
                        <td className="num">{fmt({ value: campaign.ctr, format: 'pct' })}</td>
                        <td className="num">{fmt({ value: campaign.conversions, format: 'dec' })}</td>
                        <td className="num">{campaign.conversions > 0 ? fmt({ value: campaign.spend / campaign.conversions, format: 'money2' }) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rpt-nc">No campaign had clicks or spend in {month.label}.</p>
            )}
          </div>
        </KzCard>
      );
    },

    social: () => {
      const live = data.social.status === 'live';
      const imp = data.imported.social[month.key];
      if (!live && !imp?.platforms.length) return null;
      const liveMetrics = live ? liveOnly(pick('socialEng', 'socialViews', 'igReach', 'fbNewFollows', 'socialVisits')) : [];
      // With Facebook and Instagram live, the workbook adds only the platforms Meta does not cover.
      const rows = imp ? imp.platforms.filter((p) => !live || OFF_META.includes(p.platform)) : [];
      const prevImp = data.imported.social[compare.key];
      const page = data.social.page;
      const boosted = imp?.boosted ?? [];
      return (
        <KzCard
          title="Social media"
          sub={`${live && page ? `Facebook “${page.name}”${page.instagram ? ` · Instagram @${page.instagram.username}` : ''}${rows.length ? ' · ' : ''}` : ''}${rows.length ? rows.map((p) => p.platform).join(', ') : ''} · ${vs}`}
        >
          <div className="rpt-stack">
            {liveMetrics.length > 0 && <KzKpiStrip metrics={liveMetrics} compareShort={compare.short} />}
            {rows.length > 0 && (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Platform</th>
                      <th className="num">Followers</th>
                      <th className="num">Posts</th>
                      <th className="num">Reach / impr.</th>
                      <th className="num">Engagements</th>
                      <th className="num">{compare.short}</th>
                      <th className="num">Change</th>
                      <th className="num">Eng. rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const before = platformOf(prevImp, p.platform);
                      return (
                        <tr key={p.platform}>
                          <td>{p.platform}</td>
                          <td className="num">{fmt({ value: p.followers, format: 'int' })}</td>
                          <td className="num">{p.posts.length}</td>
                          <td className="num">{fmt({ value: p.reach, format: 'int' })}</td>
                          <td className="num">
                            <b>{fmt({ value: p.engagements, format: 'int' })}</b>
                          </td>
                          <td className="num">{fmt({ value: before?.engagements ?? null, format: 'int' })}</td>
                          <td className="num">{p.engagements != null ? <ChangeText value={p.engagements} prev={before?.engagements ?? null} /> : '—'}</td>
                          <td className="num">{p.rate == null ? '—' : `${p.rate.toFixed(1)}%`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {boosted.length > 0 && (
              <p className="rpt-nc">
                <span className="pill blue">Boosted</span>
                <span>
                  {boosted.length} boosted post{boosted.length === 1 ? '' : 's'} reached{' '}
                  {fmt({ value: boosted.reduce((sum, b) => sum + (b.reach ?? 0), 0), format: 'int' })} people
                  {imp?.fbAds?.amount != null ? ` · Facebook ads ${imp.fbAds.currency} ${fmt({ value: imp.fbAds.amount, format: 'dec' })}` : ''}.
                </span>
              </p>
            )}
          </div>
        </KzCard>
      );
    },

    gbp: () => {
      const cur = data.imported.gbp[month.key];
      if (!cur) return null;
      const g = gbpMetrics(data.imported, period);
      return (
        <KzCard title="Google Business Profile" sub={`Calls and website visits from the listing · ${vs}`}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={liveOnly([g.calls, g.visits, g.actions])} compareShort={compare.short} />
          </div>
        </KzCard>
      );
    },

    yelp: () => {
      if (!data.imported.yelp[month.key]) return null;
      const y = yelpMetrics(data.imported, period);
      return (
        <KzCard title="Yelp Ads" sub={`Leads, calls and clicks · ${vs}`}>
          <div className="rpt-stack">
            <KzKpiStrip metrics={liveOnly([y.leads, y.calls, y.clicks, y.spend, y.cpl, y.avgCall])} compareShort={compare.short} />
          </div>
        </KzCard>
      );
    },

    local: () => {
      const serp = data.imported.serp;
      const s = serp ? cityRankingSummary(serp, period) : null;
      if (!serp || !s) return null;
      const { keywords, cities } = cityRankingGroups(serp, s.latest, s.prev);
      const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const prevLabel = s.prev >= 0 ? day(serp.scans[s.prev]) : '—';
      const p2 = (v: number | null) => (v == null ? '—' : v.toFixed(2));
      const cityTable = (title: string, list: typeof cities) => (
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 0 }}>
            <thead>
              <tr>
                <th>{title}</th>
                <th className="num">{day(serp.scans[s.latest])}</th>
                <th className="num">{prevLabel}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td className="num">
                    <b>{p2(c.now)}</b>
                  </td>
                  <td className="num">{p2(c.before)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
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
            <div className="rpt-pair">
              {cityTable('Strongest cities', cities.slice(0, 5))}
              {cityTable('Cities to work on', [...cities].reverse().slice(0, 5))}
            </div>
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
          <KzCard title="AI search visibility" sub="Gemini with Google Search grounding">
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
  const sources: { label: string; live: boolean; detail: string; imported?: boolean }[] = [
    { label: 'Website traffic', live: data.traffic.status === 'live', detail: data.traffic.provider },
    { label: 'Google Ads', live: data.ads.status === 'live', detail: data.ads.provider },
    { label: 'Rankings', live: data.positions.status === 'live', detail: data.positions.source },
    { label: 'AI visibility', live: data.ai.status === 'live', detail: 'Gemini' },
    { label: 'Yelp Ads', live: Boolean(imp.yelp[month.key]), detail: 'monthly workbook', imported: true },
    { label: 'Business Profile', live: Boolean(imp.gbp[month.key]), detail: 'monthly workbook', imported: true },
    data.social.status === 'live'
      ? { label: 'Social media', live: true, detail: data.social.page?.name ?? 'Facebook + Instagram' }
      : { label: 'Social media', live: importedSocial, detail: 'monthly workbook', imported: true },
    ...(data.social.status === 'live' && importedSocial ? [{ label: 'Other social platforms', live: true, detail: 'monthly workbook', imported: true }] : []),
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
            <div className="rpt-eyebrow">Monthly digital marketing report</div>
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
        {pair(section('gbp'), section('yelp'))}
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
  sources: { label: string; live: boolean; detail: string; imported?: boolean }[];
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
                    <span className="pill blue">Imported · {source.detail}</span>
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
            {month.label} and {compare.label} figures from the connected sources and the client’s imported monthly workbook. A
            source marked not connected has no figures here, never estimates.
          </p>
        </KzCard>
  );
}
