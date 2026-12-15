'use client';

/**
 * Local Rankings: the city keywords on Google search, and nothing else.
 *
 * One series of scans: the monthly workbook's (positions written page.place,
 * loaded as plain numbers) followed by the Google search checks run from
 * here. A scan is picked from the list, newest first, and compared with the
 * one before it. Counts only: how many searches are in the top 3, on page 1
 * and in the first 30 results; every position shows with its page and place.
 */
import { useMemo, useState } from 'react';
import { KzCard, KzHelp } from '@/components/kleza/KzBlocks';
import type { CityHistory } from '@/lib/kleza/city-serp';
import { keywordLabel as kwLabel, pageSpot, pageSpotLong } from '@/lib/kleza/position';
import { CheckNowButton } from './CheckNowButton';

type Band = { key: string; label: string; test: (p: number | null) => boolean; explain: string };

const BANDS: Band[] = [
  { key: 'top3', label: 'In the top 3', test: (p) => p != null && p <= 3, explain: 'The first 3 results, the ones most people click.' },
  { key: 'page1', label: 'On page 1', test: (p) => p != null && p <= 10, explain: 'Positions 1 to 10: the first page of Google.' },
  { key: 'top30', label: 'In the first 30', test: (p) => p != null, explain: 'Anywhere on Google’s first 3 pages.' },
];

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Green in the top 3, amber on the rest of page 1, red past it, grey when not in the first 30. */
const tone = (p: number | null) => (p == null ? 'p-none' : p <= 3 ? 'p-top' : p <= 10 ? 'p-page1' : 'p-far');

/** "▲ 4" climbed, "▼ 2" slipped, "new" into the first 30, "—" out of it; nothing when it held. */
function move(now: number | null, before: number | null | undefined) {
  if (before === undefined || (now == null && before == null) || now === before) return null;
  if (before == null) return { text: 'new', tone: 'good' };
  if (now == null) return { text: '—', tone: 'none' };
  return now < before ? { text: `▲ ${before - now}`, tone: 'good' } : { text: `▼ ${now - before}`, tone: 'bad' };
}

export function CityRankingsView({
  series,
  domain,
  count,
  ready,
  reason,
  canCheck = true,
  upTo,
  compareTo,
}: {
  series: CityHistory | null;
  domain: string;
  /** Keywords a check looks up. */
  count: number;
  /** A check can run: a Serper key and keywords. */
  ready: boolean;
  reason?: string;
  /** False on a client login: the figures only, with no check to run. */
  canCheck?: boolean;
  /** The filter's month and comparison (their last days): the checks shown first are the latest in each. */
  upTo?: string;
  compareTo?: string;
}) {
  const latest = series ? series.scans.length - 1 : -1;
  const lastBy = (day?: string) => (series && day ? series.scans.reduce((found, d, i) => (d <= day ? i : found), -1) : -1);
  // Opens on the reporting month's latest check, compared with the comparison month's, as the period filter says.
  const initial = upTo && lastBy(upTo) >= 0 ? lastBy(upTo) : latest;
  const [picked, setPicked] = useState(initial);
  const [mode, setMode] = useState<'scan' | 'months'>('months');
  const [kw, setKw] = useState<string | null>(null);
  const at = Math.min(picked, latest);
  const compareAt = lastBy(compareTo);
  const prev = at === initial && compareAt >= 0 && compareAt < at ? compareAt : at - 1;

  const button = canCheck && <CheckNowButton domain={domain} count={count} disabled={!ready} reason={reason} shownAt={series?.last?.at} />;

  const view = useMemo(() => {
    if (!series || at < 0) return null;
    const cities = [...new Set(series.rows.map((r) => r.location))];
    const keywords = [...new Set(series.rows.map((r) => r.keyword))];
    const cell = (location: string, keyword: string) => series.rows.find((r) => r.location === location && r.keyword === keyword);
    const now = series.rows.map((r) => r.positions[at] ?? null);
    const before = prev >= 0 ? series.rows.map((r) => r.positions[prev] ?? null) : null;
    const bands = BANDS.map((b) => ({ ...b, now: now.filter(b.test).length, before: before ? before.filter(b.test).length : null }));
    const perKeyword = keywords.map((keyword) => {
      const rows = series.rows.filter((r) => r.keyword === keyword);
      const ps = rows.map((r) => r.positions[at] ?? null);
      return { keyword, cities: rows.length, top3: ps.filter(BANDS[0].test).length, page1: ps.filter(BANDS[1].test).length, top30: ps.filter(BANDS[2].test).length };
    });
    // The last 3 months: the latest scan of each calendar month, ending at the picked scan.
    const months: number[] = [];
    for (let i = at; i >= 0 && months.length < 3; i--) {
      const m = series.scans[i].slice(0, 7);
      if (!months.some((j) => series.scans[j].slice(0, 7) === m)) months.unshift(i);
    }
    const trend = BANDS.map((b) => ({ ...b, counts: months.map((i) => series.rows.filter((r) => b.test(r.positions[i] ?? null)).length) }));
    const half = Math.ceil(cities.length / 2);
    const halves = cities.length > 12 && keywords.length <= 5 ? [cities.slice(0, half), cities.slice(half)] : [cities];
    return { cities, keywords, cell, bands, perKeyword, halves, months, trend, total: series.rows.length };
  }, [series, at, prev]);

  if (!series || !view) {
    return (
      <KzCard title="City keywords on Google" sub="Not checked yet">
        {canCheck ? (
        <p className="lr-explain">
          “Check now” searches Google for each city keyword, as a customer types it (for example “home care in Birmingham, MI”), and shows where {domain} comes up.
          Add the keywords in Settings (Location | Keyword) or import the monthly workbook with its SERP tab.
        </p>
        ) : (
          <p className="lr-explain">Your city rankings on Google will appear here after the first check.</p>
        )}
        {button}
      </KzCard>
    );
  }

  const source = (i: number) => (series.origin[i] === 'google' ? 'Google search check' : 'monthly workbook');
  const prevName = prev >= 0 ? shortDay(series.scans[prev]) : null;
  const monthName = (i: number) => new Date(`${series.scans[i]}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
  const showMonths = mode === 'months' && view.months.length > 1;
  const keyword = kw && view.keywords.includes(kw) ? kw : view.keywords[0];
  const firstMonth = monthName(view.months[0]);
  const lastMonth = monthName(view.months[view.months.length - 1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="cr-bar">
        <label className="fld">
          <span>Showing</span>
          <select value={at} onChange={(event) => setPicked(Number(event.target.value))}>
            {series.scans
              .map((d, i) => ({ d, i }))
              .reverse()
              .map(({ d, i }) => (
                <option key={d} value={i}>
                  {dayLabel(d)}
                  {canCheck ? ` · ${source(i)}` : ''}
                  {i === latest ? ' (latest)' : ''}
                </option>
              ))}
          </select>
        </label>
        {button && <div className="cr-check">{button}</div>}
      </div>

      <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
        Each number is {domain}’s place on Google for that search in its city: <b>1</b> is the top, <b>3</b> is page 1, 3rd, <b>13</b> is page 2, 3rd. Lower is better.
      </p>

      <div className="kstrip">
        {view.bands.map((b) => {
          const diff = b.before == null ? null : b.now - b.before;
          return (
            <div key={b.key} className="k">
              <div className="k-l">
                {b.label} <KzHelp text={`${b.explain} Out of the ${view.total} city searches.`} label={b.label} />
              </div>
              <div className="k-v">
                <span className="k-n">{b.now}</span>
                <span className="muted">of {view.total}</span>
                {diff ? <span className={`bd ${diff > 0 ? 'good' : 'bad'}`}>{diff > 0 ? `▲ ${diff}` : `▼ ${-diff}`}</span> : null}
              </div>
              <div className="k-f">{prevName && b.before != null ? <span>{prevName}: {b.before}</span> : null}</div>
            </div>
          );
        })}
      </div>

      {view.months.length > 1 && (
        <KzCard
          title={`Last ${view.months.length} months`}
          sub={`How many of the ${view.total} searches find ${domain} · ${view.months.map((i) => monthName(i)).join(' → ')}`}
        >
          <div className="tbl-wrap">
            <table className="tbl cr-trend">
              <thead>
                <tr>
                  <th />
                  {view.months.map((i) => (
                    <th key={i} className="num">
                      {monthName(i)}
                      <span className="pos-spot">
                        {shortDay(series.scans[i])}
                        {canCheck ? ` · ${series.origin[i] === 'google' ? 'Google check' : 'workbook'}` : ''}
                      </span>
                    </th>
                  ))}
                  <th className="num">
                    Change
                    <span className="pos-spot">
                      {monthName(view.months[0])} → {monthName(view.months[view.months.length - 1])}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.trend.map((b) => {
                  const first = b.counts[0];
                  const last = b.counts[b.counts.length - 1];
                  const d = last - first;
                  return (
                    <tr key={b.key}>
                      <td>
                        <b>{b.label}</b>
                        <span className="pos-spot" style={{ textAlign: 'left' }}>
                          {b.explain}
                        </span>
                      </td>
                      {b.counts.map((c, n) => (
                        <td key={n} className="num">
                          <span className="cr-count">{c}</span>
                          <span className="muted"> of {view.total}</span>
                          <span className="cr-bar-track">
                            <span className={`cr-bar-fill ${b.key}`} style={{ width: `${(c / view.total) * 100}%` }} />
                          </span>
                        </td>
                      ))}
                      <td className="num">
                        <span className={d > 0 ? 'good' : d < 0 ? 'bad' : 'muted'} style={{ fontWeight: 700 }}>
                          {d > 0 ? `▲ ${d} more` : d < 0 ? `▼ ${-d} fewer` : 'No change'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="sh-legend">Each month uses its latest scan. Read left to right: bigger numbers mean more searches find the website.</p>
        </KzCard>
      )}

      <KzCard
        title="Every city and keyword"
        right={
          view.months.length > 1 ? (
            <div className="seg" role="group" aria-label="Show">
              <button type="button" className={`seg-b${mode === 'scan' ? ' on' : ''}`} onClick={() => setMode('scan')}>
                {shortDay(series.scans[at])}
              </button>
              <button type="button" className={`seg-b${mode === 'months' ? ' on' : ''}`} onClick={() => setMode('months')}>
                Last {view.months.length} months
              </button>
            </div>
          ) : undefined
        }
        sub={
          showMonths
            ? `One keyword at a time, ${firstMonth} to ${lastMonth}: pick the keyword below`
            : `${view.cities.length} cities × ${view.keywords.length} keywords · ${dayLabel(series.scans[at])}, ${source(at)}`
        }
      >
        {showMonths ? (
          <>
            <div className="chip-row" style={{ marginBottom: 12 }} role="group" aria-label="Keyword">
              {view.keywords.map((k) => (
                <button key={k} type="button" className={`chip-b${k === keyword ? ' on' : ''}`} onClick={() => setKw(k)}>
                  {kwLabel(k)}
                </button>
              ))}
            </div>
            <div className={`lr-split${view.halves.length > 1 ? ' n2' : ''}`}>
              {view.halves.map((group, h) => (
                <div key={h} className="tbl-wrap">
                  <table className="tbl lr-grid">
                    <thead>
                      <tr>
                        <th>City</th>
                        {view.months.map((i) => (
                          <th key={i} className="num">
                            {monthName(i)}
                            <span className="pos-spot">{shortDay(series.scans[i])}</span>
                          </th>
                        ))}
                        <th className="num">
                          Change
                          <span className="pos-spot">
                            {firstMonth.slice(0, 3)} → {lastMonth.slice(0, 3)}
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.map((location) => {
                        const r = view.cell(location, keyword);
                        const ps = view.months.map((i) => r?.positions[i] ?? null);
                        const m = move(ps[ps.length - 1], ps[0]);
                        return (
                          <tr key={location}>
                            <td>{location.replace(/, MI$/, '')}</td>
                            {ps.map((x, n) => (
                              <td key={n} className="num" title={pageSpotLong(x) ?? 'Not in the first 30 results'}>
                                <span className={`lr-pos ${tone(x)}`}>{x ?? '—'}</span>
                                <span className="pos-spot">{x == null ? 'not in first 30' : pageSpot(x)}</span>
                              </td>
                            ))}
                            <td className="num">
                              {m ? (
                                <span className={`lr-move ${m.tone}`} style={{ marginLeft: 0, fontSize: 13 }}>
                                  {m.text}
                                </span>
                              ) : (
                                <span className="muted">same</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </>
        ) : (
        <div className={`lr-split${view.halves.length > 1 ? ' n2' : ''}`}>
          {view.halves.map((group, h) => (
            <div key={h} className="tbl-wrap">
              <table className="tbl lr-grid">
                <thead>
                  <tr>
                    <th>City</th>
                    {view.keywords.map((k) => (
                      <th key={k} className="num">
                        {kwLabel(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.map((location) => (
                    <tr key={location}>
                      <td>{location.replace(/, MI$/, '')}</td>
                      {view.keywords.map((keyword) => {
                        const r = view.cell(location, keyword);
                        const p = r?.positions[at] ?? null;
                        const m = move(p, prev >= 0 ? r?.positions[prev] ?? null : undefined);
                        const tip = p == null ? 'Not in the first 30 results' : [pageSpotLong(p), at === latest ? r?.url : null].filter(Boolean).join(' · ');
                        return (
                          <td key={keyword} className="num" title={tip}>
                            <span className={`lr-pos ${tone(p)}`}>{p ?? '—'}</span>
                            {m && <span className={`lr-move ${m.tone}`}>{m.text}</span>}
                            <span className="pos-spot">{p == null ? 'not in first 30' : pageSpot(p)}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        )}
        <p className="sh-legend lr-key">
          <span><span className="lr-pos p-top">1–3</span> Top 3</span>
          <span><span className="lr-pos p-page1">4–10</span> Rest of page 1</span>
          <span><span className="lr-pos p-far">11–30</span> Pages 2–3</span>
          <span><span className="lr-pos p-none">—</span> Not in the first 30</span>
        </p>
        <p className="sh-legend" style={{ marginTop: 4 }}>
          {showMonths
            ? `Each column is that month’s Google position for “${kwLabel(keyword)}”. ▲ climbed, ▼ slipped from ${firstMonth} to ${lastMonth}.`
            : 'Hover a number for the page that ranks.'}
        </p>
      </KzCard>

      <KzCard title="By keyword" sub={`How each keyword does across the ${view.cities.length} cities · ${dayLabel(series.scans[at])}`}>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 0 }}>
            <thead>
              <tr>
                <th>Keyword</th>
                <th className="num">In the top 3</th>
                <th className="num">On page 1</th>
                <th className="num">In the first 30</th>
              </tr>
            </thead>
            <tbody>
              {view.perKeyword.map((k) => (
                <tr key={k.keyword}>
                  <td>
                    <b>{kwLabel(k.keyword)}</b>
                  </td>
                  <td className="num">
                    {k.top3} of {k.cities} cities
                  </td>
                  <td className="num">
                    {k.page1} of {k.cities} cities
                  </td>
                  <td className="num">
                    {k.top30} of {k.cities} cities
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>
    </div>
  );
}
