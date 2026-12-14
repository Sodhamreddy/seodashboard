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
import { KzCard } from '@/components/kleza/KzBlocks';
import type { CityHistory } from '@/lib/kleza/city-serp';
import { pageSpot, pageSpotLong } from '@/lib/kleza/position';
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

/** "▲ 4" climbed, "▼ 2" slipped, "new" / "gone" into or out of the first 30; nothing when it held. */
function move(now: number | null, before: number | null | undefined) {
  if (before === undefined || (now == null && before == null) || now === before) return null;
  if (before == null) return { text: 'new', tone: 'good' };
  if (now == null) return { text: 'gone', tone: 'bad' };
  return now < before ? { text: `▲ ${before - now}`, tone: 'good' } : { text: `▼ ${now - before}`, tone: 'bad' };
}

export function CityRankingsView({
  series,
  domain,
  count,
  ready,
  reason,
}: {
  series: CityHistory | null;
  domain: string;
  /** Keywords a check looks up. */
  count: number;
  /** A check can run: a Serper key and keywords. */
  ready: boolean;
  reason?: string;
}) {
  const latest = series ? series.scans.length - 1 : -1;
  const [picked, setPicked] = useState(latest);
  const at = Math.min(picked, latest);
  const prev = at - 1;

  const button = <CheckNowButton domain={domain} count={count} disabled={!ready} reason={reason} shownAt={series?.last?.at} />;

  const view = useMemo(() => {
    if (!series || at < 0) return null;
    const cities = [...new Set(series.rows.map((r) => r.location))];
    const keywords = [...new Set(series.rows.map((r) => r.keyword))];
    const cell = (location: string, keyword: string) => series.rows.find((r) => r.location === location && r.keyword === keyword);
    const now = series.rows.map((r) => r.positions[at] ?? null);
    const before = prev >= 0 ? series.rows.map((r) => r.positions[prev] ?? null) : null;
    const bands = BANDS.map((b) => ({ ...b, now: now.filter(b.test).length, before: before ? before.filter(b.test).length : null }));
    let climbed = 0;
    let slipped = 0;
    if (before)
      series.rows.forEach((_, i) => {
        const a = now[i];
        const b = before[i];
        if (a != null && (b == null || a < b)) climbed++;
        else if (b != null && (a == null || a > b)) slipped++;
      });
    const perKeyword = keywords.map((keyword) => {
      const rows = series.rows.filter((r) => r.keyword === keyword);
      const ps = rows.map((r) => r.positions[at] ?? null);
      return { keyword, cities: rows.length, top3: ps.filter(BANDS[0].test).length, page1: ps.filter(BANDS[1].test).length, top30: ps.filter(BANDS[2].test).length };
    });
    const half = Math.ceil(cities.length / 2);
    const halves = cities.length > 12 && keywords.length <= 5 ? [cities.slice(0, half), cities.slice(half)] : [cities];
    return { cities, keywords, cell, bands, climbed, slipped, perKeyword, halves, total: series.rows.length };
  }, [series, at, prev]);

  if (!series || !view) {
    return (
      <KzCard title="City keywords on Google" sub="Not checked yet">
        <p className="lr-explain">
          “Check now” searches Google for each city keyword, as a customer types it (for example “home care in Birmingham, MI”), and shows where {domain} comes up.
          Add the keywords in Settings (Location | Keyword) or import the monthly workbook with its SERP tab.
        </p>
        {button}
      </KzCard>
    );
  }

  const source = (i: number) => (series.origin[i] === 'google' ? 'Google search check' : 'monthly workbook');
  const prevName = prev >= 0 ? shortDay(series.scans[prev]) : null;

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
                  {dayLabel(d)} · {source(i)}
                  {i === latest ? ' (latest)' : ''}
                </option>
              ))}
          </select>
        </label>
        <p className="muted cr-vs">{prevName ? `Compared with ${prevName} (${source(prev)})` : 'The first scan: nothing to compare with yet'}</p>
        <div className="cr-check">{button}</div>
      </div>

      <p className="lr-explain" style={{ margin: 0 }}>
        <b>How to read it:</b> each number is where {domain} comes up on Google for that search, searched from its city. 1 is the first result and Google shows 10 a
        page, so <b>3</b> is page 1, 3rd and <b>13</b> is page 2, 3rd. Lower is better. ▲ means it climbed since {prevName ?? 'the scan before'}, ▼ that it slipped.
      </p>

      <div className="kstrip">
        {view.bands.map((b) => {
          const diff = b.before == null ? null : b.now - b.before;
          return (
            <div key={b.key} className="k">
              <div className="k-l">{b.label}</div>
              <div className="k-v">
                <span className="k-n">{b.now}</span>
                <span className="muted" style={{ marginLeft: 6 }}>
                  of {view.total} searches
                </span>
              </div>
              <div className="k-f" style={{ display: 'block' }}>
                {diff != null && prevName ? (
                  <span className={diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted'} style={{ fontWeight: 600 }}>
                    {diff > 0 ? `▲ ${diff} more than` : diff < 0 ? `▼ ${-diff} fewer than` : 'Same as'} {prevName} ({b.before})
                  </span>
                ) : null}
                <div className="muted" style={{ marginTop: 4 }}>
                  {b.explain}
                </div>
              </div>
            </div>
          );
        })}
        <div className="k">
          <div className="k-l">Moved since {prevName ?? 'the scan before'}</div>
          <div className="k-v">
            <span className="k-n good">▲ {view.climbed}</span>
            <span className="k-n bad" style={{ marginLeft: 14 }}>
              ▼ {view.slipped}
            </span>
          </div>
          <div className="k-f" style={{ display: 'block' }}>
            <div className="muted">Searches that climbed (▲) or slipped (▼); the rest held their place.</div>
          </div>
        </div>
      </div>

      <KzCard title="Every city and keyword" sub={`${view.cities.length} cities × ${view.keywords.length} keywords · ${dayLabel(series.scans[at])}, ${source(at)}`}>
        <div className={`lr-split${view.halves.length > 1 ? ' n2' : ''}`}>
          {view.halves.map((group, h) => (
            <div key={h} className="tbl-wrap">
              <table className="tbl lr-grid">
                <thead>
                  <tr>
                    <th>City</th>
                    {view.keywords.map((k) => (
                      <th key={k} className="num">
                        {k}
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
        <p className="sh-legend">
          <span className="lr-pos p-top">1–3</span> top 3 <span className="lr-pos p-page1">4–10</span> rest of page 1 <span className="lr-pos p-far">11–30</span> pages 2–3{' '}
          <span className="lr-pos p-none">—</span> not in the first 30 · hover a number for the page that ranks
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
                    <b>{k.keyword}</b>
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
