import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzFor, KzNotConnected, KzPartial } from '@/components/kleza/KzBlocks';
import { KzLineChart, KzMonthBars } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen } from '@/components/kleza/KzScreen';
import { buildBrief, clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { fromNote, importGap, monthKeys, workbookChecks, yelpMetrics } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { lastMonthOf, monthOf, periodQuery, chartLabel } from '@/lib/kleza/period';
import { withRanges } from '@/lib/kleza/ranges';
import { KzCallLog, KzYelpTable } from '@/components/kleza/KzSheets';

export const metadata: Metadata = { title: 'Yelp Ads · Kleza Reports' };
export const dynamic = 'force-dynamic';

/**
 * Yelp Ads: leads, calls, clicks, impressions, cost per click and call length
 * from the monthly workbook's Yelp Ads tab or from figures entered on Data
 * Import (Yelp has no reporting API the app can call), month against month,
 * with Yelp's call log. Without either, nothing is shown — no sample figures
 * under a client's name.
 */
export default async function YelpPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = await clientPeriod(searchParams);
  const { month, compare } = period;
  const ctx = await loadClientContext();
  // A range missing months is shown from the months on record, labelled so (lib/kleza/ranges.ts).
  const imported = withRanges(await loadImported(ctx.domain), period, { partial: ['yelp', 'yelpCalls'] });
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  const upTo = lastMonthOf(month);
  const enterHref = `/admin/import?client=${encodeURIComponent(ctx.domain)}&view=yelp&month=${upTo}`;
  // Data Import's Workbook view: the month's Excel workbook fills its Yelp Ads tab.
  const importHref = `/admin/import?client=${encodeURIComponent(ctx.domain)}&month=${upTo}`;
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
              title={any ? `No Yelp figures for ${month.label}` : 'No Yelp figures yet'}
              action={{ href: enterHref, label: 'Enter figures' }}
              more={[{ href: importHref, label: 'Import workbook' }]}
            >
              {any
                ? importGap('Yelp Ads', imported.yelp, month)
                : `Yelp has no reporting API this app can call. Enter ${ctx.name}’s monthly Yelp figures by hand, or import them from a CSV or the monthly workbook, and this screen shows leads, calls, clicks, impressions, cost per click and call length, month by month. Until then nothing is shown — no sample figures appear under a client’s name.`}
            </KzNotConnected>,
          ]}
        />
        <KzAnalystDrawer tab="Yelp Ads" query={query} />
      </>
    );
  }

  const y = yelpMetrics(imported, period);
  // The tab's own columns only: cost per lead is not in it.
  const brief = buildBrief([y.leads, y.calls, y.clicks, y.impressions, y.cpc, y.avgCall], period);
  const trail = period.trail;
  const labels = trail.map((t) => t.short);
  const at = (pick: (r: NonNullable<typeof cur>) => number | null) => trail.map((t) => (imported.yelp[t.key] ? pick(imported.yelp[t.key]) : null));

  const summary = (
    <>
      <KzPartial partial={imported.from.yelp?.[month.key]?.partial} compare={compare.label} />
      <div className="split">
        <KzChipCard
          title="Trend"
          sub={chartLabel(period)}
          chips={['Leads & calls', 'Clicks', 'Impressions', 'CPC']}
          panels={[
            <KzLineChart key="l" label="Yelp leads and calls" labels={labels} series={[{ name: 'Leads', values: at((r) => r.leads) }, { name: 'Calls', values: at((r) => r.calls) }]} />,
            <KzMonthBars key="c" label="Yelp ad clicks" labels={labels} series={[{ name: 'Clicks', values: at((r) => r.clicks) }]} />,
            <KzMonthBars key="i" label="Yelp impressions" labels={labels} series={[{ name: 'Impressions', values: at((r) => r.impressions) }]} />,
            <KzLineChart
              key="p"
              label="Yelp average cost per click"
              labels={labels}
              format={(v) => `$${v.toFixed(2)}`}
              series={[{ name: 'Cost per click', values: at((r) => r.cpc) }]}
            />,
          ]}
        />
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
          <p>{brief.text}</p>
          {brief.good.length > 0 && (
            <>
              <div className="ins-k">Working well</div>
              <ul className="ins-l">
                {brief.good.map((line) => (
                  <li key={line}>
                    <span className="dotg" />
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
                    <span className="dotr" />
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

      <KzCard title="Monthly report table" sub={<>Every month on record up to this one<KzFor admin=", laid out as in the workbook’s Yelp Ad Report tab" /> · green/red against the month before</>}>
        <KzYelpTable
          rows={monthKeys(imported.yelp)
            .filter((key) => key <= upTo)
            .sort()
            .slice(-6)
            .map((key) => ({ month: monthOf(key), y: imported.yelp[key] }))}
        />
      </KzCard>
    </>
  );

  const logMonths = monthKeys(imported.yelpCalls)
    .filter((key) => key <= upTo)
    .sort()
    .reverse();
  const calls = logMonths.length ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {logMonths.map((key) => (
        <section key={key} className="card">
          <KzCallLog month={monthOf(key)} calls={imported.yelpCalls[key]} />
        </section>
      ))}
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
          {
            source: 'Yelp Ads',
            text: `${fromNote(imported.from.yelp?.[month.key])}.`,
          },
          { source: 'Calls', text: 'Phone numbers arrive masked from Yelp and are shown as recorded.' },
          ...workbookChecks(imported, 'yelp', month.key),
        ]}
        views={['Summary', 'Calls received']}
        panels={[summary, calls]}
        actions={
          <span className="admin-only" style={{ display: 'inline-flex', gap: 8 }}>
            <Link className="btn sm" href={enterHref}>
              Edit figures
            </Link>
            <Link className="btn sm" href={importHref}>
              Import workbook
            </Link>
          </span>
        }
      />
      <KzAnalystDrawer tab="Yelp Ads" query={query} />
    </>
  );
}
