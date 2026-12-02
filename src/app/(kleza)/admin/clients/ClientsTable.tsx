'use client';

/**
 * The roster table of All clients: search, status filter, sort and paging
 * over rows the server already loaded, plus the row actions. View and Ask AI
 * switch the active client (the same cookie the header bar's picker sets)
 * before opening the client's screens.
 */
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { KzChange } from '@/components/kleza/KzBlocks';
import { fmt, type Metric } from '@/lib/kleza/metrics';
import type { ClientRow, ClientStatus } from './load';

const PER_PAGE = 10;

const STATUS_PILL: Record<ClientStatus, string> = {
  'On track': 'pill green',
  'Needs review': 'pill amber',
  'No data': 'pill gray',
};

const SORTS = [
  { value: 'name', label: 'Client name' },
  { value: 'status', label: 'Status (needs review first)' },
  { value: 'users', label: 'Website users' },
  { value: 'clicks', label: 'Google Ads clicks' },
  { value: 'spend', label: 'Google Ads spend' },
  { value: 'position', label: 'Avg. Google position' },
  { value: 'report', label: 'Last report' },
] as const;
type SortKey = (typeof SORTS)[number]['value'];

const STATUS_ORDER: Record<ClientStatus, number> = { 'Needs review': 0, 'On track': 1, 'No data': 2 };

/** Highest first, with clients that have no figure last. */
function byValue(pick: (row: ClientRow) => Metric, ascending = false) {
  return (a: ClientRow, b: ClientRow) => {
    const x = pick(a).status === 'live' ? pick(a).value : null;
    const y = pick(b).status === 'live' ? pick(b).value : null;
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return ascending ? x - y : y - x;
  };
}

const COMPARE: Record<SortKey, (a: ClientRow, b: ClientRow) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name),
  users: byValue((row) => row.users),
  clicks: byValue((row) => row.clicks),
  spend: byValue((row) => row.spend),
  // Position 1 is best.
  position: byValue((row) => row.position, true),
  report: (a, b) => (b.lastReport?.createdAt ?? '').localeCompare(a.lastReport?.createdAt ?? ''),
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const monthShort = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "—" for a figure that is not there; the reason is on hover. */
function NoFigure({ metric, monthLabel }: { metric: Pick<Metric, 'status' | 'note' | 'source'>; monthLabel: string }) {
  const why =
    metric.status !== 'live' ? `${metric.source} not connected — ${metric.note ?? ''}` : `${metric.source} has no figure for ${monthLabel}.`;
  return (
    <span className="ct-none" title={why}>
      —
    </span>
  );
}

/** A figure with its change on the line below. */
function Figure({ metric, sub }: { metric: Metric; sub?: string }) {
  return (
    <span className="ct-fig">
      <b>{fmt(metric)}</b>
      <span>
        {sub && <span className="muted">{sub} · </span>}
        <KzChange metric={metric} />
      </span>
    </span>
  );
}

const DOT: Record<ClientStatus, string> = { 'On track': 'dotg', 'Needs review': 'dotr', 'No data': 'dotb' };

const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

export function ClientsTable({
  rows,
  query,
  monthLabel,
}: {
  rows: ClientRow[];
  /** `month=…&compare=…`, carried into every link. */
  query: string;
  monthLabel: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'All' | ClientStatus>('All');
  const [sort, setSort] = useState<SortKey>('name');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((row) => status === 'All' || row.status === status)
      .filter((row) => !needle || `${row.name} ${row.domain}`.toLowerCase().includes(needle))
      .sort(COMPARE[sort]);
  }, [rows, q, status, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(page, pages - 1);
  const view = filtered.slice(current * PER_PAGE, current * PER_PAGE + PER_PAGE);

  /** Makes `domain` the active client, then opens `href`. */
  async function openAs(domain: string, href: string) {
    setError('');
    setBusy(domain);
    const response = await fetch('/api/domain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ domain }),
    }).catch(() => null);
    if (!response?.ok) {
      setBusy('');
      setError(`Could not switch to ${domain}.`);
      return;
    }
    router.push(href);
  }

  const counts = useMemo(() => {
    const out: Record<'All' | ClientStatus, number> = { All: rows.length, 'Needs review': 0, 'On track': 0, 'No data': 0 };
    for (const row of rows) out[row.status] += 1;
    return out;
  }, [rows]);

  return (
    <section className="card">
      <div className="ct-bar">
        <h3 style={{ margin: 0 }}>Clients</h3>
        <div className="chip-row" role="tablist" aria-label="Filter by status">
          {(['All', 'Needs review', 'On track', 'No data'] as const)
            .filter((option) => option === 'All' || counts[option] > 0)
            .map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={status === option}
                className={status === option ? 'chip-b on' : 'chip-b'}
                onClick={() => {
                  setStatus(option);
                  setPage(0);
                }}
              >
                {option} <span style={{ opacity: 0.7 }}>{counts[option]}</span>
              </button>
            ))}
        </div>
        <div className="ct-tools">
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search clients"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(0);
            }}
          />
          <select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                Sort: {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && (
        <p className="bad" role="alert" style={{ margin: '0 0 10px', fontSize: 13 }}>
          {error}
        </p>
      )}

      <div className="tbl-wrap">
        <table className="tbl ct" style={{ minWidth: 880 }}>
          <thead>
            <tr>
              <th>Client</th>
              <th className="num">Website users</th>
              <th className="num">Google Ads</th>
              <th className="num">Avg. position</th>
              <th className="num">AI answers</th>
              <th>Last report</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {view.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No client matches these filters.
                </td>
              </tr>
            )}
            {view.map((row) => (
              <tr key={row.id} aria-busy={busy === row.domain}>
                <td>
                  <div className="ct-client">
                    <span className="ct-av" aria-hidden="true">
                      {initials(row.name)}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <b>{row.name}</b>
                      <span className="ct-sub" title={row.statusReason}>
                        <span className={DOT[row.status]} style={{ marginTop: 0, width: 7, height: 7 }} />
                        {row.status}
                        <span className="muted">· {row.domain}</span>
                      </span>
                    </span>
                  </div>
                </td>
                <td className="num">
                  {row.users.status === 'live' && row.users.value != null ? (
                    <Figure metric={row.users} />
                  ) : (
                    <NoFigure metric={row.users} monthLabel={monthLabel} />
                  )}
                </td>
                <td className="num">
                  {row.clicks.status === 'live' && row.clicks.value != null ? (
                    <Figure metric={row.clicks} sub={`${fmt(row.spend)} spend`} />
                  ) : (
                    <NoFigure metric={row.clicks} monthLabel={monthLabel} />
                  )}
                </td>
                <td
                  className="num"
                  title={
                    row.position.status === 'live'
                      ? `${row.position.source} · vs ${row.position.prevLabel?.toLowerCase() ?? 'previous check'}`
                      : undefined
                  }
                >
                  {row.position.status === 'live' && row.position.value != null ? (
                    <Figure metric={row.position} />
                  ) : (
                    <NoFigure metric={row.position} monthLabel={monthLabel} />
                  )}
                </td>
                <td className="num">
                  {row.ai.status === 'live' ? (
                    <span className="ct-fig" title={`Latest Gemini check${row.ai.at ? `, ${shortDate(row.ai.at)}` : ''}`}>
                      <b>
                        {row.ai.cited}/{row.ai.checked}
                      </b>
                      <span className="muted">cited</span>
                    </span>
                  ) : (
                    <NoFigure metric={{ status: 'missing', note: row.ai.note, source: 'AI visibility' }} monthLabel={monthLabel} />
                  )}
                </td>
                <td>
                  {row.lastReport ? (
                    <a
                      href={`/client-report?id=${encodeURIComponent(row.lastReport.id)}`}
                      target="_blank"
                      rel="noopener"
                      title={`For ${monthShort(row.lastReport.month)}`}
                    >
                      {shortDate(row.lastReport.createdAt)}
                    </a>
                  ) : (
                    <span className="ct-none">—</span>
                  )}
                </td>
                <td>
                  <div className="ct-actions">
                    <button
                      type="button"
                      className="btn sm"
                      disabled={!!busy}
                      onClick={() => openAs(row.domain, `/client/overview?${query}`)}
                    >
                      {busy === row.domain ? 'Opening…' : 'Open'}
                    </button>
                    <a
                      className="ct-icon"
                      href={`/client-report?client=${encodeURIComponent(row.domain)}&${query}`}
                      target="_blank"
                      rel="noopener"
                      aria-label={`${row.name} report`}
                      title="Report"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M8 13h8M8 17h8" />
                      </svg>
                    </a>
                    <button
                      type="button"
                      className="ct-icon"
                      disabled={!!busy}
                      onClick={() => openAs(row.domain, `/workspace/analyst?${query}`)}
                      aria-label={`Ask AI about ${row.name}`}
                      title="Ask AI"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn sm" onClick={() => setPage(Math.max(0, current - 1))} disabled={current === 0}>
            Previous
          </button>
          <span className="foot-note">
            Page {current + 1} of {pages}
          </span>
          <button
            type="button"
            className="btn sm"
            onClick={() => setPage(Math.min(pages - 1, current + 1))}
            disabled={current >= pages - 1}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
