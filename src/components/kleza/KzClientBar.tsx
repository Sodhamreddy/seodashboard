'use client';

/**
 * The header bar of every client screen, as drawn on the canvas, made real:
 *
 *   - the client comes from the roster (the same list and the same
 *     `seodash_domain` cookie the original top-bar switcher uses), so
 *     choosing one rescopes every screen;
 *   - the month and comparison pickers write `?month=&compare=` into the URL,
 *     so a link or a generated report reproduces the same numbers;
 *   - PDF opens the printable report for this client and period, and
 *     Generate report opens the report builder preset to them.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import type { Month } from '@/lib/kleza/period';

export type BarClient = { name: string; domain: string };

/** "Nov 2026": the full name is in the meta line; the pickers stay narrow. */
const shortLabel = (month: Month) => `${month.short} ${month.key.slice(0, 4)}`;

function initials(name: string) {
  const words = name.replace(/\.[a-z.]+$/i, '').split(/[\s._-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
}

export function KzClientBar({
  clients,
  domain,
  name,
  live,
  month,
  compare,
  options,
  showPeriod = true,
}: {
  clients: BarClient[];
  domain: string;
  name: string;
  /** Any provider returned live data for this client. */
  live: boolean;
  month: Month;
  compare: Month;
  options: Month[];
  /** False on screens whose data is not monthly (AI checks). */
  showPeriod?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  /** What is loading, for the overlay: a client's name or the new period. */
  const [busyLabel, setBusyLabel] = useState('');

  const query = (m: string, c: string) => `month=${m}&compare=${c}`;
  const current = query(month.key, compare.key);

  async function switchClient(next: string) {
    setError('');
    setBusyLabel(clients.find((client) => client.domain === next)?.name ?? next);
    const response = await fetch('/api/domain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ domain: next }),
    }).catch(() => null);
    if (!response?.ok) {
      setError('Could not switch client.');
      setBusyLabel('');
      return;
    }
    startTransition(() => router.refresh());
  }

  function setPeriod(m: string, c: string) {
    // A comparison must be an earlier month; picking a month at or before it
    // moves the comparison to the month before.
    const compareKey = c < m ? c : options[options.findIndex((o) => o.key === m) + 1]?.key ?? c;
    setBusyLabel(options.find((o) => o.key === m)?.label ?? m);
    startTransition(() => router.push(`${pathname}?${query(m, compareKey)}`));
  }

  const listed = clients.some((client) => client.domain === domain);

  const busy = pending && busyLabel;

  return (
    <>
    {busy && (
      <div className="kz-busy" role="status" aria-live="polite">
        <span className="kz-busy-card">
          <span className="kz-spin" aria-hidden="true" />
          Loading {busyLabel}…
        </span>
      </div>
    )}
    <header className="bar" aria-busy={pending}>
      <div className="client">
        <div className="c-logo" aria-hidden="true">
          {initials(name)}
        </div>
        <div>
          <div className="c-row">
            <h1>{name}</h1>
            {live ? <span className="pill green">Live data</span> : <span className="pill gray">No data connected</span>}
          </div>
          <div className="c-meta">
            <span>{domain}</span>
            <span className="dot" />
            <span>{showPeriod ? `${month.label} vs ${compare.label}` : 'Latest checks'}</span>
            {pending && (
              <>
                <span className="dot" />
                <span>Loading…</span>
              </>
            )}
            {error && <span className="bad">{error}</span>}
          </div>
        </div>
      </div>

      <div className="bar-ctrls">
        {clients.length > 0 && (
          <select
            aria-label="Client"
            value={listed ? domain : ''}
            onChange={(event) => switchClient(event.target.value)}
            style={{ maxWidth: 180 }}
          >
            {!listed && (
              <option value="" disabled>
                {domain}
              </option>
            )}
            {clients.map((client) => (
              <option key={client.domain} value={client.domain}>
                {client.name}
              </option>
            ))}
          </select>
        )}
        {showPeriod && (
          <>
            <select aria-label="Reporting month" value={month.key} onChange={(event) => setPeriod(event.target.value, compare.key)}>
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {shortLabel(option)}
                </option>
              ))}
            </select>
            <span className="vs">vs</span>
            <select aria-label="Compare with" value={compare.key} onChange={(event) => setPeriod(month.key, event.target.value)}>
              {options
                .filter((option) => option.key < month.key)
                .map((option) => (
                  <option key={option.key} value={option.key}>
                    {shortLabel(option)}
                  </option>
                ))}
            </select>
          </>
        )}
      </div>

      <div className="actions">
        <a className="btn sm" href={`/client-report?client=${encodeURIComponent(domain)}&${current}&print=1`} target="_blank" rel="noopener">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
          </svg>
          PDF
        </a>
        <Link className="btn sm primary" href={`/workspace/reports?client=${encodeURIComponent(domain)}&${current}`}>
          Generate report
        </Link>
      </div>
    </header>
    </>
  );
}

/** The agency-level header of the admin screens. */
export function KzWorkspaceBar({
  month,
  clientCount,
  actions,
}: {
  month: Month;
  clientCount: number;
  actions?: ReactNode;
}) {
  return (
    <header className="bar">
      <div className="client">
        <div className="c-logo" style={{ background: '#0F172A', color: '#fff' }} aria-hidden="true">
          K
        </div>
        <div>
          <div className="c-row">
            <h1>Kleza · Agency workspace</h1>
            <span className="pill violet">Admin</span>
          </div>
          <div className="c-meta">
            <span>Reporting period: {month.label}</span>
            <span className="dot" />
            <span>
              {clientCount} {clientCount === 1 ? 'client' : 'clients'}
            </span>
          </div>
        </div>
      </div>
      <div className="actions">{actions}</div>
    </header>
  );
}
