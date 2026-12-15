'use client';

/**
 * The header bar of every client screen, as drawn on the canvas, made real:
 *
 *   - the client comes from the roster (the same list and the same
 *     `seodash_domain` cookie the original top-bar switcher uses), so
 *     choosing one rescopes every screen;
 *   - the period is a month against another month, or a range of months
 *     (the last 3, 6 or 12, the year to date, or any From–To) against the
 *     range of the same length just before it; the pickers write
 *     `?month=&compare=` into the URL, so a link or a generated report
 *     reproduces the same numbers;
 *   - PDF opens the printable report for this client and period, and
 *     Generate report opens the report builder preset to them.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { isRange, lastMonthOf, LONGEST_RANGE, monthOf, previousPeriod, rangeOf, shiftMonth, type Month } from '@/lib/kleza/period';
import { KzPdfButton } from './KzPdfButton';

export type BarClient = { name: string; domain: string };

/** "Nov 2026": the full name is in the meta line; the pickers stay narrow. */
const shortLabel = (month: Month) => `${month.short} ${month.key.slice(0, 4)}`;

type Mode = 'month' | 'last3' | 'last6' | 'last12' | 'ytd' | 'custom';
const MODES: { mode: Mode; label: string }[] = [
  { mode: 'month', label: 'Month' },
  { mode: 'last3', label: 'Last 3 months' },
  { mode: 'last6', label: 'Last 6 months' },
  { mode: 'last12', label: 'Last 12 months' },
  { mode: 'ytd', label: 'Year to date' },
  { mode: 'custom', label: 'Custom range' },
];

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
    // A new reporting month is compared with the month before it (November →
    // October). Only the "Compare with" picker chooses another earlier month.
    const before = options[options.findIndex((o) => o.key === m) + 1]?.key;
    const compareKey = m !== month.key ? (before ?? c) : c < m ? c : (before ?? c);
    setBusyLabel(options.find((o) => o.key === m)?.label ?? m);
    startTransition(() => router.push(`${pathname}?${query(m, compareKey)}`));
  }

  /* ── Ranges ─────────────────────────────────────────────────────────── */
  // Counted from the latest month the server offers, not this browser's clock.
  const latest = options[0]?.key ?? month.key;
  const earliest = options[options.length - 1]?.key ?? month.key;
  const lastN = (n: number) => rangeOf(shiftMonth(latest, n - 1), latest);
  const ytd = rangeOf(`${latest.slice(0, 4)}-01`, latest);
  // Picking "Custom range" keeps From/To open even when the range happens to match a quick choice.
  const [customOpen, setCustomOpen] = useState(false);
  const mode: Mode = customOpen && isRange(month)
    ? 'custom'
    : !isRange(month)
    ? 'month'
    : month.key === lastN(3).key
      ? 'last3'
      : month.key === lastN(6).key
        ? 'last6'
        : month.key === lastN(12).key
          ? 'last12'
          : month.key === ytd.key
            ? 'ytd'
            : 'custom';
  /** A range is always compared with the range of the same length just before it. */
  function goTo(next: Month) {
    setBusyLabel(next.months.length >= 6 ? `${next.label}. The first time, a long range can take up to a minute` : next.label);
    startTransition(() => router.push(`${pathname}?${query(next.key, previousPeriod(next).key)}`));
  }

  function setMode(next: Mode) {
    setCustomOpen(next === 'custom');
    if (next === 'custom' && isRange(month)) return;
    if (next === 'month') return goTo(monthOf(lastMonthOf(month)));
    if (next === 'ytd') return goTo(ytd);
    if (next === 'custom') return goTo(isRange(month) ? month : lastN(3));
    goTo(lastN(next === 'last3' ? 3 : next === 'last6' ? 6 : 12));
  }

  /** A From or To pick: the other end moves, keeping the range's length, when it would run backwards or past the longest allowed. */
  function setEnd(end: 'from' | 'to', key: string) {
    let from = end === 'from' ? key : month.months[0];
    let to = end === 'to' ? key : lastMonthOf(month);
    if (from > to) {
      const length = month.months.length;
      if (end === 'from') to = shiftMonth(from, -(length - 1));
      else from = shiftMonth(to, length - 1);
    }
    if (rangeOf(from, to).months.length > LONGEST_RANGE) {
      if (end === 'from') to = shiftMonth(from, -(LONGEST_RANGE - 1));
      else from = shiftMonth(to, LONGEST_RANGE - 1);
    }
    goTo(rangeOf(from < earliest ? earliest : from, to > latest ? latest : to));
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
            {live ? <span className="pill green">Live data</span> : <span className="pill gray admin-only">No data connected</span>}
          </div>
          <div className="c-meta">
            <span>{domain}</span>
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
            className="admin-only"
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
            <select aria-label="Period" value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
              {MODES.filter((m) => m.mode !== 'ytd' || ytd.months.length > 1).map((m) => (
                <option key={m.mode} value={m.mode}>
                  {m.label}
                </option>
              ))}
            </select>
            {mode === 'month' ? (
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
                  {[...options.filter((option) => option.key < month.key), ...(options.some((o) => o.key === compare.key) ? [] : [compare])].map((option) => (
                    <option key={option.key} value={option.key}>
                      {shortLabel(option)}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                {mode === 'custom' && (
                  <>
                    <select aria-label="From month" value={month.months[0]} onChange={(event) => setEnd('from', event.target.value)}>
                      {options.map((option) => (
                        <option key={option.key} value={option.key}>
                          {shortLabel(option)}
                        </option>
                      ))}
                    </select>
                    <span className="vs">to</span>
                    <select aria-label="To month" value={lastMonthOf(month)} onChange={(event) => setEnd('to', event.target.value)}>
                      {options.map((option) => (
                        <option key={option.key} value={option.key}>
                          {shortLabel(option)}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>

      <div className="actions">
        <KzPdfButton href={`/api/kleza/report-pdf?client=${encodeURIComponent(domain)}&${current}`}>PDF</KzPdfButton>
        <Link className="btn sm primary admin-only" href={`/workspace/reports?client=${encodeURIComponent(domain)}&${current}`}>
          Generate report
        </Link>
        {/* A client login reads the report for the same period instead. */}
        <Link className="btn sm primary client-only" href={`/client-report?client=${encodeURIComponent(domain)}&${current}`}>
          View report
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
        <div className="c-logo" style={{ background: '#fff', border: '1px solid #E2E8F0' }} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file */}
          <img src="/brand/kleza-mark.png" alt="" width={34} height={18} />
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
