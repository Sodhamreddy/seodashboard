/**
 * Local Rankings · Google search: each city keyword searched on Google from
 * its city (through Serper), and where the client's website came in — its
 * position in the results and the page that ranked. Checked when someone
 * clicks "Check now" (lib/kleza/city-serp). Server component.
 */
import { KzCard } from '@/components/kleza/KzBlocks';
import { KzKpi } from '@/components/kleza/KzBlocks';
import type { CityKeyword, CitySerp, CityHistory } from '@/lib/kleza/city-serp';
import { citySerpSummary, cityQuery } from '@/lib/kleza/city-serp';
import type { Metric } from '@/lib/kleza/metrics';
import { CheckNowButton } from './CheckNowButton';
import { pageSpot, pageSpotLong } from '@/lib/kleza/position';

/** Where a scan came from, for its label: the workbook's scans sit before the checks. */
const fromWorkbook = (serp: CitySerp | CityHistory, i: number) => 'origin' in serp && serp.origin[i] === 'workbook';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Green on the first three results, amber on the rest of page 1, red past it, grey when not in the top 30. */
export function posTone(p: number | null | undefined) {
  if (p == null) return 'p-none';
  return p <= 3 ? 'p-top' : p <= 10 ? 'p-page1' : 'p-far';
}

/** "▲ 4" when it climbed, "▼ 2" when it slipped, "new" / "lost" when it came into or left the top 30. */
export function posMove(now: number | null | undefined, before: number | null | undefined) {
  if (before === undefined) return null;
  if (now == null && before == null) return null;
  if (before == null) return { text: 'new', tone: 'good' };
  if (now == null) return { text: 'lost', tone: 'bad' };
  if (now === before) return null;
  return now < before ? { text: `▲ ${before - now}`, tone: 'good' } : { text: `▼ ${now - before}`, tone: 'bad' };
}

const pathOf = (url?: string) => {
  if (!url) return '';
  try {
    const u = new URL(url);
    return u.pathname === '/' ? 'Home page' : u.pathname;
  } catch {
    return url;
  }
};

function metric(key: string, label: string, value: number | null, prev: number | null, format: Metric['format'], better: Metric['better']): Metric {
  return { key, label, source: 'Google search (Serper)', status: 'live', value, prev, series: [prev, value], format, better };
}

export function SearchRankings({
  serp,
  keywords,
  from,
  domain,
  ready,
}: {
  serp: CitySerp | CityHistory;
  keywords: CityKeyword[];
  from: 'settings' | 'workbook' | null;
  domain: string;
  /** A Serper key is saved in Settings or set on the server. */
  ready: boolean;
}) {
  const listFrom = from === 'settings' ? 'the tracked keywords in Settings' : from === 'workbook' ? 'the city keywords in the imported workbook’s SERP tab' : 'no list yet';
  const button = (
    <CheckNowButton
      domain={domain}
      count={keywords.length}
      disabled={!ready || !keywords.length}
      reason={!ready ? 'Add the Serper API key in Settings first.' : !keywords.length ? 'Add keywords in Settings (Location | Keyword) first.' : undefined}
      shownAt={serp.last?.at}
    />
  );
  const s = citySerpSummary(serp);

  if (!s) {
    return (
      <KzCard title="Google search positions" sub={`${keywords.length} keywords, from ${listFrom}`}>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          Not checked yet. “Check now” searches Google for each keyword with its city, as a customer types it (for example “{keywords[0] ? cityQuery(keywords[0]) : 'home care in Birmingham, MI'}”), and records where {domain} comes up: its position and the page that ranks. About a minute for {keywords.length} keywords; it keeps running if you leave the page.
        </p>
        {button}
      </KzCard>
    );
  }

  const latestDay = serp.scans[s.latest];
  const prevDay = s.prev >= 0 ? serp.scans[s.prev] : null;
  const prevWorkbook = s.prev >= 0 && fromWorkbook(serp, s.prev);
  const was = prevDay ? `${day(prevDay).replace(/, \d{4}$/, '')}${prevWorkbook ? ' (workbook)' : ''}` : 'Prev. check';
  const keywordNames = [...new Set(serp.rows.map((r) => r.keyword))];
  const cities = [...new Set(serp.rows.map((r) => r.location))];
  const cell = (location: string, keyword: string) => serp.rows.find((r) => r.location === location && r.keyword === keyword);
  const half = Math.ceil(cities.length / 2);
  const halves = cities.length > 12 && keywordNames.length <= 5 ? [cities.slice(0, half), cities.slice(half)] : [cities];
  const perKeyword = keywordNames.map((keyword) => {
    const rows = serp.rows.filter((r) => r.keyword === keyword);
    const found = rows.filter((r) => r.positions[s.latest] != null);
    const pages = new Map<string, number>();
    for (const r of found) if (r.url) pages.set(pathOf(r.url), (pages.get(pathOf(r.url)) ?? 0) + 1);
    const page = [...pages.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const avg = found.length ? found.reduce((a, r) => a + (r.positions[s.latest] as number), 0) / found.length : null;
    return { keyword, cities: rows.length, found: found.length, top3: found.filter((r) => (r.positions[s.latest] as number) <= 3).length, avg, page };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="lr-head">
        <p className="foot-note" style={{ margin: 0 }}>
          Google search, checked {day(latestDay)}
          {prevDay ? ` against ${day(prevDay)}${prevWorkbook ? ' (the monthly workbook’s last scan)' : ''}` : ''} · {s.tracked} keywords in {s.locations} cities, from {listFrom}
          {serp.last?.failed.length ? ` · ${serp.last.failed.length} could not be checked last time` : ''}
        </p>
        {button}
      </div>
      <p className="lr-explain">
        <b>How to read it:</b> each keyword is searched on Google with its city, as a customer types it (“{serp.rows[0] ? cityQuery(serp.rows[0]) : ''}”), and the number is
        where {domain} comes up. 1 is the first result and Google shows 10 a page, so <b>13</b> is page 2, 3rd. Lower is better; ▲ green means it climbed since {was}, ▼ red
        that it slipped. “—” means it is not in the first 30 results (3 pages).
      </p>

      <div className="kstrip">
        <KzKpi metric={metric('serpTop3', 'In the top 3 results', s.top3, s.prevTop3, 'int', 'up')} compareShort={was} />
        <KzKpi metric={metric('serpTop10', 'On the first page (top 10)', s.top10, s.prevTop10, 'int', 'up')} compareShort={was} />
        <KzKpi metric={metric('serpFound', 'Found in the top 30', s.found, s.prevFound, 'int', 'up')} compareShort={was} />
        <KzKpi metric={metric('position', 'Average position (when found)', s.average, s.prevAverage, 'pos', 'down')} compareShort={was} />
      </div>

      <KzCard title="By keyword" sub={`Across ${s.locations} cities, checked ${day(latestDay)}`}>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 0 }}>
            <thead>
              <tr>
                <th>Keyword</th>
                <th className="num">Found in</th>
                <th className="num">Top 3 in</th>
                <th className="num">Average position</th>
                <th>Page that ranks most</th>
              </tr>
            </thead>
            <tbody>
              {perKeyword.map((k) => (
                <tr key={k.keyword}>
                  <td>
                    <b>{k.keyword}</b>
                  </td>
                  <td className="num">
                    {k.found} of {k.cities} cities
                  </td>
                  <td className="num">{k.top3}</td>
                  <td className="num">
                    {k.avg == null ? '—' : k.avg.toFixed(1)}
                    {k.avg != null && <span className="pos-spot">{pageSpot(k.avg)}</span>}
                  </td>
                  <td className="muted">{k.page ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Position in every city" sub={`Where ${domain} comes up for each keyword · hover a number for the page that ranks · change against ${was}`}>
        {/* Two tables side by side on a wide screen, so 30 cities need no long scroll. */}
        <div className={`lr-split${halves.length > 1 ? ' n2' : ''}`}>
          {halves.map((group, i) => (
            <div key={i} className="tbl-wrap">
              <table className="tbl lr-grid">
                <thead>
                  <tr>
                    <th>City</th>
                    {keywordNames.map((k) => (
                      <th key={k} className="num">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.map((location) => (
                    <tr key={location}>
                      <td>{location}</td>
                      {keywordNames.map((keyword) => {
                        const r = cell(location, keyword);
                        const now = r?.positions[s.latest] ?? null;
                        const move = posMove(now, s.prev >= 0 ? r?.positions[s.prev] ?? null : undefined);
                        return (
                          <td key={keyword} className="num" title={now == null ? 'Not in the top 30' : [pageSpotLong(now), r?.url].filter(Boolean).join(' · ')}>
                            <span className={`lr-pos ${posTone(now)}`}>{now ?? '—'}</span>
                            {move && <span className={`lr-move ${move.tone}`}>{move.text}</span>}
                            {now != null && <span className="pos-spot">{pageSpot(now)}</span>}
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
          <span className="lr-pos p-top">1–3</span> top 3 <span className="lr-pos p-page1">4–10</span> first page <span className="lr-pos p-far">11+</span> past page 1{' '}
          <span className="lr-pos p-none">—</span> not in the top 30 · 10 results a page, so 32 is page 4, 2nd result
        </p>
      </KzCard>
    </div>
  );
}

/**
 * Local Rankings · Locations, from the Google search check: every city with
 * how many of its keywords come up, in the top 3 and on page 1, and their
 * average position against the check before. Cities not checked yet are
 * listed with the check button.
 */
export function CityLocations({ serp, keywords, domain, ready }: { serp: CitySerp | CityHistory; keywords: CityKeyword[]; domain: string; ready: boolean }) {
  const s = citySerpSummary(serp);
  const cities = [...new Set([...keywords.map((k) => k.location), ...serp.rows.map((r) => r.location)])];
  const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  const rows = cities
    .map((location) => {
      const own = serp.rows.filter((r) => r.location === location);
      const now = s ? own.map((r) => r.positions[s.latest]).filter((p): p is number => p != null) : [];
      const before = s && s.prev >= 0 ? own.map((r) => r.positions[s.prev]).filter((p): p is number => p != null) : [];
      return {
        location,
        keywords: Math.max(own.length, keywords.filter((k) => k.location === location).length),
        checked: Boolean(s && own.length),
        found: now.length,
        top3: now.filter((p) => p <= 3).length,
        top10: now.filter((p) => p <= 10).length,
        average: avg(now),
        prevAverage: s && s.prev >= 0 ? avg(before) : undefined,
      };
    })
    // Best average first; cities with nothing found, then unchecked ones, last.
    .sort((a, b) => Number(!a.checked) - Number(!b.checked) || (a.average ?? 999) - (b.average ?? 999) || a.location.localeCompare(b.location));

  const button = (
    <CheckNowButton
      domain={domain}
      count={keywords.length}
      disabled={!ready || !keywords.length}
      reason={!ready ? 'Add the Serper API key in Settings first.' : !keywords.length ? 'Add keywords in Settings (Location | Keyword) first.' : undefined}
      shownAt={serp.last?.at}
    />
  );
  const latestDay = s ? serp.scans[s.latest] : null;
  const prevDay = s && s.prev >= 0 ? serp.scans[s.prev] : null;

  return (
    <KzCard
      title="Location comparison"
      sub={
        latestDay
          ? `${cities.length} cities · Google search, checked ${day(latestDay)}${prevDay ? ` against ${day(prevDay)}${s && fromWorkbook(serp, s.prev) ? ' (workbook)' : ''}` : ''} · best average first`
          : `${cities.length} cities · not checked on Google search yet`
      }
      right={button}
    >
      <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>City</th>
              <th className="num">Keywords</th>
              <th className="num">Found in top 30</th>
              <th className="num">Top 3</th>
              <th className="num">Top 10</th>
              <th className="num">Avg. position</th>
              <th className="num">Prev. avg.</th>
              <th className="num">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const change = r.average != null && r.prevAverage != null ? r.prevAverage - r.average : null;
              return (
                <tr key={r.location}>
                  <td>
                    <b>{r.location}</b>
                  </td>
                  <td className="num">{r.keywords}</td>
                  <td className="num">{r.checked ? `${r.found} of ${r.keywords}` : '—'}</td>
                  <td className="num">{r.checked ? r.top3 : '—'}</td>
                  <td className="num">{r.checked ? r.top10 : '—'}</td>
                  <td className="num">
                    {r.average == null ? '—' : <span className={`lr-pos ${posTone(Math.round(r.average))}`}>{r.average.toFixed(1)}</span>}
                    {r.average != null && <span className="pos-spot">{pageSpot(r.average)}</span>}
                  </td>
                  <td className="num">{r.prevAverage == null ? '—' : r.prevAverage.toFixed(1)}</td>
                  <td className="num">
                    {change == null || Math.abs(change) < 0.05 ? (
                      '—'
                    ) : (
                      <span className={`lr-move ${change > 0 ? 'good' : 'bad'}`}>
                        {change > 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '10px 0 0' }}>
        {s
          ? '“Found in top 30” counts the city’s keywords where the website is on Google’s first 3 pages. “Avg. position” is the average of those, with its page under it: 10 results a page, so 13 is page 2, 3rd. Lower is better; ▲ means the city climbed since the check before.'
          : `“Check now” searches each keyword on Google from its city and fills in where ${domain} comes up.`}
      </p>
    </KzCard>
  );
}
