import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpiStrip, KzMetricTable, KzNotConnected, KzChange } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen } from '@/components/kleza/KzScreen';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { clientPeriod, loadOverview } from '@/lib/kleza/data';
import { fmt, isLive, type Metric } from '@/lib/kleza/metrics';
import { periodQuery, chartLabel } from '@/lib/kleza/period';
import { platformMonths, type PlatformFigures } from '@/lib/kleza/sheets';

export const metadata: Metadata = { title: 'Overview · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

export default async function OverviewPage({ searchParams }: { searchParams?: Search }) {
  const period = await clientPeriod(searchParams);
  const data = await loadOverview(period, null, { partial: true });
  const pack = buildAnalyst(data);
  const { month, compare } = period;
  const byKey = Object.fromEntries(data.metrics.map((m) => [m.key, m])) as Record<string, Metric>;

  /* ── Performance trend chips ─────────────────────────────────────── */
  const chips: string[] = [];
  const panels: React.ReactNode[] = [];

  chips.push('Traffic');
  panels.push(
    data.trend ? (
      <>
        <div className="chart-cap">Website visitors: all of them, those from Google search and those from paid ads</div>
      <KzLineChart
        label="Website visitors: all, from Google search and from paid ads"
        labels={data.trend.labels}
        series={[
          { name: 'All website visitors', values: data.trend.users },
          { name: 'From Google search', values: data.trend.organic },
          { name: 'From paid ads', values: data.trend.paid },
        ]}
      />
      </>
    ) : (
      <KzNotConnected title="Google Analytics is not connected">{data.traffic.note}</KzNotConnected>
    ),
  );

  chips.push('Channels');
  panels.push(
    data.channels.length ? (
      <>
        {/* What the bars count, said above them: website visitors (people), by where they came from. */}
        <div className="chart-cap">Website visitors by channel: where the people who visited the website came from</div>
      <KzBarChart
        label="Website visitors by channel"
        categories={data.channels.slice(0, 5).map((c) => c.channel)}
        series={[
          { name: compare.label, values: data.channels.slice(0, 5).map((c) => c.prev) },
          { name: month.label, values: data.channels.slice(0, 5).map((c) => c.cur) },
        ]}
      />
      </>
    ) : (
      <KzNotConnected title="No channel data">{data.traffic.note || `Google Analytics has no sessions for ${month.label}.`}</KzNotConnected>
    ),
  );

  chips.push('Google Ads');
  panels.push(
    isLive(byKey.clicks) ? (
      <KzLineChart
        label="Google Ads clicks and conversions"
        labels={byKey.clicks.seriesLabels ?? []}
        series={[
          { name: 'Clicks', values: byKey.clicks.series },
          { name: 'Conversions', values: byKey.conversions.series },
        ]}
      />
    ) : (
      <KzNotConnected title="Google Ads is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
        {data.ads.note}
      </KzNotConnected>
    ),
  );

  chips.push('Rankings');
  const runs = data.positions.trend.slice(-8);
  const bands = data.cityBands?.now ? data.cityBands : null;
  const scanDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  panels.push(
    bands?.now ? (
      <>
        {/* The city keywords as counts: how many of the searches find the site, at each month's latest Google check. */}
        <KzBarChart
          label="City searches that find the website"
          categories={['In the top 3', 'On page 1', 'In the first 30']}
          series={[
            ...(bands.before && bands.before.scan !== bands.now.scan
              ? [{ name: `${scanDay(bands.before.scan)} check`, values: [bands.before.top3, bands.before.page1, bands.before.top30] }]
              : []),
            { name: `${scanDay(bands.now.scan)} check`, values: [bands.now.top3, bands.now.page1, bands.now.top30] },
          ]}
        />
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          Out of {bands.now.total} city searches on Google (keyword in each city). Higher is better. Every city is on Local Rankings.
        </p>
      </>
    ) : data.positions.status !== 'live' ? (
      <KzNotConnected title="No rankings yet" action={{ href: '/client/local-rankings', label: 'Open rankings' }}>
        {data.positions.note}
      </KzNotConnected>
    ) : data.positions.summary && runs.length > 1 ? (
      <>
        <KzLineChart
          label="Average Google position by SERP run"
          invert
          labels={runs.map((r) => r.date.slice(5))}
          series={[{ name: 'Average position (lower is better)', values: runs.map((r) => r.averagePosition) }]}
        />
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          {data.positions.summary.improved} improved · {data.positions.summary.declined} declined since the previous run ·{' '}
          {data.positions.summary.tracked} keywords tracked
        </p>
      </>
    ) : (
      <>
        <KzHBars
          rows={[
            { label: 'Top 3', value: data.positions.top3 ?? 0 },
            { label: 'Top 10', value: data.positions.top10 ?? 0 },
          ]}
          unit="keywords"
        />
        <p className="foot-note" style={{ margin: '14px 0 0' }}>
          {byKey.serpTop10
            ? `City searches on page 1 of Google: ${fmt(byKey.serpTop10)}${byKey.serpTop10.prev != null ? ` (${byKey.serpTop10.prevLabel ?? 'before'}: ${byKey.serpTop10.prev})` : ''}`
            : `Average position ${byKey.position ? fmt(byKey.position) : '—'} · ${data.positions.source}`}
        </p>
      </>
    ),
  );

  // Social media last: each platform's month against the comparison, live from Meta first.
  chips.push('Social media');
  const platforms = platformMonths(data.social, data.imported, [month, compare]).filter((p) => p.byKey[month.key] || p.byKey[compare.key]);
  const socialBars = (title: string, pick: (f: PlatformFigures) => number | null) => (
    <div>
      <div className="foot-note" style={{ margin: '0 0 6px', fontWeight: 600 }}>
        {title}
      </div>
      <KzBarChart
        height={200}
        label={`${title} by platform`}
        categories={platforms.map((p) => p.platform)}
        series={[
          { name: compare.label, values: platforms.map((p) => (p.byKey[compare.key] ? pick(p.byKey[compare.key]) : null)) },
          { name: month.label, values: platforms.map((p) => (p.byKey[month.key] ? pick(p.byKey[month.key]) : null)) },
        ]}
      />
    </div>
  );
  panels.push(
    platforms.length ? (
      <>
        {/* One above the other, so every platform's name fits under its bars. */}
        <div style={{ display: 'grid', gap: 16 }}>
          {socialBars('Engagements', (f) => f.engagements)}
          {socialBars('Reach', (f) => f.reach)}
        </div>
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          {[
            data.social.status === 'live' ? 'Facebook and Instagram live from Meta' : null,
            platforms.some((p) => p.platform === 'Facebook' && p.measure === 'Views') ? 'reach is views on Facebook' : null,
            // Meta covers Facebook and Instagram only; any other platform is the imported workbook's.
            (() => {
              const others = platforms.map((p) => p.platform).filter((name) => name !== 'Facebook' && name !== 'Instagram');
              return others.length ? `${others.join(', ')} from the monthly report` : null;
            })(),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </>
    ) : (
      <KzNotConnected title="Social media is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
        {data.social.note || `No Facebook or Instagram figures for ${month.label}.`}
      </KzNotConnected>
    ),
  );

  /* ── Views ───────────────────────────────────────────────────────── */
  const summary = (
    <>
      <KzKpiStrip metrics={data.kpis} compareShort={compare.short} />

      <div className="split">
        <KzChipCard title="Performance trend" sub={chartLabel(period)} chips={chips} panels={panels} />

        <aside className="ins" aria-label={month.months.length > 1 ? 'The period in brief' : 'This month in brief'}>
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            {month.months.length > 1 ? 'The period in brief' : 'This month in brief'}
            <span className="pill amber admin-only" style={{ marginLeft: 'auto' }}>
              Auto draft
            </span>
          </div>
          <p>{data.brief.text}</p>
          <div className="ins-k">Working well</div>
          <ul className="ins-l">
            {data.brief.good.length ? (
              data.brief.good.map((line) => (
                <li key={line}>
                  <span className="dotg" />
                  <span>{line}</span>
                </li>
              ))
            ) : (
              <li>
                <span className="dotb" />
                <span>Nothing improved on {compare.label}.</span>
              </li>
            )}
          </ul>
          <div className="ins-k">Watch</div>
          <ul className="ins-l">
            {data.brief.watch.length ? (
              data.brief.watch.map((line) => (
                <li key={line}>
                  <span className="dotr" />
                  <span>{line}</span>
                </li>
              ))
            ) : (
              <li>
                <span className="dotb" />
                <span>Nothing moved the wrong way.</span>
              </li>
            )}
          </ul>
          <div className="ins-a">
            <KzAskButton answer="summary" />
          </div>
        </aside>
      </div>

      <div className="glance">
        {/* What improved / declined is already the brief's Working well / Watch. */}
        <div className="gl">
          <div className="gl-h" style={{ color: '#1E40AF' }}>
            <span className="dotb" />
            Top channels by visitors
          </div>
          <ul className="ins-l">
            {data.channels.length ? (
              data.channels.slice(0, 4).map((c) => (
                <li key={c.channel}>
                  {c.channel} — {c.cur.toLocaleString('en-US')} visitors
                  {c.prev != null ? ` (was ${c.prev.toLocaleString('en-US')})` : ''}
                </li>
              ))
            ) : (
              <li>No channel data</li>
            )}
          </ul>
        </div>
        <div className="gl">
          <div className="gl-h" style={{ color: '#0F172A' }}>
            <span className="dotb" style={{ background: '#0F172A' }} />
            Recommended next actions
          </div>
          <ul className="ins-l">
            {(pack.answers.next.recs.length ? pack.answers.next.recs : ['Keep the current plan — nothing needs action']).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );

  const rankingBasis =
    data.positions.status !== 'live'
      ? ''
      : data.positions.source === 'SERP Agent'
        ? ' · Google position compares SERP runs, not months'
        : ' · Google position compares Search Console’s last 28 days with the 28 before';
  const allMetrics = (
    <KzCard title="All metrics" sub={`${month.label} vs ${compare.label}${rankingBasis}`}>
      <KzMetricTable metrics={[...data.metrics, ...data.kpis.filter((k) => k.status !== 'live')]} curLabel={month.short} prevLabel={compare.short} />
    </KzCard>
  );

  /* The headline figures from every connected channel, not the first few website rows. */
  const headline = data.kpis.filter(isLive);
  const sources = [...new Set(data.metrics.filter(isLive).map((m) => m.source))];
  const executive = (
    <KzCard
      title={`Executive summary · ${month.label}`}
      sub={`${data.ctx.name} · compared with ${compare.label}`}
      right={
        <div className="actions">
          <a className="btn sm" href={`/client-report?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`} target="_blank" rel="noopener">
            Open printable report
          </a>
          <Link className="btn sm primary admin-only" href={`/workspace/reports?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`}>
            Generate report
          </Link>
        </div>
      }
    >
      <div className="ai-body">
        <p>{data.brief.text}</p>
      </div>
      <div className="q5" style={{ marginTop: 8 }}>
        {headline.map((m) => (
          <div className="q" key={m.key}>
            <div className="q-n">{m.label}</div>
            <div className="q-t">
              {fmt(m)} <KzChange metric={m} />
            </div>
            <div className="foot-note">
              {compare.short}: {m.prev == null ? '—' : fmt({ value: m.prev, format: m.format })} · {m.source}
            </div>
          </div>
        ))}
      </div>
      <div className="grid g3" style={{ marginTop: 16 }}>
        <div className="ai-sec">
          <div className="ai-h" style={{ color: '#15803D' }}>
            Wins
          </div>
          <ul>{(data.brief.good.length ? data.brief.good : [month.months.length > 1 ? 'None in this period' : 'None this month']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div className="ai-sec">
          <div className="ai-h" style={{ color: '#B91C1C' }}>
            Areas of concern
          </div>
          <ul>{(data.brief.watch.length ? data.brief.watch : [month.months.length > 1 ? 'None in this period' : 'None this month']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div className="ai-sec">
          <div className="ai-h">Next steps</div>
          <ul>{(pack.answers.next.recs.length ? pack.answers.next.recs : ['Keep the current plan']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      </div>
      <div className="ai-foot">Drafted automatically from {sources.join(', ') || 'no connected sources'}. Review before sending.</div>
    </KzCard>
  );

  return (
    <>
      <KzClientBar
        clients={data.ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={data.ctx.domain}
        name={data.ctx.name}
        live={data.live}
        month={month}
        compare={compare}
        options={period.options}
      />
      <KzScreen
        title="Overview"
        subtitle={`${month.label} at a glance`}
        notes={data.notes}
        views={['Summary', 'All metrics', 'Executive report']}
        panels={[summary, allMetrics, executive]}
      />
      <KzAnalystDrawer tab="Overview" pack={pack} query={`client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`} />
    </>
  );
}
