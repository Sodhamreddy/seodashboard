/**
 * Local Rankings · Google search: each city keyword searched on Google from
 * its city (through Serper), and where the client's website came in — its
 * position in the results and the page that ranked. Checked when someone
 * clicks "Check now" (lib/kleza/city-serp). Server component.
 */
import { KzCard } from '@/components/kleza/KzBlocks';
import { KzKpi } from '@/components/kleza/KzBlocks';
import type { CityKeyword, CitySerp } from '@/lib/kleza/city-serp';
import { citySerpSummary } from '@/lib/kleza/city-serp';
import type { Metric } from '@/lib/kleza/metrics';
import { CheckNowButton } from './CheckNowButton';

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
  serp: CitySerp;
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
    />
  );
  const s = citySerpSummary(serp);

  if (!s) {
    return (
      <KzCard title="Google search positions" sub={`${keywords.length} keywords, from ${listFrom}`}>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          Not checked yet. “Check now” searches each keyword on Google from its city and records where {domain} comes up (its position, and the page that ranks). About a minute for {keywords.length} keywords; one Serper search each.
        </p>
        {button}
      </KzCard>
    );
  }

  const latestDay = serp.scans[s.latest];
  const prevDay = s.prev >= 0 ? serp.scans[s.prev] : null;
  const was = prevDay ? day(prevDay).replace(/, \d{4}$/, '') : 'Prev. check';
  const keywordNames = [...new Set(serp.rows.map((r) => r.keyword))];
  const cities = [...new Set(serp.rows.map((r) => r.location))];
  const cell = (location: string, keyword: string) => serp.rows.find((r) => r.location === location && r.keyword === keyword);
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
          {prevDay ? ` against ${day(prevDay)}` : ''} · {s.tracked} keywords in {s.locations} cities, from {listFrom} · position 1 is the first result
          {serp.last?.failed.length ? ` · ${serp.last.failed.length} could not be checked last time` : ''}
        </p>
        {button}
      </div>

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
                  <td className="num">{k.avg == null ? '—' : k.avg.toFixed(1)}</td>
                  <td className="muted">{k.page ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Position in every city" sub={`Where ${domain} comes up for each keyword · hover a number for the page that ranks · change against ${was}`}>
        <div className="tbl-wrap">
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
              {cities.map((location) => (
                <tr key={location}>
                  <td>{location}</td>
                  {keywordNames.map((keyword) => {
                    const r = cell(location, keyword);
                    const now = r?.positions[s.latest] ?? null;
                    const move = posMove(now, s.prev >= 0 ? r?.positions[s.prev] ?? null : undefined);
                    return (
                      <td key={keyword} className="num" title={r?.url ? `${pathOf(r.url)} · ${r.url}` : now == null ? 'Not in the top 30' : undefined}>
                        <span className={`lr-pos ${posTone(now)}`}>{now ?? '—'}</span>
                        {move && <span className={`lr-move ${move.tone}`}>{move.text}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sh-legend">
          <span className="lr-pos p-top">1–3</span> top 3 <span className="lr-pos p-page1">4–10</span> first page <span className="lr-pos p-far">11+</span> past page 1{' '}
          <span className="lr-pos p-none">—</span> not in the top 30
        </p>
      </KzCard>
    </div>
  );
}
