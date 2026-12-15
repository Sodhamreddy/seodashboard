/**
 * AI Visibility · Search Console: the month's AI-style searches (assistant
 * prompts, questions, long searches) the site appeared for in Google, against
 * the month before, from the client's own Search Console property. Search
 * Console has no AI Overview or AI Mode filter, so this is the searches AI
 * answers are built for, not a count of AI answers. Server component.
 */
import type { ReactNode } from 'react';
import { KzCard, KzKpi, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart } from '@/components/kleza/KzCharts';
import { KzChipCard } from '@/components/kleza/KzScreen';
import { AI_SEARCH_KINDS, type AiSearchKind, type AiSearchMonth, type AiSearchView } from '@/lib/kleza/ai-search';
import { formatValue, type Metric, type MetricFormat } from '@/lib/kleza/metrics';
import { listLabel, type Period } from '@/lib/kleza/period';
import { pageSpot, pageSpotLong } from '@/lib/kleza/position';

const PILL: Record<AiSearchKind, string> = { assistant: 'pill violet', question: 'pill blue', long: 'pill gray' };
const SHORT: Record<AiSearchKind, string> = { assistant: 'Assistant prompt', question: 'Question', long: 'Long search' };
const SHOWN = 100;

/** An average Google position as people read it: the whole place, then page and place ("42 · page 5, 2nd"). */
const said = (p: number) => `position ${Math.round(p)} (${pageSpot(p)})`;
function Spot({ p }: { p: number | null | undefined }) {
  if (p == null) return <>—</>;
  return (
    <span title={pageSpotLong(p) ?? undefined}>
      {Math.round(p)}
      <span className="pos-spot">{pageSpot(p)}</span>
    </span>
  );
}

const n = (v: number | null | undefined) => formatValue(v, 'int');
const plural = (count: number, one: string, many: string) => `${n(count)} ${count === 1 ? one : many}`;

export function GscAiSearches({ view, error, period, domain }: { view: AiSearchView | null; error: string | null; period: Period; domain: string }) {
  const { month, compare } = period;
  if (!view) {
    return error ? (
      <KzNotConnected title="Search Console could not be read">{error}</KzNotConnected>
    ) : (
      <KzNotConnected title="Search Console is not connected for this client" action={{ href: '/settings', label: 'Open Settings' }}>
        Connect Google in Settings with an account that can read {domain}’s Search Console property.
      </KzNotConnected>
    );
  }
  const cur = view.months[month.key];
  if (!cur) {
    return <KzNotConnected title={`No Search Console data for ${month.label}`}>Search Console has nothing for this month yet.</KzNotConnected>;
  }
  const prev = view.months[compare.key] ?? null;
  const trail = period.trail.map((m) => view.months[m.key]).filter((m): m is AiSearchMonth => Boolean(m));

  /* ── KPIs: the month against the comparison month ────────────────── */
  const metric = (key: string, label: string, pick: (m: AiSearchMonth) => number | null, format: MetricFormat = 'int', better: 'up' | 'down' = 'up'): Metric => ({
    key,
    label,
    source: 'Search Console',
    status: 'live',
    value: pick(cur),
    prev: prev ? pick(prev) : null,
    series: trail.map(pick),
    seriesLabels: trail.map((t) => t.month.short),
    format,
    better,
  });
  const kpis = [
    metric('ai-searches', 'AI-style searches', (m) => m.total.queries),
    metric('ai-impressions', 'Impressions', (m) => m.total.impressions),
    metric('ai-clicks', 'Clicks', (m) => m.total.clicks),
    metric('ai-share', 'Share of impressions', (m) => m.total.share, 'pct'),
    metric('ai-position', 'Avg. position', (m) => m.total.position, 'pos', 'down'),
  ];

  /* ── Charts: the three kinds, month by month ─────────────────────── */
  const chart = (pick: (m: AiSearchMonth, kind: AiSearchKind) => number, what: string) => (
    <KzBarChart
      keep="column"
      label={`AI-style search ${what} by month`}
      categories={trail.map((t) => t.month.label)}
      series={AI_SEARCH_KINDS.map((k) => ({ name: k.label, values: trail.map((t) => pick(t, k.key)) }))}
    />
  );
  const panels: ReactNode[] = [chart((m, k) => m.byKind[k].impressions, 'impressions'), chart((m, k) => m.byKind[k].queries, 'counts'), chart((m, k) => m.byKind[k].clicks, 'clicks')];

  /* ── Insight, from the month's own rows ──────────────────────────── */
  const t = cur.total;
  const headline = `In ${month.label}, ${plural(t.queries, 'AI-style search', 'AI-style searches')} showed ${domain} in Google ${plural(t.impressions, 'time', 'times')}${
    t.share != null ? ` (${t.share}% of its search impressions)` : ''
  }${t.position != null ? ` at an average ${said(t.position)}` : ''}, for ${plural(t.clicks, 'click', 'clicks')}.${
    prev ? ` ${compare.label}: ${plural(prev.total.queries, 'search', 'searches')}, ${n(prev.total.impressions)} impressions, ${plural(prev.total.clicks, 'click', 'clicks')}.` : ''
  }`;
  const clicked = cur.rows.filter((r) => r.clicks > 0).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
  const wins = (clicked.length ? clicked.map((r) => `“${r.query}” — ${plural(r.clicks, 'click', 'clicks')}, ${said(r.position)}`) : cur.rows.filter((r) => r.position <= 3).map((r) => `“${r.query}” — ${said(r.position)}`)).slice(0, 3);
  // Seen on the first two pages of results, yet never clicked.
  const watch = cur.rows
    .filter((r) => r.clicks === 0 && r.position <= 20)
    .slice(0, 3)
    .map((r) => `“${r.query}” — ${n(r.impressions)} impressions, no clicks, ${said(r.position)}`);
  const actions = [
    ...(cur.byKind.question.queries ? ['Answer the top questions in the table on the site, in plain question-and-answer form'] : []),
    ...(cur.byKind.assistant.queries ? [`Read the ${plural(cur.byKind.assistant.queries, 'assistant prompt', 'assistant prompts')} for what people ask an AI about this service`] : []),
    'Run an AI check from AI Checks to see whether AI answers cite the site',
  ];
  /** Steps in the admin's own tools, which a client login does not see. */
  const adminStep = (line: string) => line.includes('AI Checks');
  const list = (lines: string[], empty: string, dot: string) => (
    <ul className="ins-l">
      {(lines.length ? lines : [empty]).map((line) => (
        <li key={line} className={adminStep(line) ? 'admin-only' : undefined}>
          <span className={lines.length ? dot : 'dotb'} />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );

  /* ── The table ───────────────────────────────────────────────────── */
  const before = new Map((prev?.rows ?? []).map((r) => [r.query, r]));

  return (
    <>
      <div className="kstrip">
        {kpis.map((m) => (
          <KzKpi key={m.key} metric={m} compareShort={compare.short} />
        ))}
      </div>

      <div className="split">
        <KzChipCard title="AI-style searches by month" sub={`${listLabel(trail.map((m) => m.month))} · Search Console`} chips={['Impressions', 'Searches', 'Clicks']} panels={panels} />
        <aside className="ins" aria-label="AI-style searches in brief">
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            AI-style searches in brief
            <span className="pill amber admin-only" style={{ marginLeft: 'auto' }}>
              Auto draft
            </span>
          </div>
          <p>{headline}</p>
          <div className="ins-k">Working well</div>
          {list(wins, 'No AI-style search brought a click this month', 'dotg')}
          <div className="ins-k">Watch</div>
          {list(watch, 'No unclicked AI-style search on the first two pages of results', 'dotr')}
          <div className="ins-k">Next actions</div>
          {list(actions, '', 'dotb')}
        </aside>
      </div>

      <KzCard title={`AI-style searches · ${month.label}`} sub={`Search Console · ${plural(t.queries, 'search', 'searches')} · highest impressions first`}>
        <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Search</th>
                <th>Type</th>
                <th className="num">Impressions</th>
                <th className="num">Clicks</th>
                <th className="num">CTR</th>
                <th className="num">Google position</th>
                <th className="num">{compare.short} impressions</th>
              </tr>
            </thead>
            <tbody>
              {cur.rows.slice(0, SHOWN).map((r) => {
                const was = before.get(r.query);
                return (
                  <tr key={r.query}>
                    <td style={{ maxWidth: 460 }}>{r.query}</td>
                    <td>
                      <span className={PILL[r.kind]}>{SHORT[r.kind]}</span>
                    </td>
                    <td className="num">{n(r.impressions)}</td>
                    <td className="num">{n(r.clicks)}</td>
                    <td className="num">{r.impressions ? formatValue((r.clicks / r.impressions) * 100, 'pct') : '—'}</td>
                    <td className="num">
                      <Spot p={r.position} />
                    </td>
                    <td className="num muted">{was ? n(was.impressions) : '—'}</td>
                  </tr>
                );
              })}
              <tr className="total">
                <td>Total</td>
                <td>{plural(t.queries, 'search', 'searches')}</td>
                <td className="num">{n(t.impressions)}</td>
                <td className="num">{n(t.clicks)}</td>
                <td className="num">{t.impressions ? formatValue((t.clicks / t.impressions) * 100, 'pct') : '—'}</td>
                <td className="num">
                  <Spot p={t.position} />
                </td>
                <td className="num muted">{prev ? n(prev.total.impressions) : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          {t.queries > SHOWN ? `The ${SHOWN} with the most impressions of ${n(t.queries)}; the total row counts all of them. ` : ''}
          Google position is the average place on Google: 1 is the top, with 10 results a page, so 42 is page 5, 2nd.{' '}
          {AI_SEARCH_KINDS.map((k) => `${k.label}: ${k.hint.charAt(0).toLowerCase()}${k.hint.slice(1)}`).join(' · ')}.
        </p>
      </KzCard>
    </>
  );
}
