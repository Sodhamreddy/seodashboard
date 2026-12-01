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

/** "—" for a figure that is not there, saying why on hover. */
function NoFigure({ metric, monthLabel }: { metric: Pick<Metric, 'status' | 'note' | 'source'>; monthLabel: string }) {
  if (metric.status !== 'live') {
    return (
      <span title={metric.note} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        <span className="muted">—</span>
        <span className="pill gray">Not connected</span>
      </span>
    );
  }
  return (
    <span className="muted" title={`${metric.source} has no figure for ${monthLabel}.`}>
      —
    </span>
  );
}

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

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Clients</h3>
          <div className="card-sub">{monthLabel} figures for every client in the roster · “—” means no figure, never zero</div>
        </div>
      </div>

      <div className="filters">
        <label className="fld">
          <span>Search clients</span>
          <input
            type="search"
            placeholder="Name or website"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="fld">
          <span>Status</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as 'All' | ClientStatus);
              setPage(0);
            }}
          >
            <option>All</option>
            <option>On track</option>
            <option>Needs review</option>
            <option>No data</option>
          </select>
        </label>
        <label className="fld">
          <span>Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <span className="foot-note" style={{ alignSelf: 'center' }}>
          {filtered.length} of {rows.length} {rows.length === 1 ? 'client' : 'clients'}
        </span>
        {error && (
          <span className="bad" role="alert" style={{ alignSelf: 'center', fontSize: 13 }}>
            {error}
          </span>
        )}
      </div>

      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 1120 }}>
          <thead>
            <tr>
              <th>Client</th>
              <th className="num">Website users</th>
              <th>Google Ads</th>
              <th className="num">Avg. position</th>
              <th>AI visibility</th>
              <th>Status</th>
              <th>Last report</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {view.length === 0 && (
              <tr>
                <td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No client matches these filters.
                </td>
              </tr>
            )}
            {view.map((row) => (
              <tr key={row.id} aria-busy={busy === row.domain}>
                <td>
                  <b>{row.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {row.domain}
                  </div>
                </td>
                <td className="num">
                  {row.users.status === 'live' && row.users.value != null ? (
                    <>
                      <b>{fmt(row.users)}</b> <KzChange metric={row.users} />
                    </>
                  ) : (
                    <NoFigure metric={row.users} monthLabel={monthLabel} />
                  )}
                </td>
                <td>
                  {row.clicks.status === 'live' && row.clicks.value != null ? (
                    <>
                      <b>{fmt(row.clicks)}</b> clicks · {fmt(row.spend)} <KzChange metric={row.clicks} />
                    </>
                  ) : (
                    <NoFigure metric={row.clicks} monthLabel={monthLabel} />
                  )}
                </td>
                <td className="num">
                  {row.position.status === 'live' && row.position.value != null ? (
                    <span title={`${row.position.source} · compared with the ${row.position.prevLabel?.toLowerCase() ?? 'previous check'}`}>
                      <b>{fmt(row.position)}</b> <KzChange metric={row.position} />
                    </span>
                  ) : (
                    <NoFigure metric={row.position} monthLabel={monthLabel} />
                  )}
                </td>
                <td>
                  {row.ai.status === 'live' ? (
                    <span title={`Latest Gemini check${row.ai.at ? `, ${shortDate(row.ai.at)}` : ''}`}>
                      <b>
                        {row.ai.cited} of {row.ai.checked}
                      </b>{' '}
                      <span className="muted">cited</span>
                    </span>
                  ) : (
                    <NoFigure metric={{ status: 'missing', note: row.ai.note, source: 'AI visibility' }} monthLabel={monthLabel} />
                  )}
                </td>
                <td>
                  <span className={STATUS_PILL[row.status]} title={row.statusReason}>
                    {row.status}
                  </span>
                </td>
                <td>
                  {row.lastReport ? (
                    <>
                      <a href={`/client-report?id=${encodeURIComponent(row.lastReport.id)}`} target="_blank" rel="noopener">
                        {shortDate(row.lastReport.createdAt)}
                      </a>
                      <div className="muted" style={{ fontSize: 12 }}>
                        for {monthShort(row.lastReport.month)}
                      </div>
                    </>
                  ) : (
                    <span className="muted">None yet</span>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={!!busy}
                      onClick={() => openAs(row.domain, `/client/overview?${query}`)}
                    >
                      View
                    </button>
                    <a
                      className="btn sm"
                      href={`/client-report?client=${encodeURIComponent(row.domain)}&${query}`}
                      target="_blank"
                      rel="noopener"
                    >
                      Report
                    </a>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={!!busy}
                      onClick={() => openAs(row.domain, `/workspace/analyst?${query}`)}
                    >
                      Ask AI
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn sm" onClick={() => setPage(Math.max(0, current - 1))} disabled={current === 0}>
          Previous
        </button>
        <span className="foot-note">
          Page {current + 1} of {pages}
        </span>
        <button type="button" className="btn sm" onClick={() => setPage(Math.min(pages - 1, current + 1))} disabled={current >= pages - 1}>
          Next
        </button>
      </div>
    </section>
  );
}
