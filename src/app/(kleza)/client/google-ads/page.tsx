import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpiStrip, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KZ_COLORS, KzBarChart, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { adsMetrics, buildBrief, loadAds, loadClientContext, periodMonths, warmOtherClients, type AdsByMonth } from '@/lib/kleza/data';
import { formatValue, type Metric } from '@/lib/kleza/metrics';
import { periodQuery, resolvePeriod, type Month, type Period } from '@/lib/kleza/period';
import type { AdsReport } from '@/lib/providers/ads';
import { campaignMonths as campaignMonthTables } from '@/lib/kleza/sheets';
import { KzAdsMonthChart, KzCampaignMonths } from '@/components/kleza/KzSheets';
import { CampaignTable, type CampaignMonth } from './CampaignTable';

export const metadata: Metadata = { title: 'Google Ads · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

const VIEWS = ['Summary', 'Campaigns', 'Last 3 months'];

const int = (value: number | null) => formatValue(value, 'int');
const money = (value: number | null) => formatValue(value, 'money2');
/** Axis ticks and bar labels: cents below $100 (CPC), whole dollars above (spend). */
const moneyTick = (value: number) =>
  value >= 100 ? `$${Math.round(value).toLocaleString('en-US')}` : `$${value.toFixed(2)}`;
const pctTick = (value: number) => `${Number(value.toFixed(2))}%`;

/**
 * Cost per conversion, only where there were conversions. The report's own
 * `summary.cpa` divides by max(1, conversions), which turns a month with no
 * conversions into "cost per conversion = all of the spend".
 */
function costPerConversion(ads: AdsByMonth, period: Period, base: Metric): Metric {
  const label = 'Cost / conv.';
  if (base.status !== 'live') return { ...base, label };
  const at = (month: Month) => {
    const report = ads.byKey[month.key];
    return report && report.summary.conversions > 0 ? report.summary.spend / report.summary.conversions : null;
  };
  return { ...base, label, value: at(period.month), prev: at(period.compare), series: period.trail.map(at) };
}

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

const conv = (value: number) => `${formatValue(value, 'dec')} conv.`;

export default async function GoogleAdsPage({ searchParams }: { searchParams?: Search }) {
  const period = resolvePeriod(searchParams);
  const { month, compare, trail } = period;
  const ctx = await loadClientContext();
  warmOtherClients(ctx, period);
  const months = periodMonths(period);
  const ads = await loadAds(ctx.domain, months);
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={ads.status === 'live'}
      month={month}
      compare={compare}
      options={period.options}
    />
  );
  const drawer = <KzAnalystDrawer tab="Google Ads" query={query} />;

  /* ── Not connected: the header, and the fix instead of numbers ───────── */
  if (ads.status !== 'live') {
    const empty = (
      <KzNotConnected title="Google Ads is not connected" action={{ href: '/settings', label: 'Open Settings' }}>
        {ads.note}
      </KzNotConnected>
    );
    return (
      <>
        {bar}
        <KzScreen
          title="Google Ads"
          subtitle="Paid campaigns"
          notes={[{ source: 'Google Ads', text: ads.note }]}
          views={VIEWS}
          panels={[empty, empty, empty]}
        />
        {drawer}
      </>
    );
  }

  /* ── Figures ─────────────────────────────────────────────────────────── */
  const a = adsMetrics(ads, period);
  const clicks = { ...a.clicks, label: 'Clicks' };
  const impressions = { ...a.impressions, label: 'Impressions' };
  const ctr = { ...a.ctr, label: 'CTR' };
  const cpc = { ...a.cpc, label: 'Avg. CPC' };
  const spend = { ...a.spend, label: 'Spend' };
  const conversions = { ...a.conversions, label: 'Conversions' };
  const cpa = costPerConversion(ads, period, a.cpa);
  const kpis = [clicks, impressions, ctr, cpc, spend, conversions, cpa];

  const cur = ads.byKey[month.key];
  const account = cur ?? Object.values(ads.byKey).find((r): r is AdsReport => r != null) ?? null;
  const labels = trail.map((m) => m.short);
  const campaigns = cur ? [...cur.campaigns].sort((x, y) => y.spend - x.spend) : [];

  const noMonth = (
    <KzNotConnected title={`No Google Ads data for ${month.label}`}>
      Google Ads returned no live report for {month.label}. Pick another month, or check the account under Settings.
    </KzNotConnected>
  );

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
  chips.push('CPC');
  panels.push(line('Avg. CPC (lower is better)', cpc, moneyTick, KZ_COLORS[1]));
  chips.push('Spend');
  panels.push(<KzBarChart label="Spend by month" categories={labels} format={moneyTick} series={[{ name: 'Spend', values: spend.series }]} />);
  chips.push('Conversions');
  panels.push(line('Conversions', conversions, undefined, KZ_COLORS[2]));
  chips.push('By campaign');
  const spent = campaigns.filter((c) => c.spend > 0);
  panels.push(
    !cur ? (
      noMonth
    ) : spent.length ? (
      <>
        <SpendBars rows={spent.slice(0, 8).map((c) => ({ label: c.name, value: c.spend, note: conv(c.conversions) }))} />
        <p className="foot-note" style={{ margin: '14px 0 0' }}>
          Spend by campaign in {month.label}
          {spent.length > 8 ? ` · top 8 of ${spent.length}` : ''}
        </p>
      </>
    ) : (
      <KzNotConnected title={`No spend in ${month.label}`}>No campaign recorded any cost in {month.label}.</KzNotConnected>
    ),
  );

  /* ── Insight: the month's movements and campaigns, from the same figures ─ */
  const brief = buildBrief(kpis, period);
  const best = campaigns
    .filter((c) => c.conversions > 0)
    .sort((x, y) => x.spend / x.conversions - y.spend / y.conversions)[0];
  const wasted = campaigns.filter((c) => c.spend > 0 && c.conversions === 0).slice(0, 2);
  const good = [
    ...(best ? [`${best.name}: ${formatValue(best.conversions, 'dec')} conversions at ${money(best.spend / best.conversions)} each`] : []),
    ...brief.good,
  ].slice(0, 4);
  const watch = [...wasted.map((c) => `${c.name}: ${money(c.spend)} spent, 0 conversions`), ...brief.watch].slice(0, 4);

  /* ── Search terms ────────────────────────────────────────────────────── */
  const terms = cur?.searchTerms ?? [];
  const termsCard = cur ? (
    <KzCard title="Top search terms" sub={`${month.label} · by cost · Search campaigns only`}>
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
  ) : null;

  /* ── Views ───────────────────────────────────────────────────────────── */
  const summary = (
    <>
      <KzKpiStrip metrics={kpis} compareShort={compare.short} />

      <div className="split">
        <KzChipCard title="Trend" sub={`${trail[0].short} – ${month.short} ${month.key.slice(0, 4)}`} chips={chips} panels={panels} />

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
    </>
  );

  // Every loaded month with a live report, newest first, for the table's month picker.
  const campaignMonths: CampaignMonth[] = [...months]
    .reverse()
    .flatMap((m) => {
      const report = ads.byKey[m.key];
      if (!report) return [];
      return [
        {
          key: m.key,
          label: `${m.short} ${m.key.slice(0, 4)}`,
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
    });

  const campaignView = (
    <>
      <KzCard title="Campaigns" sub="Status and budget are each campaign’s current settings; conversions are Google Ads’ conversions column">
        {campaignMonths.length ? <CampaignTable key={month.key} months={campaignMonths} initial={month.key} /> : noMonth}
      </KzCard>
      {termsCard}
    </>
  );

  /* ── Admin data notes ────────────────────────────────────────────────── */
  const notes: DataNote[] = [];
  if (account) notes.push({ source: 'Google Ads account', text: `Customer ${account.customerId} via ${ads.provider}.` });
  const gaps = months.filter((m) => !ads.byKey[m.key]);
  if (gaps.length) {
    notes.push({ source: 'Google Ads', text: `No live report came back for ${gaps.map((m) => m.label).join(', ')}; those months show “—”.` });
  }
  notes.push({
    source: 'Not shown',
    text: 'The design’s phone calls and video views are left out: the Google Ads connection does not fetch call or view metrics yet.',
  });
  notes.push({
    source: 'Campaigns',
    text: 'Status (paused/enabled) and daily budget are today’s settings, not the month’s. “Limited by budget” means the campaign lost search impression share to budget in that month. Campaigns with no activity in a month are not listed.',
  });
  notes.push({ source: 'Cost / conv.', text: 'Spend divided by conversions; blank for a month with no conversions.' });
  notes.push({ source: 'Search terms', text: 'Top 25 by cost from the search terms report; Performance Max terms are not included.' });

  // The workbook's Google Ads layout: one campaign table per month, with totals.
  const tables = campaignMonthTables(ads, period);
  const threeMonths = tables.length ? (
    <>
      <KzCard title="Clicks, conversions and calls by month" sub={`${[...tables].reverse().map((t) => t.month.short).join(' · ')} ${month.key.slice(0, 4)}`}>
        <KzAdsMonthChart tables={tables} />
      </KzCard>
      <KzCard title="Campaigns · last three months" sub="Campaigns that ran in each month · budget and bid strategy are the current settings · CTR and avg. cost recomputed from the totals">
        <KzCampaignMonths tables={tables} />
      </KzCard>
    </>
  ) : (
    noMonth
  );

  return (
    <>
      {bar}
      <KzScreen
        title="Google Ads"
        subtitle={`Paid campaigns · ${month.label}`}
        notes={notes}
        views={VIEWS}
        panels={[summary, campaignView, threeMonths]}
      />
      {drawer}
    </>
  );
}
