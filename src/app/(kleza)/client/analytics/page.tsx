import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzChange, KzFor, KzMetricTable, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { KzChannelCharts, KzChannelGrid, KzToneLegend, monthSpan } from '@/components/kleza/KzSheets';
import { buildBrief, loadClientContext, loadTraffic, periodMonths, trafficMetrics, warmOtherClients } from '@/lib/kleza/data';
import { analyticsImportMetrics, importGap, provenance, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { formatValue, type Metric, type MetricFormat } from '@/lib/kleza/metrics';
import { isRange, listLabel, monthOf, periodQuery, previousPeriod, resolvePeriod, shiftMonth } from '@/lib/kleza/period';
import { withRanges } from '@/lib/kleza/ranges';
import { channelGrid, channelMonth, OTHER_CHANNELS } from '@/lib/kleza/sheets';
import type { Ga4Report } from '@/lib/providers/ga4';

export const metadata: Metadata = { title: 'Google Analytics · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

/** The middle view lays out the trend's months: the last three, or every month of a range. */
const viewsFor = (month: { months: string[] }) => ['Summary', month.months.length > 1 ? 'By month' : 'Last 3 months', 'GA4 detail'];

/**
 * ga4.ts asks GA4 for up to 25 channels and the top 10 landing pages. A
 * channel missing from a report that hit the limit is unknown, not zero.
 */
const CHANNEL_LIMIT = 25;

const int = (value: number | null) => formatValue(value, 'int');
const pctTick = (value: number) => `${Number(value.toFixed(1))}%`;

/** A two-number Metric, so table cells share the KPI cards' change colours. */
function pair(key: string, value: number | null, prev: number | null, format: MetricFormat = 'int', better: 'up' | 'down' = 'up'): Metric {
  return { key, label: key, source: 'GA4', status: 'live', value, prev, series: [], format, better };
}

type ChannelRow = { channel: string; cur: number | null; prev: number | null };

/** Sessions per GA4 default channel in the month and the comparison month. */
function channelRows(cur: Ga4Report, prev: Ga4Report | null): ChannelRow[] {
  const sessions = (report: Ga4Report, channel: string) => {
    const row = report.channels.find((entry) => entry.channel === channel);
    if (row) return row.sessions;
    return report.channels.length < CHANNEL_LIMIT ? 0 : null;
  };
  const names = new Set([...cur.channels.map((c) => c.channel), ...(prev?.channels.map((c) => c.channel) ?? [])]);
  return [...names]
    .map((channel) => ({ channel, cur: sessions(cur, channel), prev: prev ? sessions(prev, channel) : null }))
    .sort((a, b) => (b.cur ?? -1) - (a.cur ?? -1) || (b.prev ?? -1) - (a.prev ?? -1));
}

export default async function AnalyticsPage({ searchParams }: { searchParams?: Search }) {
  const ctx = await loadClientContext();
  const imported = await loadImported(ctx.domain);
  // Last month against the month before, unless the URL picks others.
  const period = resolvePeriod(searchParams);
  withRanges(imported, period);
  const { month, compare, trail } = period;
  warmOtherClients(ctx, period);
  const traffic = await loadTraffic(ctx.domain, periodMonths(period));
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  const grid = channelGrid(traffic, imported, period);
  const fromWorkbook = grid?.source === 'workbook';

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={grid != null}
      month={month}
      compare={compare}
      options={period.options}
    />
  );
  const drawer = <KzAnalystDrawer tab="Google Analytics" query={query} />;

  const noMonth = (
    <KzNotConnected title={`No GA4 data for ${month.label}`}>
      Google Analytics returned no report for {month.label}. Pick another month, or check the property under Settings.
    </KzNotConnected>
  );

  /* ── Neither the workbook nor GA4 has the month ───────────────────────── */
  if (!grid) {
    const empty =
      traffic.status !== 'live' ? (
        <KzNotConnected title="Google Analytics is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
          {traffic.note} Or import the month’s workbook under Data Import.
        </KzNotConnected>
      ) : (
        noMonth
      );
    return (
      <>
        {bar}
        <KzScreen
          title="Google Analytics"
          subtitle="Website traffic by channel"
          notes={[{ source: 'Google Analytics', text: traffic.note || `No figures for ${month.label}.` }]}
          views={viewsFor(month)}
          panels={[empty, empty, empty]}
        />
        {drawer}
      </>
    );
  }

  /* ── Figures: the month's source, as the client sees them ─────────────── */
  const t = trafficMetrics(traffic, period);
  const w = analyticsImportMetrics(imported, period);
  const headline = fromWorkbook ? [w.users, w.sessions, w.bounce, w.engagement] : [{ ...t.users, label: 'Users' }, t.sessions, t.bounce, t.engagement];
  const file = imported.from.analytics?.[month.key];
  const sourceLine = fromWorkbook ? `Imported workbook · ${file?.file ?? 'workbook'}` : `${traffic.provider} · live`;
  const totalLine = fromWorkbook
    ? 'Total: users and sessions added up; bounce and engagement rate averaged across the channels, as the workbook works them out.'
    : 'Total: the site’s own GA4 figures (each user counted once). Engagement rate = 100% − bounce rate.';
  // The month's table is coloured against the calendar month before it; a range's against the range before.
  const monthGrid = isRange(month) ? channelGrid(traffic, imported, period, [month]) : null;
  const monthBefore = isRange(month) ? previousPeriod(month) : monthOf(shiftMonth(month.key, 1));
  const toned = isRange(month) ? Boolean(channelMonth(traffic, imported, monthBefore, grid.source)) : grid.months.some((m) => m.key === monthBefore.key);
  const beforeLabel = monthBefore.label;

  /* ── Insight: the month's movements, from the same figures ───────────── */
  const brief = buildBrief(headline, period);
  const cur = channelMonth(traffic, imported, month, grid.source);
  const prev = channelMonth(traffic, imported, compare, grid.source);
  const moved = (cur?.rows ?? [])
    .map((row) => ({ channel: row.channel, cur: row.users, prev: prev?.rows.find((p) => p.channel === row.channel)?.users ?? null }))
    .filter((r): r is { channel: string; cur: number; prev: number } => r.cur != null && r.prev != null && r.cur !== r.prev)
    .map((r) => ({ ...r, delta: r.cur - r.prev }))
    .sort((a, b) => b.delta - a.delta);
  const gain = moved[0] && moved[0].delta > 0 ? moved[0] : null;
  const loss = moved.length && moved[moved.length - 1].delta < 0 ? moved[moved.length - 1] : null;
  const channelLine = (r: { channel: string; cur: number; prev: number }) => `${r.channel} ${int(r.prev)} → ${int(r.cur)} users`;
  const good = [...(gain ? [channelLine(gain)] : []), ...brief.good].slice(0, 4);
  const watch = [...(loss ? [channelLine(loss)] : []), ...brief.watch].slice(0, 4);
  const sessionsTotal = cur?.total.sessions ?? 0;
  const lead = [...(cur?.rows ?? [])].filter((r) => r.channel !== OTHER_CHANNELS).sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0))[0];
  const insight =
    lead?.sessions && sessionsTotal
      ? `${brief.text} ${lead.channel} was the largest source, with ${((lead.sessions / sessionsTotal) * 100).toFixed(1)}% of sessions.`
      : brief.text;

  /* ── Summary: the month's table, as the workbook lays it out ─────────── */
  const charts = KzChannelCharts({ grid });
  const threeMonthsLabel = listLabel([...grid.months].reverse());
  const chartCard = (
    <KzChipCard
      title="Channels by month"
      sub={
        <>
          {threeMonthsLabel}
          <KzFor admin={` · ${fromWorkbook ? 'workbook figures' : 'GA4, in the workbook’s channel rows'}`} />
        </>
      }
      chips={['Users', 'Sessions', 'Engagement rate']}
      panels={[charts.users, charts.sessions, charts.engagement]}
    />
  );

  const summary = (
    <>
      {chartCard}

      <div className="split">
        <KzCard title="Default channel grouping" sub={<>{monthSpan(month)}<KzFor admin={` · ${sourceLine}`} /></>}>
          {monthGrid ? (
            <KzChannelGrid grid={monthGrid} />
          ) : isRange(month) ? (
            <p className="muted" style={{ margin: 0 }}>
              {grid.source === 'workbook' ? importGap('Google Analytics', imported.analytics, month) : `Google Analytics returned no figures for ${month.label}.`}
            </p>
          ) : (
            <KzChannelGrid grid={{ ...grid, months: [grid.months[0]] }} />
          )}
          {toned && (monthGrid || !isRange(month)) && <KzToneLegend up={`Users up on ${beforeLabel}`} down={`Users down on ${beforeLabel}`} />}
          <p className="foot-note" style={{ margin: '6px 0 0' }}>
            {totalLine}
          </p>
        </KzCard>

        <aside className="ins" aria-label="AI insight">
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            AI insight
            <span className="pill amber admin-only" style={{ marginLeft: 'auto' }}>
              Auto draft
            </span>
          </div>
          <p>{insight}</p>
          <div className="ins-k">Working well</div>
          <ul className="ins-l">
            {(good.length ? good : [`Nothing improved on ${compare.label}.`]).map((line) => (
              <li key={line}>
                <span className={good.length ? 'dotg' : 'dotb'} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <div className="ins-k">Watch</div>
          <ul className="ins-l">
            {(watch.length ? watch : ['Nothing moved the wrong way.']).map((line) => (
              <li key={line}>
                <span className={watch.length ? 'dotr' : 'dotb'} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <div className="ins-a">
            <KzAskButton answer="traffic" />
          </div>
        </aside>
      </div>
    </>
  );

  /* ── Last 3 months: the workbook's three tables side by side ─────────── */
  const totalsLabels = [...grid.months].reverse();
  const threeMonths = (
    <>
      <KzCard title={isRange(month) ? 'Channels · month by month' : 'Channels · last three months'} sub={<><KzFor admin={`${sourceLine} · `} />users coloured against the month before</>}>
        <KzChannelGrid grid={grid} />
        <KzToneLegend />
        <p className="foot-note" style={{ margin: '6px 0 0' }}>
          {totalLine}
        </p>
      </KzCard>
      <KzChipCard
        title="Totals by month"
        sub={threeMonthsLabel}
        chips={['Users and sessions', 'Engagement and bounce']}
        panels={[
          <KzLineChart
            key="volume"
            label="Users and sessions by month"
            labels={totalsLabels.map((m) => m.short)}
            series={[
              { name: 'Users', values: totalsLabels.map((m) => grid.totals[m.key].users) },
              { name: 'Sessions', values: totalsLabels.map((m) => grid.totals[m.key].sessions) },
            ]}
          />,
          <KzLineChart
            key="rates"
            label="Engagement rate and bounce rate by month"
            labels={totalsLabels.map((m) => m.short)}
            format={pctTick}
            series={[
              { name: 'Engagement rate', values: totalsLabels.map((m) => grid.totals[m.key].engagementRate) },
              { name: 'Bounce rate (lower is better)', values: totalsLabels.map((m) => grid.totals[m.key].bounceRate) },
            ]}
          />,
        ]}
      />
    </>
  );

  /* ── GA4 detail: GA4's own channels and pages, for the team ──────────── */
  const ga4Cur = traffic.status === 'live' ? traffic.byKey[month.key] : null;
  const ga4Prev = traffic.status === 'live' ? traffic.byKey[compare.key] : null;
  const detailNote = fromWorkbook ? ' · live GA4' : '';
  let detail: ReactNode;
  if (traffic.status !== 'live') {
    detail = (
      <KzNotConnected title="Google Analytics is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
        {traffic.note}
      </KzNotConnected>
    );
  } else if (!ga4Cur) {
    detail = noMonth;
  } else {
    const rows = channelRows(ga4Cur, ga4Prev);
    const shareTotal = ga4Cur.totals.sessions;
    // Channels GA4 left out of a capped report: the gap between the listed
    // rows and the month's total, so the table still adds up.
    const other = (report: Ga4Report | null, pick: (r: ChannelRow) => number | null) =>
      report && report.channels.length >= CHANNEL_LIMIT
        ? Math.max(0, report.totals.sessions - rows.reduce((sum, r) => sum + (pick(r) ?? 0), 0))
        : 0;
    const otherCur = other(ga4Cur, (r) => r.cur);
    const otherPrev = other(ga4Prev, (r) => r.prev);
    const prevTotal = ga4Prev?.totals.sessions ?? null;
    const share = (value: number | null) => (value != null && shareTotal ? `${((value / shareTotal) * 100).toFixed(1)}%` : '—');
    detail = (
      <>
        <KzCard title="Site totals" sub={`Every GA4 figure, ${month.label} vs ${compare.label}${detailNote}`}>
          <KzMetricTable
            metrics={[{ ...t.users, label: 'Users' }, t.newUsers, t.sessions, t.pageviews, t.avgSession, t.bounce, t.engagement, t.organic, t.paid, t.direct]}
            curLabel={month.short}
            prevLabel={compare.short}
          />
        </KzCard>

        <KzCard title="GA4 default channels" sub={`Sessions by GA4’s own channel grouping · ${month.label} vs ${compare.label} · green = favourable${detailNote}`}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th className="num">{month.short} sessions</th>
                  <th className="num">{compare.short} sessions</th>
                  <th className="num">Change</th>
                  <th className="num">Share of {month.short}</th>
                  <th className="num">{month.short} users</th>
                  <th className="num">{month.short} bounce</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const row = ga4Cur.channels.find((c) => c.channel === r.channel);
                  return (
                    <tr key={r.channel}>
                      <td>
                        <b>{r.channel}</b>
                      </td>
                      <td className="num">{int(r.cur)}</td>
                      <td className="num">{int(r.prev)}</td>
                      <td className="num">
                        <KzChange metric={pair(r.channel, r.cur, r.prev)} />
                      </td>
                      <td className="num">{share(r.cur)}</td>
                      <td className="num">{int(row?.users ?? null)}</td>
                      <td className="num">{row?.bounceRate == null ? '—' : `${row.bounceRate.toFixed(1)}%`}</td>
                    </tr>
                  );
                })}
                {(otherCur > 0 || otherPrev > 0) && (
                  <tr>
                    <td>
                      <b>Other channels</b>
                    </td>
                    <td className="num">{int(otherCur)}</td>
                    <td className="num">{int(ga4Prev ? otherPrev : null)}</td>
                    <td className="num">
                      <KzChange metric={pair('other', otherCur, ga4Prev ? otherPrev : null)} />
                    </td>
                    <td className="num">{share(otherCur)}</td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                  </tr>
                )}
                <tr className="total">
                  <td>
                    <b>Total</b>
                  </td>
                  <td className="num">{int(ga4Cur.totals.sessions)}</td>
                  <td className="num">{int(prevTotal)}</td>
                  <td className="num">
                    <KzChange metric={pair('total', ga4Cur.totals.sessions, prevTotal)} />
                  </td>
                  <td className="num">{shareTotal ? '100%' : '—'}</td>
                  <td className="num">{int(ga4Cur.totals.users)}</td>
                  <td className="num">{`${ga4Cur.totals.bounceRate.toFixed(1)}%`}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </KzCard>

        <KzCard
          title="Top landing pages"
          sub={`${month.label} · top ${ga4Cur.pages.length} by sessions · “—” means the page was outside ${compare.label}’s top 10`}
        >
          {ga4Cur.pages.length ? (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Landing page</th>
                    <th className="num">Sessions</th>
                    <th className="num">{compare.short}</th>
                    <th className="num">Change</th>
                    <th className="num">Share</th>
                    <th className="num">Bounce rate</th>
                  </tr>
                </thead>
                <tbody>
                  {ga4Cur.pages.map((page) => {
                    const before = ga4Prev?.pages.find((p) => p.path === page.path)?.sessions ?? null;
                    return (
                      <tr key={page.path}>
                        <td title={page.path}>
                          {/* GA4's "(not set)" is sessions without a landing page, not a page on the site: no link. */}
                          {page.path.startsWith('/') ? (
                            <a
                              href={`https://${ctx.domain}${page.path}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ display: 'inline-block', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}
                            >
                              {page.path}
                            </a>
                          ) : (
                            <span style={{ color: '#64748B' }}>{page.path}</span>
                          )}
                        </td>
                        <td className="num">
                          <b>{int(page.sessions)}</b>
                        </td>
                        <td className="num">{int(before)}</td>
                        <td className="num">
                          <KzChange metric={pair(page.path, page.sessions, before)} />
                        </td>
                        <td className="num">{share(page.sessions)}</td>
                        <td className="num">{formatValue(page.bounceRate, 'pct')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="foot-note">No landing pages recorded in {month.label}.</p>
          )}
        </KzCard>
      </>
    );
  }

  /* ── Admin data notes ────────────────────────────────────────────────── */
  const notes: DataNote[] = [];
  if (fromWorkbook) {
    notes.push({
      source: 'Source',
      text: `GA4 has no figures for ${month.label}, so it is shown from the imported workbook’s Google Analysis tab (${provenance(file)}).`,
    });
    // What the import flagged on that tab (a Total that does not add up, a figure in the wrong row).
    notes.push(...workbookChecks(imported, 'analytics', month.key));
  } else {
    notes.push({
      source: 'Channels',
      text: 'GA4’s default channels in the workbook’s rows: Social = Organic + Paid Social; Paid Traffic = Paid Search, Cross-network, Display and other paid; Organic Search = Organic Search, Video and Shopping; Referral, Email and Unassigned under “Referral & other”.',
    });
    if (imported.analytics[month.key]?.length) {
      notes.push({ source: 'Source', text: `GA4 live. The imported workbook also has ${month.label}; live figures come first, so it is not used.` });
    }
  }
  const property = traffic.status === 'live' ? (ga4Cur ?? ga4Prev ?? Object.values(traffic.byKey).find((r): r is Ga4Report => r != null) ?? null) : null;
  if (property) {
    const how: Record<Ga4Report['resolvedBy'], string> = {
      override: 'set on the client record',
      'only-property': 'the only property on the connected account',
      'has-data': 'the matching property with sessions',
      'name-match': 'matched by name',
    };
    notes.push({
      source: 'GA4 property',
      text: `${property.propertyName} (${property.propertyId}), ${how[property.resolvedBy]}.${
        property.alternatives.length ? ` Other matches: ${property.alternatives.map((p) => p.displayName).join(', ')}.` : ''
      }`,
    });
  }
  const gaps = trail.filter((m) => !grid.months.some((g) => g.key === m.key));
  if (gaps.length) {
    notes.push({
      source: fromWorkbook ? 'Workbook' : 'Google Analytics',
      text: `No ${fromWorkbook ? 'workbook figures' : 'GA4 report'} for ${gaps.map((m) => m.label).join(', ')}; ${gaps.length === 1 ? 'that month is' : 'those months are'} left out of the three-month view.`,
    });
  }
  notes.push({ source: 'Landing pages', text: 'GA4 detail: top 10 landing pages per month; the comparison column is blank for pages outside the earlier month’s top 10.' });

  return (
    <>
      {bar}
      <KzScreen
        title="Google Analytics"
        subtitle={`Website traffic by channel · ${month.label}`}
        notes={notes}
        views={viewsFor(month)}
        panels={[summary, threeMonths, detail]}
      />
      {drawer}
    </>
  );
}
