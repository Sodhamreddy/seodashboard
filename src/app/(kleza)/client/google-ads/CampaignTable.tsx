'use client';

/**
 * The Campaigns view's table: month, status and sort controls over the
 * campaigns that ran in each loaded month — any impressions, clicks, cost,
 * conversions, views or calls. Campaigns with none that month are left out,
 * with a line saying how many. The page passes plain rows; filtering,
 * sorting and the total row happen here.
 */
import { useMemo, useState } from 'react';
import { formatValue } from '@/lib/kleza/metrics';

export type CampaignStatus = 'enabled' | 'paused' | 'limited';

export type CampaignRow = {
  id: string;
  name: string;
  channel: string;
  status: CampaignStatus;
  /** Account currency units per day; the campaign's current budget. */
  dailyBudget: number;
  impressions: number;
  clicks: number;
  /** 0–100. */
  ctr: number;
  cpc: number;
  spend: number;
  conversions: number;
  /** Live accounts only: "Maximize conversions", "Daily", calls, TrueView views. */
  bidStrategy?: string;
  budgetPeriod?: string;
  phoneCalls?: number;
  videoViews?: number;
};

export type CampaignMonth = { key: string; label: string; campaigns: CampaignRow[] };

type SortKey = 'spend' | 'clicks' | 'impressions' | 'ctr' | 'cpc' | 'conversions';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'spend', label: 'Cost' },
  { key: 'clicks', label: 'Clicks' },
  { key: 'impressions', label: 'Impressions' },
  { key: 'ctr', label: 'CTR' },
  { key: 'cpc', label: 'Cost per click' },
  { key: 'conversions', label: 'Conversions' },
];

const STATUS: Record<CampaignStatus, { label: string; cls: string }> = {
  enabled: { label: 'Enabled', cls: 'pill green' },
  limited: { label: 'Limited by budget', cls: 'pill amber' },
  paused: { label: 'Paused', cls: 'pill gray' },
};

const int = (value: number) => formatValue(value, 'int');

/** Anything at all in the month: a campaign that sat idle is not listed. */
const ran = (row: CampaignRow) =>
  row.impressions > 0 || row.clicks > 0 || row.spend > 0 || row.conversions > 0 || (row.videoViews ?? 0) > 0 || (row.phoneCalls ?? 0) > 0;
const money = (value: number) => formatValue(value, 'money2');

export function CampaignTable({ months, initial }: { months: CampaignMonth[]; initial: string }) {
  const [monthKey, setMonthKey] = useState(months.some((m) => m.key === initial) ? initial : months[0]?.key ?? '');
  const [status, setStatus] = useState<'all' | CampaignStatus>('all');
  const [sort, setSort] = useState<SortKey>('spend');

  const current = months.find((m) => m.key === monthKey);

  const active = useMemo(() => (current?.campaigns ?? []).filter(ran), [current]);
  const idle = (current?.campaigns.length ?? 0) - active.length;

  const rows = useMemo(
    () =>
      active
        .filter((row) => status === 'all' || row.status === status)
        .sort((a, b) => b[sort] - a[sort] || b.spend - a.spend),
    [active, status, sort],
  );

  // Rates are recomputed from the sums, not averaged across campaigns.
  const total = rows.reduce(
    (sum, row) => ({
      impressions: sum.impressions + row.impressions,
      clicks: sum.clicks + row.clicks,
      spend: sum.spend + row.spend,
      conversions: sum.conversions + row.conversions,
      views: sum.views + (row.videoViews ?? 0),
      calls: sum.calls + (row.phoneCalls ?? 0),
    }),
    { impressions: 0, clicks: 0, spend: 0, conversions: 0, views: 0, calls: 0 },
  );

  return (
    <>
      <div className="filters">
        <label className="fld">
          <span>Month</span>
          <select value={monthKey} onChange={(event) => setMonthKey(event.target.value)}>
            {months.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="fld">
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as 'all' | CampaignStatus)}>
            <option value="all">All</option>
            <option value="enabled">Enabled</option>
            <option value="limited">Limited by budget</option>
            <option value="paused">Paused</option>
          </select>
        </label>
        <label className="fld">
          <span>Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            {SORTS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Status</th>
              <th>Campaign</th>
              <th>Type</th>
              <th>Budget</th>
              <th className="num">Impr.</th>
              <th className="num">Clicks</th>
              <th className="num">CTR</th>
              <th className="num">Avg. CPC</th>
              <th className="num">Cost</th>
              <th className="num">Conv.</th>
              <th className="num">Views</th>
              <th className="num">Calls</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="foot-note" style={{ textAlign: 'center', padding: 20 }}>
                  {current
                    ? `No ${status === 'all' ? '' : `${STATUS[status].label.toLowerCase()} `}campaigns ran in ${current.label}.`
                    : 'No Google Ads report for this month.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className={STATUS[row.status].cls}>{STATUS[row.status].label}</span>
                  </td>
                  <td>
                    <b>{row.name}</b>
                  </td>
                  <td>
                    {row.channel}
                    {row.bidStrategy && <div className="muted" style={{ fontSize: 12 }}>{row.bidStrategy}</div>}
                  </td>
                  <td>
                    {row.dailyBudget > 0 ? `${money(row.dailyBudget)}${row.budgetPeriod && row.budgetPeriod !== 'Daily' ? ` · ${row.budgetPeriod.toLowerCase()}` : '/day'}` : '—'}
                  </td>
                  <td className="num">{int(row.impressions)}</td>
                  <td className="num">{int(row.clicks)}</td>
                  <td className="num">{row.impressions > 0 ? formatValue(row.ctr, 'pct') : '—'}</td>
                  <td className="num">{row.clicks > 0 ? money(row.cpc) : '—'}</td>
                  <td className="num">{money(row.spend)}</td>
                  <td className="num">{formatValue(row.conversions, 'dec')}</td>
                  <td className="num">{row.videoViews ? int(row.videoViews) : '—'}</td>
                  <td className="num">{row.phoneCalls ? int(row.phoneCalls) : '—'}</td>
                </tr>
              ))
            )}
            {rows.length > 0 && (
              <tr className="total">
                <td>Total</td>
                <td>
                  {rows.length} {rows.length === 1 ? 'campaign' : 'campaigns'}
                </td>
                <td />
                <td />
                <td className="num">{int(total.impressions)}</td>
                <td className="num">{int(total.clicks)}</td>
                <td className="num">{total.impressions > 0 ? formatValue((total.clicks / total.impressions) * 100, 'pct') : '—'}</td>
                <td className="num">{total.clicks > 0 ? money(total.spend / total.clicks) : '—'}</td>
                <td className="num">{money(total.spend)}</td>
                <td className="num">{formatValue(total.conversions, 'dec')}</td>
                <td className="num">{total.views ? int(total.views) : '—'}</td>
                <td className="num">{total.calls ? int(total.calls) : '—'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {current && idle > 0 && (
        <p className="foot-note" style={{ margin: '8px 0 0' }}>
          {idle} {idle === 1 ? 'campaign' : 'campaigns'} with no impressions, clicks or cost in {current.label} {idle === 1 ? 'is' : 'are'} not listed.
        </p>
      )}
    </>
  );
}
