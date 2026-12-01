import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpiStrip, KzMetricTable, KzNotConnected, KzChange } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen } from '@/components/kleza/KzScreen';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { loadOverview } from '@/lib/kleza/data';
import { fmt, isLive, type Metric } from '@/lib/kleza/metrics';
import { periodQuery, resolvePeriod } from '@/lib/kleza/period';

export const metadata: Metadata = { title: 'Overview · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

export default async function OverviewPage({ searchParams }: { searchParams?: Search }) {
  const period = resolvePeriod(searchParams);
  const data = await loadOverview(period);
  const pack = buildAnalyst(data);
  const { month, compare } = period;
  const byKey = Object.fromEntries(data.metrics.map((m) => [m.key, m])) as Record<string, Metric>;

  /* ── Performance trend chips ─────────────────────────────────────── */
  const chips: string[] = [];
  const panels: React.ReactNode[] = [];

  chips.push('Traffic');
  panels.push(
    data.trend ? (
      <KzLineChart
        label="Organic vs paid sessions"
        labels={data.trend.labels}
        series={[
          { name: 'Organic Search sessions', values: data.trend.organic },
          { name: 'Paid sessions', values: data.trend.paid },
        ]}
      />
    ) : (
      <KzNotConnected title="Google Analytics is not connected">{data.traffic.note}</KzNotConnected>
    ),
  );

  chips.push('Channels');
  panels.push(
    data.channels.length ? (
      <KzBarChart
        label="Sessions by channel"
        categories={data.channels.slice(0, 5).map((c) => c.channel)}
        series={[
          { name: compare.label, values: data.channels.slice(0, 5).map((c) => c.prev) },
          { name: month.label, values: data.channels.slice(0, 5).map((c) => c.cur) },
        ]}
      />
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
  panels.push(
    data.positions.status !== 'live' ? (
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
          Average position {fmt(byKey.position)} · {data.positions.source}
        </p>
      </>
    ),
  );

  /* ── Views ───────────────────────────────────────────────────────── */
  const summary = (
    <>
      <KzKpiStrip metrics={data.kpis} compareShort={compare.short} />

      <div className="split">
        <KzChipCard title="Performance trend" sub={`${period.trail[0].short} – ${month.short} ${month.key.slice(0, 4)}`} chips={chips} panels={panels} />

        <aside className="ins" aria-label="This month in brief">
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            This month in brief
            <span className="pill amber" style={{ marginLeft: 'auto' }}>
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
        <div className="gl">
          <div className="gl-h" style={{ color: '#166534' }}>
            <span className="dotg" />
            What improved
          </div>
          <ul className="ins-l">
            {(data.brief.good.length ? data.brief.good : ['Nothing improved this month']).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className="gl">
          <div className="gl-h" style={{ color: '#991B1B' }}>
            <span className="dotr" />
            What declined
          </div>
          <ul className="ins-l">
            {(data.brief.watch.length ? data.brief.watch : ['Nothing declined this month']).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className="gl">
          <div className="gl-h" style={{ color: '#1E40AF' }}>
            <span className="dotb" />
            Best-performing channels
          </div>
          <ul className="ins-l">
            {data.channels.length ? (
              data.channels.slice(0, 4).map((c) => (
                <li key={c.channel}>
                  {c.channel} — {c.cur.toLocaleString('en-US')} sessions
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

  const allMetrics = (
    <KzCard title="All metrics" sub={`${month.label} vs ${compare.label} · rankings compare SERP runs, not months`}>
      <KzMetricTable metrics={[...data.metrics, ...data.kpis.filter((k) => k.status !== 'live')]} curLabel={month.short} prevLabel={compare.short} />
    </KzCard>
  );

  const live = data.metrics.filter(isLive);
  const executive = (
    <KzCard
      title={`Executive summary · ${month.label}`}
      sub={`${data.ctx.name} · compared with ${compare.label}`}
      right={
        <div className="actions">
          <a className="btn sm" href={`/client-report?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`} target="_blank" rel="noopener">
            Open printable report
          </a>
          <Link className="btn sm primary" href={`/workspace/reports?client=${encodeURIComponent(data.ctx.domain)}&${periodQuery(period)}`}>
            Generate report
          </Link>
        </div>
      }
    >
      <div className="ai-body">
        <p>{data.brief.text}</p>
      </div>
      <div className="q5" style={{ marginTop: 8 }}>
        {live.slice(0, 5).map((m) => (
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
          <ul>{(data.brief.good.length ? data.brief.good : ['None this month']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div className="ai-sec">
          <div className="ai-h" style={{ color: '#B91C1C' }}>
            Areas of concern
          </div>
          <ul>{(data.brief.watch.length ? data.brief.watch : ['None this month']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div className="ai-sec">
          <div className="ai-h">Next steps</div>
          <ul>{(pack.answers.next.recs.length ? pack.answers.next.recs : ['Keep the current plan']).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      </div>
      <div className="ai-foot">Drafted automatically from {[data.traffic.status === 'live' && 'GA4', data.ads.status === 'live' && 'Google Ads', data.positions.status === 'live' && data.positions.source].filter(Boolean).join(', ') || 'no connected sources'}. Review before sending.</div>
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
