import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzChange, KzKpiStrip, KzMetricTable, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KZ_COLORS, KzBarChart, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { buildBrief, loadClientContext, loadTraffic, periodMonths, trafficMetrics, warmOtherClients } from '@/lib/kleza/data';
import { formatValue, type Metric, type MetricFormat } from '@/lib/kleza/metrics';
import { periodQuery, resolvePeriod } from '@/lib/kleza/period';
import { channelGrid } from '@/lib/kleza/sheets';
import { KzChannelCharts, KzChannelGrid, KzToneLegend } from '@/components/kleza/KzSheets';
import type { Ga4Report } from '@/lib/providers/ga4';

export const metadata: Metadata = { title: 'Google Analytics · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

const VIEWS = ['Summary', 'Last 3 months', 'Channel table'];

/**
 * ga4.ts asks GA4 for the top 8 channels and top 10 landing pages. A channel
 * missing from a report that hit the limit is unknown, not zero.
 */
const CHANNEL_LIMIT = 10;

const int = (value: number | null) => formatValue(value, 'int');
const pctTick = (value: number) => `${Number(value.toFixed(1))}%`;
const durTick = (value: number) => formatValue(value, 'dur');

/** A two-number Metric, so table cells share the KPI cards' change colours. */
function pair(key: string, value: number | null, prev: number | null, format: MetricFormat = 'int', better: 'up' | 'down' = 'up'): Metric {
  return { key, label: key, source: 'GA4', status: 'live', value, prev, series: [], format, better };
}

type ChannelRow = { channel: string; cur: number | null; prev: number | null };

/** Sessions per channel in the month and the comparison month. */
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

/** Horizontal bars with a muted second figure, as the canvas's share chart. */
function ShareBars({ rows }: { rows: { label: string; value: number; note: string }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="hbars">
      {rows.map((row) => (
        <div key={row.label} className="hb">
          <div className="hb-l" title={row.label}>
            {row.label}
          </div>
          <div className="hb-t">
            <div className="hb-f" style={{ width: `${((row.value / max) * 100).toFixed(1)}%`, background: KZ_COLORS[0] }} />
          </div>
          <div className="hb-v">
            {int(row.value)} <span className="muted">{row.note}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams?: Search }) {
  const period = resolvePeriod(searchParams);
  const { month, compare, trail } = period;
  const ctx = await loadClientContext();
  warmOtherClients(ctx, period);
  const traffic = await loadTraffic(ctx.domain, periodMonths(period));
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={traffic.status === 'live'}
      month={month}
      compare={compare}
      options={period.options}
    />
  );
  const drawer = <KzAnalystDrawer tab="Google Analytics" query={query} />;

  /* ── Not connected: the header, and the fix instead of numbers ───────── */
  if (traffic.status !== 'live') {
    const empty = (
      <KzNotConnected title="Google Analytics is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
        {traffic.note}
      </KzNotConnected>
    );
    return (
      <>
        {bar}
        <KzScreen
          title="Google Analytics"
          subtitle="Website traffic by channel"
          notes={[{ source: 'Google Analytics', text: traffic.note }]}
          views={VIEWS}
          panels={[empty, empty, empty]}
        />
        {drawer}
      </>
    );
  }

  /* ── Figures ─────────────────────────────────────────────────────────── */
  const t = trafficMetrics(traffic, period);
  const users = { ...t.users, label: 'Users' };
  const kpis = [users, t.newUsers, t.sessions, t.avgSession, t.bounce, t.organic];
  const cur = traffic.byKey[month.key];
  const prev = traffic.byKey[compare.key];
  const property = cur ?? prev ?? Object.values(traffic.byKey).find((r): r is Ga4Report => r != null) ?? null;
  const labels = trail.map((m) => m.short);
  const rows = cur ? channelRows(cur, prev) : [];

  const noMonth = (
    <KzNotConnected title={`No GA4 data for ${month.label}`}>
      Google Analytics returned no report for {month.label}. Pick another month, or check the property under Settings.
    </KzNotConnected>
  );

  /* ── Traffic chips ───────────────────────────────────────────────────── */
  const chips: string[] = [];
  const panels: ReactNode[] = [];

  chips.push('Users');
  panels.push(
    <KzLineChart
      label="Users and new users by month"
      labels={labels}
      series={[
        { name: 'Users', values: t.users.series },
        { name: 'New users', values: t.newUsers.series },
      ]}
    />,
  );

  chips.push('Sessions');
  panels.push(
    <KzLineChart
      label="Sessions and pageviews by month"
      labels={labels}
      series={[
        { name: 'Sessions', values: t.sessions.series },
        { name: 'Pageviews', values: t.pageviews.series },
      ]}
    />,
  );

  chips.push('Channels');
  const topChannels = rows.slice(0, 6);
  panels.push(
    topChannels.length ? (
      <KzBarChart
        label={`Sessions by channel, ${month.label} vs ${compare.label}`}
        categories={topChannels.map((r) => r.channel)}
        series={[
          { name: compare.label, values: topChannels.map((r) => r.prev) },
          { name: month.label, values: topChannels.map((r) => r.cur) },
        ]}
      />
    ) : (
      noMonth
    ),
  );

  chips.push('Engagement');
  panels.push(
    <KzLineChart
      label="Average session duration by month"
      labels={labels}
      format={durTick}
      series={[{ name: 'Avg. session duration', values: t.avgSession.series }]}
    />,
  );

  chips.push('Bounce');
  panels.push(
    <KzLineChart
      label="Bounce rate by month"
      labels={labels}
      format={pctTick}
      series={[{ name: 'Bounce rate (lower is better)', values: t.bounce.series, color: KZ_COLORS[1] }]}
    />,
  );

  chips.push('Share');
  const shareTotal = cur?.totals.sessions ?? 0;
  const shareRows = rows
    .filter((r): r is ChannelRow & { cur: number } => r.cur != null && r.cur > 0)
    .map((r) => ({ label: r.channel, value: r.cur, note: shareTotal ? `${((r.cur / shareTotal) * 100).toFixed(1)}%` : '' }));
  panels.push(shareRows.length ? <ShareBars rows={shareRows} /> : noMonth);

  chips.push('Organic trend');
  panels.push(
    <KzLineChart
      label="Organic Search sessions by month"
      labels={labels}
      series={[{ name: 'Organic Search sessions', values: t.organic.series, color: KZ_COLORS[2] }]}
    />,
  );

  /* ── Insight: the month's movements, from the same figures ───────────── */
  const brief = buildBrief([users, t.newUsers, t.sessions, t.pageviews, t.bounce, t.avgSession], period);
  const moved = rows
    .filter((r): r is { channel: string; cur: number; prev: number } => r.cur != null && r.prev != null && r.cur !== r.prev)
    .map((r) => ({ ...r, delta: r.cur - r.prev }))
    .sort((a, b) => b.delta - a.delta);
  const gain = moved[0] && moved[0].delta > 0 ? moved[0] : null;
  const loss = moved.length && moved[moved.length - 1].delta < 0 ? moved[moved.length - 1] : null;
  const channelLine = (r: { channel: string; cur: number; prev: number }) => `${r.channel} ${int(r.prev)} → ${int(r.cur)} sessions`;
  const good = [...(gain ? [channelLine(gain)] : []), ...brief.good].slice(0, 4);
  const watch = [...(loss ? [channelLine(loss)] : []), ...brief.watch].slice(0, 4);
  const lead = rows[0]?.cur != null && shareTotal ? rows[0] : null;
  const insight = lead
    ? `${brief.text} ${lead.channel} was the largest source, with ${(((lead.cur ?? 0) / shareTotal) * 100).toFixed(1)}% of sessions.`
    : brief.text;

  /* ── Top landing pages ───────────────────────────────────────────────── */
  const pagesCard = cur ? (
    <KzCard
      title="Top landing pages"
      sub={`${month.label} · top ${cur.pages.length} by sessions · “—” means the page was outside ${compare.label}’s top 10`}
    >
      {cur.pages.length ? (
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
              {cur.pages.map((page) => {
                const before = prev?.pages.find((p) => p.path === page.path)?.sessions ?? null;
                return (
                  <tr key={page.path}>
                    <td title={page.path}>
                      <a
                        href={`https://${ctx.domain}${page.path.startsWith('/') ? page.path : `/${page.path}`}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: 'inline-block', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}
                      >
                        {page.path}
                      </a>
                    </td>
                    <td className="num">
                      <b>{int(page.sessions)}</b>
                    </td>
                    <td className="num">{int(before)}</td>
                    <td className="num">
                      <KzChange metric={pair(page.path, page.sessions, before)} />
                    </td>
                    <td className="num">{shareTotal ? `${((page.sessions / shareTotal) * 100).toFixed(1)}%` : '—'}</td>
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
  ) : null;

  /* ── Views ───────────────────────────────────────────────────────────── */
  const summary = (
    <>
      <KzKpiStrip metrics={kpis} compareShort={compare.short} />

      <div className="split">
        <KzChipCard
          title="Website traffic"
          sub={`${trail[0].short} – ${month.short} ${month.key.slice(0, 4)} · channels ${month.short} vs ${compare.short}`}
          chips={chips}
          panels={panels}
        />

        <aside className="ins" aria-label="AI insight">
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            AI insight
            <span className="pill amber" style={{ marginLeft: 'auto' }}>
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

      {pagesCard}
    </>
  );

  // Channels GA4 left out of a capped report: the gap between the listed rows
  // and the month's total, so the table still adds up. Only for a report that
  // hit the cap — otherwise the list is complete.
  const other = (report: Ga4Report | null, pick: (r: ChannelRow) => number | null) =>
    report && report.channels.length >= CHANNEL_LIMIT
      ? Math.max(0, report.totals.sessions - rows.reduce((sum, r) => sum + (pick(r) ?? 0), 0))
      : 0;
  const otherCur = other(cur, (r) => r.cur);
  const otherPrev = other(prev, (r) => r.prev);
  const prevTotal = prev?.totals.sessions ?? null;
  const share = (value: number | null) => (value != null && shareTotal ? `${((value / shareTotal) * 100).toFixed(1)}%` : '—');

  const channelTable = (
    <>
      <KzCard
        title="Channel comparison"
        sub={`Sessions by GA4 default channel · ${month.label} vs ${compare.label} · green = favourable`}
      >
        {cur ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th className="num">{month.short} sessions</th>
                  <th className="num">{compare.short} sessions</th>
                  <th className="num">Change</th>
                  <th className="num">Share of {month.short}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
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
                  </tr>
                ))}
                {(otherCur > 0 || otherPrev > 0) && (
                  <tr>
                    <td>
                      <b>Other channels</b>
                    </td>
                    <td className="num">{int(otherCur)}</td>
                    <td className="num">{int(prev ? otherPrev : null)}</td>
                    <td className="num">
                      <KzChange metric={pair('other', otherCur, prev ? otherPrev : null)} />
                    </td>
                    <td className="num">{share(otherCur)}</td>
                  </tr>
                )}
                <tr className="total">
                  <td>
                    <b>Total</b>
                  </td>
                  <td className="num">{int(cur.totals.sessions)}</td>
                  <td className="num">{int(prevTotal)}</td>
                  <td className="num">
                    <KzChange metric={pair('total', cur.totals.sessions, prevTotal)} />
                  </td>
                  <td className="num">{shareTotal ? '100%' : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          noMonth
        )}
      </KzCard>

      {cur && cur.channels.some((c) => c.users != null) && (
        <KzCard
          title="Channel quality"
          sub={`Users, bounce rate and engagement rate by channel · ${month.label} vs ${compare.label} · engagement rate = 100% − bounce rate`}
        >
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th className="num">{month.short} users</th>
                  <th className="num">{compare.short} users</th>
                  <th className="num">{month.short} bounce</th>
                  <th className="num">{month.short} eng. rate</th>
                  <th className="num">{compare.short} eng. rate</th>
                  <th className="num">Change</th>
                </tr>
              </thead>
              <tbody>
                {cur.channels.map((c) => {
                  const before = prev?.channels.find((p) => p.channel === c.channel);
                  const eng = c.bounceRate != null ? 100 - c.bounceRate : null;
                  const engPrev = before?.bounceRate != null ? 100 - before.bounceRate : null;
                  return (
                    <tr key={c.channel}>
                      <td>
                        <b>{c.channel}</b>
                      </td>
                      <td className="num">{int(c.users ?? null)}</td>
                      <td className="num">{int(before?.users ?? null)}</td>
                      <td className="num">{c.bounceRate == null ? '—' : `${c.bounceRate.toFixed(1)}%`}</td>
                      <td className="num">
                        <b>{eng == null ? '—' : `${eng.toFixed(1)}%`}</b>
                      </td>
                      <td className="num">{engPrev == null ? '—' : `${engPrev.toFixed(1)}%`}</td>
                      <td className="num">
                        <KzChange metric={{ ...pair(`eng-${c.channel}`, eng, engPrev), format: 'pct' }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </KzCard>
      )}

      <KzCard title="Site totals" sub={`Every GA4 figure, ${month.label} vs ${compare.label}`}>
        <KzMetricTable
          metrics={[users, t.newUsers, t.sessions, t.pageviews, t.avgSession, t.bounce, t.organic, t.paid, t.direct]}
          curLabel={month.short}
          prevLabel={compare.short}
        />
      </KzCard>
    </>
  );

  /* ── Admin data notes ────────────────────────────────────────────────── */
  const notes: DataNote[] = [];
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
  const gaps = periodMonths(period).filter((m) => !traffic.byKey[m.key]);
  if (gaps.length) {
    notes.push({ source: 'Google Analytics', text: `No report came back for ${gaps.map((m) => m.label).join(', ')}; those months show “—”.` });
  }
  notes.push({
    source: 'Channels',
    text: 'GA4’s default channel grouping, sessions only: per-channel users, engagement and bounce are not fetched, so the channel table compares sessions.',
  });
  if (otherCur > 0 || otherPrev > 0) {
    notes.push({ source: 'Channels', text: `GA4 returned only its top ${CHANNEL_LIMIT} channels; the rest are grouped as “Other channels”.` });
  }
  if (!rows.some((r) => /\bai\b|assistant/i.test(r.channel))) {
    notes.push({
      source: 'Channels',
      text: 'The design’s “AI Assistant” channel is not shown: GA4’s default grouping has no such channel for this property, so AI referrals fall under Referral.',
    });
  }
  notes.push({
    source: 'Engagement',
    text: 'Shown as average session duration. GA4’s engagement rate is not fetched separately; it is 100% minus the bounce rate.',
  });
  notes.push({ source: 'Landing pages', text: 'Top 10 landing pages per month; the comparison column is blank for pages outside the earlier month’s top 10.' });

  // The workbook's Google Analysis layout: channels × the last three months.
  const grid = channelGrid(traffic, period);
  const gridCharts = grid ? KzChannelCharts({ grid }) : null;
  const threeMonths = grid ? (
    <>
      <KzCard
        title="Channels · last three months"
        sub={`Users, sessions, bounce rate and engagement rate by default channel grouping · users coloured against the month before · Total = the site’s unique users`}
      >
        <KzChannelGrid grid={grid} />
        <KzToneLegend />
      </KzCard>
      <KzChipCard
        title="Channels by month"
        sub={`${[...grid.months].reverse().map((m) => m.short).join(' · ')} ${month.key.slice(0, 4)} · top ${Math.min(6, grid.channels.length)} channels`}
        chips={['Users', 'Engagement rate']}
        panels={[gridCharts!.users, gridCharts!.engagement]}
      />
    </>
  ) : (
    noMonth
  );

  return (
    <>
      {bar}
      <KzScreen
        title="Google Analytics"
        subtitle={`Website traffic by channel · ${month.label}`}
        notes={notes}
        views={VIEWS}
        panels={[summary, threeMonths, channelTable]}
      />
      {drawer}
    </>
  );
}
