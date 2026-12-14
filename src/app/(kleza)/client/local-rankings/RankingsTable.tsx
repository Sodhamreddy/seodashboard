'use client';

/**
 * The Keywords view: every (location, keyword) row with location and movement
 * filters, a search box and a sort — the canvas's filter bar over real rows.
 * Rows arrive fully computed from the server; only filtering happens here.
 */
import { useMemo, useState } from 'react';
import type { RankRow, RankStatus } from './rankings';
import { pageSpot, pageSpotLong } from '@/lib/kleza/position';

type Sort = 'loc' | 'best' | 'gain' | 'drop' | 'kw' | 'clicks';

const STATUS_PILL: Record<RankStatus, string> = {
  Improved: 'pill green',
  Declined: 'pill red',
  Unchanged: 'pill gray',
  New: 'pill blue',
  Lost: 'pill amber',
  'Not ranking': 'pill gray',
};

const STATUS_ORDER: RankStatus[] = ['Improved', 'Declined', 'Unchanged', 'New', 'Lost', 'Not ranking'];

function posText(value: number | null) {
  if (value == null) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** The canvas's position chip: green in the top 3, amber to 10, red beyond, grey when absent; with its page and place under it. */
function Pos({ value }: { value: number | null }) {
  const tone = value == null ? 'pna' : value <= 3 ? 'p1' : value <= 10 ? 'p2' : 'p3';
  const spot = pageSpot(value);
  return (
    <span className="pos-cell" title={pageSpotLong(value) ?? undefined}>
      <span className={`pos ${tone}`}>{posText(value)}</span>
      {spot ? <span className="pos-spot">{spot}</span> : null}
    </span>
  );
}

function Gain({ gain }: { gain: number | null }) {
  if (gain == null) return <span className="chg flat">—</span>;
  if (gain === 0) return <span className="chg flat">0</span>;
  return <span className={gain > 0 ? 'chg good' : 'chg bad'}>{`${gain > 0 ? '▲' : '▼'} ${posText(Math.abs(gain))}`}</span>;
}

const byPosition = (a: RankRow, b: RankRow) => (a.position ?? Infinity) - (b.position ?? Infinity);

export function RankingsTable({
  rows,
  locations,
  prevLabel,
  curLabel,
  searchConsole,
}: {
  rows: RankRow[];
  locations: string[];
  prevLabel: string;
  curLabel: string;
  /** Search Console rows carry clicks and impressions and have no per-run date. */
  searchConsole: boolean;
}) {
  const [loc, setLoc] = useState('All');
  const [status, setStatus] = useState('All');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>(searchConsole ? 'clicks' : 'loc');

  const statuses = STATUS_ORDER.filter((s) => rows.some((row) => row.status === s));

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter(
      (row) =>
        (loc === 'All' || row.location === loc) &&
        (status === 'All' || row.status === status) &&
        (!q || row.keyword.toLowerCase().includes(q) || row.location.toLowerCase().includes(q)),
    );
    const sorted = [...filtered];
    switch (sort) {
      case 'loc':
        sorted.sort((a, b) => a.location.localeCompare(b.location) || byPosition(a, b));
        break;
      case 'best':
        sorted.sort(byPosition);
        break;
      case 'gain':
        sorted.sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity));
        break;
      case 'drop':
        sorted.sort((a, b) => (a.gain ?? Infinity) - (b.gain ?? Infinity));
        break;
      case 'kw':
        sorted.sort((a, b) => a.keyword.localeCompare(b.keyword));
        break;
      case 'clicks':
        sorted.sort((a, b) => (b.clicks ?? 0) - (a.clicks ?? 0) || (b.impressions ?? 0) - (a.impressions ?? 0));
        break;
    }
    return sorted;
  }, [rows, loc, status, query, sort]);

  const avg = (pick: (row: RankRow) => number | null) => {
    const values = shown.map(pick).filter((v): v is number => v != null);
    return values.length ? (values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(1) : '—';
  };
  const improved = shown.filter((row) => row.status === 'Improved').length;
  const declined = shown.filter((row) => row.status === 'Declined').length;

  return (
    <>
      <div className="filters">
        {locations.length > 1 && (
          <label className="fld">
            <span>Location</span>
            <select value={loc} onChange={(event) => setLoc(event.target.value)}>
              <option>All</option>
              {locations.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
        )}
        <label className="fld">
          <span>Movement</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="fld">
          <span>Sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            {searchConsole && <option value="clicks">Most clicks</option>}
            <option value="loc">Location</option>
            <option value="best">Best position</option>
            <option value="gain">Biggest gain</option>
            <option value="drop">Biggest drop</option>
            <option value="kw">Keyword A–Z</option>
          </select>
        </label>
        <label className="fld">
          <span>Search</span>
          <input type="search" placeholder="Keyword or location" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="stats" style={{ marginLeft: 'auto', alignSelf: 'center', gap: 20 }}>
          <div className="stat">
            <b>{avg((row) => row.position)}</b>
            <span>
              avg position ({prevLabel.toLowerCase()} {avg((row) => row.previous)})
            </span>
          </div>
          <div className="stat">
            <b className="good">{improved}</b>
            <span>improved</span>
          </div>
          <div className="stat">
            <b className="bad">{declined}</b>
            <span>declined</span>
          </div>
        </div>
      </div>

      <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Keyword</th>
              <th>Location</th>
              <th className="num">{prevLabel}</th>
              <th className="num">{curLabel}</th>
              <th className="num">Change</th>
              <th>Status</th>
              {searchConsole ? (
                <>
                  <th className="num">Clicks</th>
                  <th className="num">Impressions</th>
                </>
              ) : (
                <th>Checked</th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id}>
                <td>
                  <b>{row.keyword}</b>
                  {row.url && (
                    <div className="foot-note" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={row.url}>
                      {row.url.replace(/^https?:\/\/(www\.)?/, '')}
                    </div>
                  )}
                </td>
                <td>{row.location}</td>
                <td className="num">
                  <Pos value={row.previous} />
                </td>
                <td className="num">
                  <Pos value={row.position} />
                </td>
                <td className="num">
                  <Gain gain={row.gain} />
                </td>
                <td>
                  <span className={STATUS_PILL[row.status]}>{row.status}</span>
                </td>
                {searchConsole ? (
                  <>
                    <td className="num">{(row.clicks ?? 0).toLocaleString('en-US')}</td>
                    <td className="num">{(row.impressions ?? 0).toLocaleString('en-US')}</td>
                  </>
                ) : (
                  <td className="foot-note">{row.checked ?? '—'}</td>
                )}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={searchConsole ? 8 : 7} className="foot-note" style={{ textAlign: 'center', padding: 24 }}>
                  No keywords match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '10px 0 0' }}>
        Showing {shown.length} of {rows.length} · Google shows 10 results a page, so position 32 is page 4, 2nd result · lower is better · ▲ is places gained
        {searchConsole ? ' · Search Console positions are averages over the period (28.9 ≈ 29: page 3, 9th)' : ''}
      </p>
    </>
  );
}
