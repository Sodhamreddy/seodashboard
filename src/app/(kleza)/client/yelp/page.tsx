import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpiStrip, KzMetricTable, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen } from '@/components/kleza/KzScreen';
import { buildBrief, loadClientContext } from '@/lib/kleza/data';
import { importGap, provenance, yelpMetrics } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { formatValue } from '@/lib/kleza/metrics';
import { monthOf, periodQuery, resolvePeriod } from '@/lib/kleza/period';

export const metadata: Metadata = { title: 'Yelp Ads · Kleza Reports' };
export const dynamic = 'force-dynamic';

const dur = (s: number | null) => formatValue(s, 'dur');
const callTime = (at: string) => {
  const [date, time] = at.split(' ');
  const d = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  if (!time) return d;
  const [h, m] = time.split(':').map(Number);
  return `${d}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * Yelp Ads: leads, calls, clicks, impressions, cost per click and call length
 * from the monthly workbook's Yelp Ads tab (Yelp has no reporting API the app
 * can call), month against month, with Yelp's call log. Without an import,
 * nothing is shown — no sample figures under a client's name.
 */
export default async function YelpPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = resolvePeriod(searchParams);
  const { month, compare } = period;
  const ctx = await loadClientContext();
  const imported = await loadImported(ctx.domain);
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  const importHref = `/admin/import?client=${encodeURIComponent(ctx.domain)}`;
  const cur = imported.yelp[month.key];

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={Boolean(cur)}
      month={month}
      compare={compare}
      options={period.options}
    />
  );

  if (!cur) {
    const any = Object.keys(imported.yelp).length > 0;
    return (
      <>
        {bar}
        <KzScreen
          title="Yelp Ads"
          subtitle={`${month.label} vs ${compare.label}`}
          notes={[{ source: 'Yelp Ads', text: importGap('Yelp Ads', imported.yelp, month) }]}
          panels={[
            <KzNotConnected
              key="nc"
              title={any ? `No Yelp figures for ${month.label}` : 'Yelp Ads is not connected yet'}
              action={{ href: importHref, label: any ? 'Open Data Import' : 'Import a workbook' }}
            >
              {any
                ? importGap('Yelp Ads', imported.yelp, month)
                : `Yelp has no reporting API this app can call. Import ${ctx.name}’s monthly workbook (its Yelp Ads tab) and this screen shows leads, calls, clicks, impressions, cost per click and call length, month by month. Until then nothing is shown — no sample figures appear under a client’s name.`}
            </KzNotConnected>,
          ]}
        />
        <KzAnalystDrawer tab="Yelp Ads" query={query} />
      </>
    );
  }

  const y = yelpMetrics(imported, period);
  const kpis = [y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.spend, y.avgCall, y.cpl];
  const brief = buildBrief([y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.avgCall, y.cpl], period);
  const trail = period.trail;
  const labels = trail.map((t) => t.short);
  const at = (pick: (r: NonNullable<typeof cur>) => number | null) => trail.map((t) => (imported.yelp[t.key] ? pick(imported.yelp[t.key]) : null));

  const summary = (
    <>
      <KzKpiStrip metrics={kpis} compareShort={compare.short} />
      <div className="split">
        <KzChipCard
          title="Trend"
          sub={`${trail[0].short} – ${month.short} ${month.key.slice(0, 4)}`}
          chips={['Leads & calls', 'Clicks', 'Impressions', 'CPC']}
          panels={[
            <KzLineChart key="l" label="Yelp leads and calls" labels={labels} series={[{ name: 'Leads', values: at((r) => r.leads) }, { name: 'Calls', values: at((r) => r.calls) }]} />,
            <KzBarChart key="c" label="Yelp ad clicks" categories={labels} series={[{ name: 'Clicks', values: at((r) => r.clicks) }]} />,
            <KzBarChart key="i" label="Yelp impressions" categories={labels} series={[{ name: 'Impressions', values: at((r) => r.impressions) }]} />,
            <KzLineChart
              key="p"
              label="Yelp average cost per click"
              labels={labels}
              format={(v) => `$${v.toFixed(2)}`}
              series={[{ name: 'Avg. CPC', values: at((r) => r.cpc) }]}
            />,
          ]}
        />
        <aside className="ins" aria-label="This month on Yelp">
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            This month on Yelp
            <span className="pill amber" style={{ marginLeft: 'auto' }}>
              Auto draft
            </span>
          </div>
          <p>{brief.text}</p>
          {brief.good.length > 0 && (
            <>
              <div className="ins-k">Working well</div>
              <ul className="ins-l">
                {brief.good.map((line) => (
                  <li key={line}>
                    <span className="dotb" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {brief.watch.length > 0 && (
            <>
              <div className="ins-k">Watch</div>
              <ul className="ins-l">
                {brief.watch.map((line) => (
                  <li key={line}>
                    <span className="dotb" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="ins-a">
            <KzAskButton />
          </div>
        </aside>
      </div>
      <KzCard title={`${month.label} vs ${compare.label}`} sub="Yelp Ads · as recorded; average call length from Yelp’s call log">
        <KzMetricTable metrics={kpis} curLabel={month.short} prevLabel={compare.short} />
      </KzCard>
    </>
  );

  const logMonths = Object.keys(imported.yelpCalls)
    .filter((key) => key <= month.key)
    .sort()
    .reverse();
  const calls = logMonths.length ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {logMonths.map((key) => {
        const log = imported.yelpCalls[key];
        const timed = log.filter((c) => c.seconds != null);
        const avg = timed.length ? timed.reduce((s, c) => s + c.seconds!, 0) / timed.length : null;
        return (
          <KzCard key={key} title={`${monthOf(key).label}`} sub={`${log.length} call${log.length === 1 ? '' : 's'} · average ${dur(avg)}`}>
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 0 }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Phone</th>
                    <th className="num">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {log.map((call, i) => (
                    <tr key={`${call.at}-${i}`}>
                      <td>{callTime(call.at)}</td>
                      <td>{call.phone}</td>
                      <td className="num">{dur(call.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </KzCard>
        );
      })}
    </div>
  ) : (
    <KzNotConnected title="No call log imported">The workbook’s Yelp Ads tab has no “Calls Received” list up to {month.label}.</KzNotConnected>
  );

  return (
    <>
      {bar}
      <KzScreen
        title="Yelp Ads"
        subtitle={`${ctx.name} · leads, calls and clicks from Yelp`}
        notes={[
          { source: 'Yelp Ads', text: `Imported from ${provenance(imported.from.yelp?.[month.key])}.` },
          { source: 'Calls', text: 'Phone numbers arrive masked from Yelp and are shown as recorded.' },
        ]}
        views={['Summary', 'Calls received']}
        panels={[summary, calls]}
        actions={
          <Link className="btn sm" href={importHref}>
            Data Import
          </Link>
        }
      />
      <KzAnalystDrawer tab="Yelp Ads" query={query} />
    </>
  );
}
