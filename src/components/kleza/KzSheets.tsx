/**
 * The workbook's tables, drawn from the app's data: website channels for three
 * months side by side, Google Ads campaign tables per month, Yelp's period
 * table and call log, a block per social platform, and the city keyword grid.
 * The same components render on the client screens and in the PDF report.
 * Server components: no hooks.
 */
import { formatValue } from '@/lib/kleza/metrics';
import { pageSpot, pageSpotLong } from '@/lib/kleza/position';
import type { Month } from '@/lib/kleza/period';
import {
  cityGroups,
  cityTone,
  pctChange,
  type CampaignLine,
  type CampaignMonthTable,
  type ChannelGrid,
  type PlatformSheet,
} from '@/lib/kleza/sheets';
import type { SerpImport, YelpCall, YelpMonth } from '@/lib/kleza/workbook';
import { KZ_COLORS, KzBarChart, KzLineChart, KzMonthBars } from './KzCharts';

const int = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const pct = (v: number | null | undefined, digits = 2) => (v == null ? '—' : `${v.toFixed(digits)}%`);
const money = (v: number | null | undefined) => formatValue(v ?? null, 'money2');
/** "Oct 1, 2026 – Oct 31, 2026" */
export const monthSpan = (m: Month) => {
  const d = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return `${d(m.from)} – ${d(m.to)}`;
};
const toneClass = (tone: 'up' | 'down' | null) => (tone === 'up' ? 'sh-up' : tone === 'down' ? 'sh-down' : '');
/** Month colours for three-month charts, oldest lightest. */
const MONTH_COLORS = ['#CBD5E1', '#93C5FD', '#2563EB'];

/* ── GA4 channels ────────────────────────────────────────────────────── */

export function KzChannelGrid({ grid }: { grid: ChannelGrid }) {
  const rows = [...grid.channels.map((channel) => ({ channel, total: false })), { channel: 'Total', total: true }];
  return (
    <div className="tbl-wrap">
      <table className="tbl sh-grid">
        <thead>
          <tr>
            <th rowSpan={2}>Default channel grouping</th>
            {grid.months.map((m) => (
              <th key={m.key} colSpan={4} className="sh-month">
                {monthSpan(m)}
              </th>
            ))}
          </tr>
          <tr>
            {grid.months.map((m) => [
              <th key={`${m.key}u`} className="num sh-first">Users</th>,
              <th key={`${m.key}s`} className="num">Sessions</th>,
              <th key={`${m.key}b`} className="num">Bounce rate</th>,
              <th key={`${m.key}e`} className="num">Eng. rate</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ channel, total }) => (
            <tr key={channel} className={total ? 'total' : undefined}>
              <td>
                <b>{channel}</b>
              </td>
              {grid.months.map((m) => {
                const c = total ? grid.totals[m.key] : grid.cells[m.key][channel];
                return [
                  <td key={`${m.key}u`} className={`num sh-first ${toneClass(c.usersTone)}`}>
                    {int(c.users)}
                  </td>,
                  <td key={`${m.key}s`} className="num">{int(c.sessions)}</td>,
                  <td key={`${m.key}b`} className="num">{pct(c.bounceRate)}</td>,
                  <td key={`${m.key}e`} className="num">{pct(c.engagementRate)}</td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Users, sessions and engagement rate by channel, the three months side by side. */
/** One colour per channel, in the channels' order, for the line view of a long range (validated categorical palette). */
const CHANNEL_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];

export function KzChannelCharts({ grid, top = 6, height = 210 }: { grid: ChannelGrid; top?: number; height?: number }) {
  const Bars = KzBarChart;
  const channels = grid.channels.slice(0, top);
  const oldestFirst = [...grid.months].reverse();
  // Past three months, a bar per month per channel is unreadable: a line per channel across the months instead.
  if (oldestFirst.length > 3) {
    const labels = oldestFirst.map((m) => m.short);
    const lines = (pick: (f: ChannelGrid['cells'][string][string]) => number | null | undefined) =>
      channels.map((c, i) => ({ name: c, color: CHANNEL_COLORS[i % CHANNEL_COLORS.length], values: oldestFirst.map((m) => pick(grid.cells[m.key]?.[c]) ?? null) }));
    return {
      users: <KzLineChart height={height + 30} label="Users by channel, month by month" labels={labels} series={lines((f) => f?.users)} />,
      sessions: <KzLineChart height={height + 30} label="Sessions by channel, month by month" labels={labels} series={lines((f) => f?.sessions)} />,
      engagement: (
        <KzLineChart height={height + 30} label="Engagement rate by channel, month by month" labels={labels} format={(v) => `${Math.round(v)}%`} series={lines((f) => f?.engagementRate)} />
      ),
    };
  }
  const colors = MONTH_COLORS.slice(-oldestFirst.length);
  return {
    users: (
      <Bars
        height={height}
        label="Users by channel, by month"
        categories={channels}
        series={oldestFirst.map((m, i) => ({ name: m.label, color: colors[i], values: channels.map((c) => grid.cells[m.key][c]?.users ?? null) }))}
      />
    ),
    sessions: (
      <Bars
        height={height}
        label="Sessions by channel, by month"
        categories={channels}
        series={oldestFirst.map((m, i) => ({ name: m.label, color: colors[i], values: channels.map((c) => grid.cells[m.key][c]?.sessions ?? null) }))}
      />
    ),
    engagement: (
      <Bars
        height={height}
        label="Engagement rate by channel, by month"
        categories={channels}
        format={(v) => `${Math.round(v)}%`}
        series={oldestFirst.map((m, i) => ({ name: m.label, color: colors[i], values: channels.map((c) => grid.cells[m.key][c]?.engagementRate ?? null) }))}
      />
    ),
  };
}

/** The legend under a coloured table. */
export function KzToneLegend({ up = 'Up on the month before', down = 'Down on the month before' }: { up?: string; down?: string }) {
  return (
    <p className="sh-legend">
      <span className="sh-up">&nbsp;</span> {up}
      <span className="sh-down">&nbsp;</span> {down}
    </p>
  );
}

/* ── Google Ads ──────────────────────────────────────────────────────── */

export function KzCampaignMonths({ tables }: { tables: CampaignMonthTable[] }) {
  return (
    <div className="sh-stack">
      {tables.map(({ month, campaigns, total }) => (
        <div key={month.key} className="tbl-wrap">
          <table className="tbl sh-ads">
            <thead>
              <tr>
                <th colSpan={11} className="sh-month sh-left">
                  {monthSpan(month)}
                </th>
              </tr>
              <tr>
                <th>Campaign · status · type</th>
                <th>Budget</th>
                <th>Bid strategy</th>
                <th className="num">Impr.</th>
                <th className="num">Clicks</th>
                <th className="num">Views</th>
                <th className="num">CTR</th>
                <th className="num">Avg. cost</th>
                <th className="num">Cost</th>
                <th className="num">Conv.</th>
                <th className="num">Phone calls</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.length === 0 ? (
                <tr>
                  <td colSpan={11} className="foot-note">
                    No campaign ran in {month.label}.
                  </td>
                </tr>
              ) : (
                campaigns.map((c, i) => (
                  <tr key={`${c.name}-${i}`}>
                    <td>
                      {c.name}
                      <div className="muted sh-meta">
                        {c.status} · {c.type}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {c.budget != null ? money(c.budget) : '—'}
                      {c.budgetType && <div className="muted sh-meta">{c.budgetType}</div>}
                    </td>
                    <td>{c.bidStrategy ?? '—'}</td>
                    <td className="num">{int(c.impressions)}</td>
                    <td className="num">{int(c.clicks)}</td>
                    <td className="num">{c.views ? int(c.views) : '—'}</td>
                    <td className="num">{pct(c.ctr)}</td>
                    <td className="num">{money(c.avgCost)}</td>
                    <td className="num">{money(c.cost)}</td>
                    <td className="num">{c.conversions == null ? '—' : formatValue(c.conversions, 'dec')}</td>
                    <td className="num">{c.phoneCalls == null ? '—' : int(c.phoneCalls)}</td>
                  </tr>
                ))
              )}
              <tr className="total">
                <td colSpan={3}>Total</td>
                <td className="num">{int(total.impressions)}</td>
                <td className="num">{int(total.clicks)}</td>
                <td className="num">{total.views ? int(total.views) : '—'}</td>
                <td className="num">{pct(total.ctr)}</td>
                <td className="num">{money(total.avgCost)}</td>
                <td className="num">{money(total.cost)}</td>
                <td className="num">{total.conversions == null ? '—' : formatValue(total.conversions, 'dec')}</td>
                <td className="num">{int(total.calls)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

/** Cost, clicks and impressions by month (oldest first), for the campaign tables. */
export function KzAdsMonthChart({ tables, height = 200 }: { tables: CampaignMonthTable[]; height?: number }) {
  const months = [...tables].reverse();
  return (
    <KzMonthBars
      height={height}
      label="Google Ads clicks and conversions by month"
      labels={months.map((t) => t.month.label)}
      series={[
        { name: 'Clicks', values: months.map((t) => t.total.clicks ?? 0) },
        { name: 'Conversions', values: months.map((t) => t.total.conversions ?? 0), color: KZ_COLORS[1] },
        { name: 'Phone calls', values: months.map((t) => t.total.calls ?? 0), color: KZ_COLORS[2] },
      ]}
    />
  );
}

const costTick = (v: number) => (v >= 100 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(2)}`);

/** "Search_Website(8/8/2026)" → "Search_Website": the date a campaign was set up, dropped for the axis. */
const shortCampaign = (name: string) => name.replace(/\s*[-–(]?\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*\)?\s*$/, '').trim() || name;

/**
 * The "By campaign" view, graphs only: one chart per figure of the workbook's
 * Google Ads table (Impr., Clicks, Views, CTR, Avg. cost, Cost), each campaign's
 * months side by side, grey before blue, as the other charts.
 */
export function KzCampaignCompare({ tables, top = 6 }: { tables: CampaignMonthTable[]; top?: number }) {
  const months = [...tables].reverse();
  // Campaigns in order of the latest month's cost, then those that ran only before.
  const names: string[] = [];
  for (const t of tables) {
    for (const c of [...t.campaigns].sort((x, y) => (y.cost ?? 0) - (x.cost ?? 0))) if (!names.includes(c.name)) names.push(c.name);
  }
  const shown = names.slice(0, top);
  const short = shown.map(shortCampaign);
  // Two campaigns that differ only by their date keep their full names.
  const labels = new Set(short).size === short.length ? short : shown;
  const find = (t: CampaignMonthTable, name: string) => t.campaigns.find((c) => c.name === name) ?? null;
  const charts: { title: string; pick: (c: CampaignLine) => number | null; format?: (v: number) => string }[] = [
    { title: 'Impressions', pick: (c) => c.impressions },
    { title: 'Clicks', pick: (c) => c.clicks },
    { title: 'Views', pick: (c) => c.views },
    { title: 'Click rate (CTR)', pick: (c) => c.ctr, format: (v) => `${Number(v.toFixed(2))}%` },
    { title: 'Avg. cost per click', pick: (c) => c.avgCost, format: costTick },
    { title: 'Cost', pick: (c) => c.cost, format: costTick },
  ];
  return (
    <>
      <div className="chart-grid">
        {charts.map(({ title, pick, format }) => (
          <div key={title}>
            <div className="chart-title">{title}</div>
            <KzMonthBars
              height={210}
              label={`${title} by campaign`}
              format={format}
              labels={months.map((t) => t.month.short)}
              series={shown.map((name, i) => ({
                name: labels[i],
                values: months.map((t) => {
                  const c = find(t, name);
                  return c ? pick(c) : null;
                }),
              }))}
            />
          </div>
        ))}
      </div>
      {names.length > top && <p className="foot-note" style={{ margin: '10px 0 0' }}>The {top} campaigns that spent the most of {names.length}.</p>}
    </>
  );
}

/* ── Yelp ────────────────────────────────────────────────────────────── */

export function KzYelpTable({ rows }: { rows: { month: Month; y: YelpMonth }[] }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl sh-grid">
        <thead>
          <tr>
            <th>Period</th>
            <th className="num">Ad impressions</th>
            <th className="num">Ad clicks</th>
            <th className="num">Avg cost-per-click</th>
            <th className="num">Ad spend</th>
            <th className="num">Leads</th>
            <th className="num">Calls</th>
            <th className="num">Avg call</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ month, y }, i) => {
            const before = rows[i - 1]?.y;
            const tone = (now: number | null, prev: number | null | undefined) =>
              before && now != null && prev != null && now !== prev ? (now > prev ? 'sh-up' : 'sh-down') : '';
            return (
              <tr key={month.key}>
                <td>
                  <b>{monthSpan(month)}</b>
                </td>
                <td className={`num ${tone(y.impressions, before?.impressions)}`}>{int(y.impressions)}</td>
                <td className={`num ${tone(y.clicks, before?.clicks)}`}>{int(y.clicks)}</td>
                <td className="num">{money(y.cpc)}</td>
                <td className="num">{money(y.spend)}</td>
                <td className={`num ${tone(y.leads, before?.leads)}`}>{int(y.leads)}</td>
                <td className={`num ${tone(y.calls, before?.calls)}`}>{int(y.calls)}</td>
                <td className="num">{formatValue(y.avgCallSeconds, 'dur')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const callTime = (at: string) => {
  const [date, time] = at.split(' ');
  const d = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  if (!time) return d;
  const [h, m] = time.split(':').map(Number);
  return `${d}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export function KzCallLog({ month, calls }: { month: Month; calls: YelpCall[] }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl" style={{ minWidth: 0 }}>
        <thead>
          <tr>
            <th colSpan={3} className="sh-month sh-left">
              Calls received · {month.label} · {calls.length} call{calls.length === 1 ? '' : 's'}
            </th>
          </tr>
          <tr>
            <th>Date</th>
            <th>Phone</th>
            <th className="num">Call duration</th>
          </tr>
        </thead>
        <tbody>
          {calls.map((call, i) => (
            <tr key={`${call.at}-${i}`}>
              <td>{callTime(call.at)}</td>
              <td>{call.phone}</td>
              <td className="num">{formatValue(call.seconds, 'dur')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Social: one block per platform ──────────────────────────────────── */

function ChangeCell({ now, before, points = false }: { now: number | null; before: number | null; points?: boolean }) {
  if (now == null || before == null) return <td className="num">—</td>;
  const value = points ? now - before : pctChange(now, before);
  if (value == null) return <td className="num">—</td>;
  const cls = value > 0 ? 'sh-up' : value < 0 ? 'sh-down' : '';
  return <td className={`num ${cls}`}>{points ? `${value > 0 ? '+' : ''}${value.toFixed(2)} pts` : `${value > 0 ? '+' : ''}${value.toFixed(2)}%`}</td>;
}

/** The platform's month against the month before, with the change row. */
export function KzPlatformPosts({ sheet, limit }: { sheet: PlatformSheet; limit?: number }) {
  const posts = limit ? [...sheet.posts].sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1)).slice(0, limit) : sheet.posts;
  if (!posts.length) return <p className="foot-note" style={{ margin: 0 }}>No posts recorded this month.</p>;
  const total = (pick: (p: (typeof posts)[number]) => number | null) =>
    posts.some((p) => pick(p) != null) ? posts.reduce((s, p) => s + (pick(p) ?? 0), 0) : null;
  const reach = total((p) => p.reach);
  const eng = total((p) => p.engagements);
  const reactions = total((p) => p.reactions);
  const hasReach = sheet.posts.some((p) => p.reach != null);
  return (
    <div className="tbl-wrap">
      <table className="tbl" style={{ minWidth: 0 }}>
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Date of post</th>
            <th>{sheet.source === 'Workbook' ? 'Post category' : 'Post'}</th>
            {hasReach && <th className="num">{sheet.measure}</th>}
            <th className="num">{sheet.platform === 'X (Twitter)' ? 'Likes' : 'Reactions'}</th>
            <th className="num">Engagements</th>
            {hasReach && <th className="num">Eng. rate</th>}
          </tr>
        </thead>
        <tbody>
          {posts.map((post, i) => (
            <tr key={`${post.date}-${i}`}>
              <td className="num muted">{i + 1}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{post.date ? post.date.split('-').reverse().join('-') : '—'}</td>
              <td>{post.url ? <a href={post.url}>{post.label}</a> : post.label}</td>
              {hasReach && <td className="num">{int(post.reach)}</td>}
              <td className="num">{int(post.reactions)}</td>
              <td className="num">{int(post.engagements)}</td>
              {hasReach && <td className="num">{pct(post.rate)}</td>}
            </tr>
          ))}
          {!limit && (
            <tr className="total">
              <td />
              <td />
              <td>TOTAL</td>
              {hasReach && <td className="num">{int(reach)}</td>}
              <td className="num">{int(reactions)}</td>
              <td className="num">{int(eng)}</td>
              {hasReach && <td className="num">{pct(eng != null && reach ? (eng / reach) * 100 : null)}</td>}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Followers line for a platform block: "2,278 → 2,282". */
export function followerLine(sheet: PlatformSheet, prev: Month) {
  const now = sheet.cur.followers;
  const before = sheet.prev?.followers ?? null;
  if (now == null) return sheet.source;
  return before != null ? `Followers ${int(before)} (${prev.short}) → ${int(now)} · ${sheet.source}` : `${int(now)} followers · ${sheet.source}`;
}

/* ── SERP: city grid ─────────────────────────────────────────────────── */

const scanDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * Every city's keywords at every scan, newest first, coloured as the workbook
 * does: each a plain Google position with its page and place under it.
 */
export function KzCityGrid({ serp, upTo, origin }: { serp: SerpImport; upTo: string; origin?: ('workbook' | 'google')[] }) {
  const order = serp.scans.map((_, i) => i).reverse();
  return (
    <div className="tbl-wrap">
      <table className="tbl sh-grid sh-city">
        <thead>
          <tr>
            <th>Keyword</th>
            {order.map((i) => (
              <th key={serp.scans[i] || i} className="num">
                {scanDay(serp.scans[i])}
                {serp.scans[i] > upTo ? '*' : ''}
                {origin ? <span className="pos-spot">{origin[i] === 'google' ? 'Google search check' : 'Workbook'}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cityGroups(serp).map((group) => [
            <tr key={group.location} className="sh-city-h">
              <td colSpan={serp.scans.length + 1}>Keywords · {group.location}</td>
            </tr>,
            ...group.rows.map((row, i) => (
              <tr key={`${group.location}-${i}`}>
                <td>{row.keyword}</td>
                {order.map((j) => {
                  const v = row.positions[j] ?? null;
                  return (
                    <td key={j} className={`num sh-pos ${cityTone(v, j > 0 ? row.positions[j - 1] ?? null : null) ?? ''}`} title={pageSpotLong(v) ?? undefined}>
                      {v == null ? '—' : v}
                      {v != null && <span className="pos-spot">{pageSpot(v)}</span>}
                    </td>
                  );
                })}
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  );
}

/** One row per city, one column per keyword: the latest scan, coloured against the one before. */
export function KzCityPivot({ serp, latest, prev }: { serp: SerpImport; latest: number; prev: number }) {
  const keywords = [...new Set(serp.rows.map((r) => r.keyword))];
  return (
    <div className="tbl-wrap">
      <table className="tbl sh-grid sh-city">
        <thead>
          <tr>
            <th>City</th>
            {keywords.map((k) => (
              <th key={k} className="num">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cityGroups(serp).map((group) => (
            <tr key={group.location}>
              <td>{group.location.replace(/, MI$/, '')}</td>
              {keywords.map((k) => {
                const row = group.rows.find((r) => r.keyword === k);
                const now = row?.positions[latest] ?? null;
                const before = row && prev >= 0 ? row.positions[prev] : null;
                const arrow = now != null && before != null && now !== before ? (now < before ? ' ▲' : ' ▼') : '';
                return (
                  <td key={k} className={`num sh-pos ${cityTone(now, before) ?? ''}`}>
                    {now == null ? '—' : `${now}${arrow}`}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KzCityLegend() {
  return (
    <p className="sh-legend">
      <span className="sh-pos good">&nbsp;</span> On page 1 (positions 1–10), same or better than the scan before
      <span className="sh-pos mid">&nbsp;</span> Page 2 or lower, same or better
      <span className="sh-pos bad">&nbsp;</span> Lower than the scan before
    </p>
  );
}
