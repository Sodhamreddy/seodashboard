import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzMetricTable, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KZ_COLORS, KzBarChart, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { KzAdsMonthChart, KzCampaignMonths } from '@/components/kleza/KzSheets';
import { adsMetrics, buildBrief, clientPeriod, loadAds, loadClientContext, periodMonths, warmOtherClients } from '@/lib/kleza/data';
import { adsImportMetrics, provenance, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { formatValue, type Metric } from '@/lib/kleza/metrics';
import { listLabel, periodQuery, spanLabel } from '@/lib/kleza/period';
import { withRanges } from '@/lib/kleza/ranges';
import { adsSource, campaignMonth, campaignMonths as campaignMonthTables, type CampaignLine } from '@/lib/kleza/sheets';
import type { AdsReport } from '@/lib/providers/ads';
import { CampaignTable, type CampaignMonth } from './CampaignTable';

export const metadata: Metadata = { title: 'Google Ads · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

/** The middle view lays out the trend's months: the last three, or every month of a range. */
const viewsFor = (month: { months: string[] }) => ['Summary', month.months.length > 1 ? 'By month' : 'Last 3 months', 'Live detail'];

const int = (value: number | null) => formatValue(value, 'int');
const money = (value: number | null) => formatValue(value, 'money2');
/** Axis ticks and bar labels: cents below $100 (CPC), whole dollars above (spend). */
const moneyTick = (value: number) =>
  value >= 100 ? `$${Math.round(value).toLocaleString('en-US')}` : `$${value.toFixed(2)}`;
const pctTick = (value: number) => `${Number(value.toFixed(2))}%`;

/** Horizontal bars with a muted second figure, as the canvas's campaign chart. */
function SpendBars({ rows }: { rows: { label: string; value: number; note: string }[] }) {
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
            {money(row.value)} <span className="muted">{row.note}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

const conv = (value: number | null) => `${formatValue(value ?? 0, 'dec')} conv.`;

export default async function GoogleAdsPage({ searchParams }: { searchParams?: Search }) {
  const period = await clientPeriod(searchParams);
  const { month, compare, trail } = period;
  const ctx = await loadClientContext();
  warmOtherClients(ctx, period);
  const months = periodMonths(period);
  const [ads, imported] = await Promise.all([loadAds(ctx.domain, months), loadImported(ctx.domain).then((view) => withRanges(view, period))]);
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  // The workbook's Google Ads tab for a month it covers (what the client was sent), else Google Ads live.
  const source = adsSource(ads, imported, month);
  const fromWorkbook = source === 'workbook';
  const hasWorkbookAds = Object.values(imported.ads).some((rows) => rows.length);

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={source != null}
      month={month}
      compare={compare}
      options={period.options}
    />
  );
  const drawer = <KzAnalystDrawer tab="Google Ads" query={query} />;

  const noMonth = (
    <KzNotConnected title={`No Google Ads data for ${month.label}`}>
      Google Ads returned no live report for {month.label}
      {hasWorkbookAds ? ', and no imported workbook covers it' : ''}. Pick another month, or check the account under Settings.
    </KzNotConnected>
  );
  const notConnected = (
    <KzNotConnected title="Google Ads is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
      {ads.note}
      {hasWorkbookAds ? '' : ' Or import the month’s workbook under Data Import.'}
    </KzNotConnected>
  );

  /* ── Neither the workbook nor Google Ads has the month ───────────────── */
  if (!source) {
    const empty = ads.status !== 'live' && !hasWorkbookAds ? notConnected : noMonth;
    return (
      <>
        {bar}
        <KzScreen
          title="Google Ads"
          subtitle="Paid campaigns"
          notes={[{ source: 'Google Ads', text: ads.note || `No figures for ${month.label}.` }]}
          views={viewsFor(month)}
          panels={[empty, empty, ads.status === 'live' ? noMonth : notConnected]}
        />
        {drawer}
      </>
    );
  }

  /* ── Figures: the month's source, as the client sees them ─────────────── */
  const a = fromWorkbook ? adsImportMetrics(imported, period) : adsMetrics(ads, period);
  const clicks = { ...a.clicks, label: 'Clicks' };
  const impressions = { ...a.impressions, label: 'Impressions' };
  const ctr = { ...a.ctr, label: 'CTR' };
  const cpc = { ...a.cpc, label: fromWorkbook ? 'Avg. cost' : 'Avg. CPC' };
  const spend = { ...a.spend, label: fromWorkbook ? 'Cost' : 'Spend' };
  const conversions = { ...a.conversions, label: 'Conversions' };
  const cpa = { ...a.cpa, label: 'Cost / conv.' };
  const calls = { ...a.calls, label: 'Phone calls' };
  const headline = [clicks, impressions, ctr, cpc, spend, conversions, cpa, calls];

  const tables = campaignMonthTables(ads, imported, period);
  // A range's campaigns are its months added up (workbook) or read over the range (live).
  const table = tables.find((t) => t.month.key === month.key) ?? (source && month.months.length > 1 ? campaignMonth(ads, imported, month, source) : null);
  const campaigns: CampaignLine[] = table ? [...table.campaigns].sort((x, y) => (y.cost ?? 0) - (x.cost ?? 0)) : [];
  const file = imported.from.ads?.[month.key];
  const sourceLine = fromWorkbook ? `As sent to the client · ${file?.file ?? 'imported workbook'}` : `${ads.provider} · live`;
  const totalLine = fromWorkbook
    ? 'Total: impressions, clicks, views, cost, conversions and phone calls added up; CTR and avg. cost averaged across the campaigns, as the workbook works them out.'
    : 'Total: the campaigns that ran, added up; CTR = clicks ÷ impressions and avg. cost = cost ÷ clicks. Budget and bid strategy are each campaign’s current settings.';
  const labels = trail.map((m) => m.short);

  /* ── Trend chips ─────────────────────────────────────────────────────── */
  const chips: string[] = [];
  const panels: ReactNode[] = [];
  const line = (name: string, metric: Metric, format?: (value: number) => string, color?: string) => (
    <KzLineChart label={`${name} by month`} labels={labels} format={format} series={[{ name, values: metric.series, color }]} />
  );
  chips.push('Clicks');
  panels.push(line('Clicks', clicks));
  chips.push('Impressions');
  panels.push(line('Impressions', impressions));
  chips.push('CTR');
  panels.push(line('CTR', ctr, pctTick));
  chips.push(fromWorkbook ? 'Avg. cost' : 'CPC');
  panels.push(line(`${cpc.label} (lower is better)`, cpc, moneyTick, KZ_COLORS[1]));
  chips.push(spend.label);
  panels.push(<KzBarChart label={`${spend.label} by month`} categories={labels} format={moneyTick} series={[{ name: spend.label, values: spend.series }]} />);
  chips.push('Conversions');
  panels.push(line('Conversions', conversions, undefined, KZ_COLORS[2]));
  chips.push('By campaign');
  const spent = campaigns.filter((c) => (c.cost ?? 0) > 0);
  panels.push(
    spent.length ? (
      <>
        <SpendBars rows={spent.slice(0, 8).map((c) => ({ label: c.name, value: c.cost ?? 0, note: conv(c.conversions) }))} />
        <p className="foot-note" style={{ margin: '14px 0 0' }}>
          {spend.label} by campaign in {month.label}
          {spent.length > 8 ? ` · top 8 of ${spent.length}` : ''}
        </p>
      </>
    ) : (
      <KzNotConnected title={`No spend in ${month.label}`}>No campaign recorded any cost in {month.label}.</KzNotConnected>
    ),
  );

  /* ── Insight: the month's movements and campaigns, from the same figures ─ */
  const brief = buildBrief(headline, period);
  const best = campaigns
    .filter((c) => (c.conversions ?? 0) > 0 && c.cost != null)
    .sort((x, y) => x.cost! / x.conversions! - y.cost! / y.conversions!)[0];
  const wasted = campaigns.filter((c) => (c.cost ?? 0) > 0 && !c.conversions && c.type !== 'Video').slice(0, 2);
  const good = [
    ...(best ? [`${best.name}: ${formatValue(best.conversions, 'dec')} ${best.conversions === 1 ? 'conversion' : 'conversions'} at ${money(best.cost! / best.conversions!)} each`] : []),
    ...brief.good,
  ].slice(0, 4);
  const watch = [...wasted.map((c) => `${c.name}: ${money(c.cost)} spent, 0 conversions`), ...brief.watch].slice(0, 4);

  /* ── Summary: trend and insight, then the month's campaign table ─────── */
  const summary = (
    <>
      <div className="split">
        <KzChipCard title="Trend" sub={spanLabel(trail)} chips={chips} panels={panels} />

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
          <p>{brief.text}</p>
          <div className="ins-k">Working well</div>
          <ul className="ins-l">
            {(good.length ? good : [`Nothing improved on ${compare.label}.`]).map((text) => (
              <li key={text}>
                <span className={good.length ? 'dotg' : 'dotb'} />
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <div className="ins-k">Watch</div>
          <ul className="ins-l">
            {(watch.length ? watch : ['Nothing moved the wrong way.']).map((text) => (
              <li key={text}>
                <span className={watch.length ? 'dotr' : 'dotb'} />
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <div className="ins-a">
            <KzAskButton answer="ads" />
          </div>
        </aside>
      </div>

      <KzCard title="Campaigns" sub={sourceLine}>
        {table ? <KzCampaignMonths tables={[table]} /> : noMonth}
        <p className="foot-note" style={{ margin: '6px 0 0' }}>
          {totalLine}
        </p>
      </KzCard>

    </>
  );

  /* ── Last 3 months: the workbook's monthly tables ────────────────────── */
  const threeMonths = tables.length ? (
    <>
      <KzCard title="Clicks, conversions and calls by month" sub={listLabel([...tables].reverse().map((t) => t.month))}>
        <KzAdsMonthChart tables={tables} />
      </KzCard>
      <KzCard title={month.months.length > 1 ? 'Campaigns · month by month' : 'Campaigns · last three months'} sub={sourceLine}>
        <KzCampaignMonths tables={tables} />
        <p className="foot-note" style={{ margin: '6px 0 0' }}>
          {totalLine}
        </p>
      </KzCard>
      <KzCard title={`${month.label} vs ${compare.label}`} sub={fromWorkbook ? 'The Total: Campaigns rows' : 'Google Ads live'}>
        <KzMetricTable metrics={headline} curLabel={month.short} prevLabel={compare.short} />
      </KzCard>
    </>
  ) : (
    noMonth
  );

  /* ── Live detail: the account as Google Ads reports it now ───────────── */
  const live = ads.status === 'live' ? ads.byKey[month.key] : null;
  const detailNote = fromWorkbook ? ' · live Google Ads, not the workbook figures the client was sent' : '';
  // Every loaded month with a live report, newest first, for the table's month picker.
  const liveMonths: CampaignMonth[] =
    ads.status === 'live'
      ? [...months].reverse().flatMap((m) => {
          const report = ads.byKey[m.key];
          if (!report) return [];
          return [
            {
              key: m.key,
              label: m.months.length > 1 ? m.label : `${m.short} ${m.key.slice(0, 4)}`,
              campaigns: report.campaigns.map((c) => ({
                id: c.id,
                name: c.name,
                channel: c.channel,
                status: c.status,
                dailyBudget: c.dailyBudget,
                impressions: c.impressions,
                clicks: c.clicks,
                ctr: c.ctr,
                cpc: c.cpc,
                spend: c.spend,
                conversions: c.conversions,
                bidStrategy: c.bidStrategy,
                budgetPeriod: c.budgetPeriod,
                phoneCalls: c.phoneCalls,
                videoViews: c.videoViews,
              })),
            },
          ];
        })
      : [];
  const terms = live?.searchTerms ?? [];
  let detail: ReactNode;
  if (ads.status !== 'live') {
    detail = notConnected;
  } else if (!liveMonths.length) {
    detail = noMonth;
  } else {
    detail = (
      <>
        <KzCard title="Campaigns" sub={`Google Ads live · status and budget are each campaign’s current settings${detailNote}`}>
          <CampaignTable key={month.key} months={liveMonths} initial={live ? month.key : liveMonths[0].key} />
        </KzCard>
        {live && (
          <KzCard title="Top search terms" sub={`${month.label} · by cost · Search campaigns only${detailNote}`}>
            {terms.length ? (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Search term</th>
                      <th className="num">Clicks</th>
                      <th className="num">Cost</th>
                      <th className="num">Avg. CPC</th>
                      <th className="num">Conv.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {terms.map((term) => (
                      <tr key={term.term}>
                        <td>{term.term}</td>
                        <td className="num">{int(term.clicks)}</td>
                        <td className="num">{money(term.cost)}</td>
                        <td className="num">{term.clicks > 0 ? money(term.cost / term.clicks) : '—'}</td>
                        <td className="num">{formatValue(term.conversions, 'dec')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="foot-note">Google Ads reported no search terms for {month.label}.</p>
            )}
          </KzCard>
        )}
      </>
    );
  }

  /* ── Admin data notes ────────────────────────────────────────────────── */
  const notes: DataNote[] = [];
  if (fromWorkbook) {
    notes.push({
      source: 'Source',
      text: `${month.label} is shown as the imported workbook’s Google Ads tab records it (${provenance(file)}) — the figures the client was sent. The live account is under Live detail.`,
    });
    // What the import flagged on that tab (a total that averages rates, a status in the bid strategy column).
    notes.push(...workbookChecks(imported, 'ads', month.key));
  } else {
    if (hasWorkbookAds) {
      notes.push({ source: 'Source', text: `No workbook covers ${month.label}, so it is Google Ads live. Import that month’s workbook under Data Import to show the client’s figures.` });
    }
    notes.push({
      source: 'Campaigns',
      text: 'Status (paused/enabled) and daily budget are today’s settings, not the month’s. Campaigns with no activity in a month are not listed.',
    });
    notes.push({ source: 'Cost / conv.', text: 'Spend divided by conversions; blank for a month with no conversions.' });
  }
  const account = ads.status === 'live' ? (live ?? Object.values(ads.byKey).find((r): r is AdsReport => r != null) ?? null) : null;
  if (account) notes.push({ source: 'Google Ads account', text: `Customer ${account.customerId} via ${ads.provider}.` });
  else if (ads.status !== 'live') notes.push({ source: 'Google Ads', text: ads.note });
  const gaps = trail.filter((m) => !tables.some((t) => t.month.key === m.key));
  if (gaps.length) {
    notes.push({
      source: fromWorkbook ? 'Workbook' : 'Google Ads',
      text: `No ${fromWorkbook ? 'workbook figures' : 'live report'} for ${gaps.map((m) => m.label).join(', ')}; ${gaps.length === 1 ? 'that month is' : 'those months are'} left out of the three-month view.`,
    });
  }
  if (ads.status === 'live') notes.push({ source: 'Search terms', text: 'Live detail: top 25 by cost from the search terms report; Performance Max terms are not included.' });

  return (
    <>
      {bar}
      <KzScreen
        title="Google Ads"
        subtitle={`Paid campaigns · ${month.label}`}
        notes={notes}
        views={viewsFor(month)}
        panels={[summary, threeMonths, detail]}
      />
      {drawer}
    </>
  );
}
