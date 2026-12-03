'use client';

/**
 * One row per prompt of the latest AI check: was the site cited, where, was
 * it named, and whom the answer cited instead. Filtering only; the rows are
 * computed on the server.
 */
import { useMemo, useState } from 'react';

export type AiResultRow = {
  id: string;
  prompt: string;
  topic?: string;
  cited: boolean;
  /** Rank among the answer's distinct cited sources; null when not cited. */
  position: number | null;
  mentioned: boolean;
  /** Cited domains in order. */
  sources: string[];
  error?: string;
};

type Filter = 'All' | 'Cited' | 'Named' | 'Not visible' | 'Failed';

function matches(row: AiResultRow, filter: Filter) {
  switch (filter) {
    case 'All':
      return true;
    case 'Cited':
      return !row.error && row.cited;
    case 'Named':
      return !row.error && row.mentioned;
    case 'Not visible':
      return !row.error && !row.cited && !row.mentioned;
    case 'Failed':
      return Boolean(row.error);
  }
}

export function AiResultsTable({ rows, promptLabel, domain }: { rows: AiResultRow[]; promptLabel: string; domain: string }) {
  const [filter, setFilter] = useState<Filter>('All');
  const [topic, setTopic] = useState('All');
  const [query, setQuery] = useState('');

  const topics = [...new Set(rows.map((row) => row.topic).filter((t): t is string => Boolean(t)))];
  const failures = rows.some((row) => row.error);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        matches(row, filter) &&
        (topic === 'All' || row.topic === topic) &&
        (!q || row.prompt.toLowerCase().includes(q) || row.sources.some((s) => s.includes(q))),
    );
  }, [rows, filter, topic, query]);

  const ok = shown.filter((row) => !row.error);
  const cited = ok.filter((row) => row.cited).length;
  const named = ok.filter((row) => row.mentioned).length;
  const columns = topics.length ? 6 : 5;

  return (
    <>
      <div className="filters">
        <label className="fld">
          <span>Result</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
            <option>All</option>
            <option>Cited</option>
            <option>Named</option>
            <option>Not visible</option>
            {failures && <option>Failed</option>}
          </select>
        </label>
        {topics.length > 0 && (
          <label className="fld">
            <span>Topic</span>
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option>All</option>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        )}
        <label className="fld">
          <span>Search</span>
          <input type="search" placeholder={`${promptLabel} or source`} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="stats" style={{ marginLeft: 'auto', alignSelf: 'center', gap: 20 }}>
          <div className="stat">
            <b className={cited ? 'good' : undefined}>
              {cited} / {ok.length}
            </b>
            <span>cited</span>
          </div>
          <div className="stat">
            <b>
              {named} / {ok.length}
            </b>
            <span>named</span>
          </div>
        </div>
      </div>

      <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>{promptLabel}</th>
              {topics.length > 0 && <th>Topic</th>}
              <th>Cited</th>
              <th className="num">Position</th>
              <th>Named</th>
              <th>Top sources cited</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => (
              <tr key={`${row.id}-${i}`}>
                <td style={{ minWidth: 260 }}>{row.prompt}</td>
                {topics.length > 0 && <td>{row.topic ?? '—'}</td>}
                <td>
                  {row.error ? (
                    <span className="pill amber" title={row.error}>
                      Check failed
                    </span>
                  ) : row.cited ? (
                    <span className="pill green">Cited</span>
                  ) : (
                    <span className="pill gray">No</span>
                  )}
                </td>
                <td className="num">
                  {row.position != null ? (
                    <span className={`pos ${row.position <= 3 ? 'p1' : row.position <= 10 ? 'p2' : 'p3'}`}>#{row.position}</span>
                  ) : (
                    <span className="pos pna">—</span>
                  )}
                </td>
                <td>{row.error ? '—' : row.mentioned ? <span className="pill blue">Named</span> : <span className="pill gray">No</span>}</td>
                <td>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {[...new Set(row.sources)].slice(0, 3).map((source) => (
                      <span key={source} className="src" style={source === domain || source.endsWith(`.${domain}`) ? { background: '#DCFCE7', color: '#166534' } : undefined}>
                        {source}
                      </span>
                    ))}
                    {row.sources.length > 3 && <span className="foot-note">+{row.sources.length - 3}</span>}
                    {row.sources.length === 0 && <span className="foot-note">{row.error ? '—' : 'No sources cited'}</span>}
                  </div>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={columns} className="foot-note" style={{ textAlign: 'center', padding: 24 }}>
                  Nothing matches these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
