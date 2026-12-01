'use client';

/**
 * The agency header of All clients: the workspace bar with the reporting
 * month pickers (written into `?month=&compare=`), Import Excel, and an
 * "Add client" form that saves to the roster and reloads the figures.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { KzWorkspaceBar } from '@/components/kleza/KzClientBar';
import type { Month } from '@/lib/kleza/period';

const shortLabel = (month: Month) => `${month.short} ${month.key.slice(0, 4)}`;

export function ClientsHeader({
  month,
  compare,
  options,
  clientCount,
}: {
  month: Month;
  compare: Month;
  options: Month[];
  clientCount: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');

  function setPeriod(m: string, c: string) {
    // The comparison must be an earlier month; otherwise use the month before.
    const compareKey = c < m ? c : (options[options.findIndex((o) => o.key === m) + 1]?.key ?? c);
    startTransition(() => router.push(`${pathname}?month=${m}&compare=${compareKey}`));
  }

  async function addClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    const response = await fetch('/api/clients', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, domain }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { error?: string; client?: { name: string } } | null;
    setSaving(false);
    if (!response?.ok) {
      setError(body?.error ?? 'Could not add the client.');
      return;
    }
    setAdded(body?.client?.name ?? name);
    setName('');
    setDomain('');
    setAdding(false);
    startTransition(() => router.refresh());
  }

  return (
    <>
      <KzWorkspaceBar
        month={month}
        clientCount={clientCount}
        actions={
          <>
            <div className="bar-ctrls" aria-busy={pending}>
              {pending && <span className="foot-note">Loading…</span>}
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
            </div>
            <button
              type="button"
              className="btn sm primary"
              aria-expanded={adding}
              onClick={() => {
                setAdding((open) => !open);
                setError('');
                setAdded('');
              }}
            >
              Add client
            </button>
            <Link className="btn sm" href="/admin/import">
              Import Excel
            </Link>
          </>
        }
      />

      {adding && (
        <form className="card" onSubmit={addClient} aria-label="Add a client">
          <div className="card-h">
            <div>
              <h3>Add a client</h3>
              <div className="card-sub">
                Saved to the roster. Then set its GA4 property and Google Ads account under{' '}
                <Link href="/settings">Settings</Link> so its figures can load.
              </div>
            </div>
          </div>
          <div className="filters" style={{ margin: 0 }}>
            <label className="fld">
              <span>Client name</span>
              <input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="Business name" required />
            </label>
            <label className="fld">
              <span>Website</span>
              <input type="text" value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" required />
            </label>
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save client'}
            </button>
            <button type="button" className="btn" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
          {error && (
            <p className="bad" role="alert" style={{ margin: '10px 0 0', fontSize: 13 }}>
              {error}
            </p>
          )}
        </form>
      )}

      {added && !adding && (
        <p className="foot-note" role="status" style={{ margin: 0 }}>
          Added {added} to the roster.{' '}
          <Link href="/settings">Connect its accounts in Settings</Link>.
        </p>
      )}
    </>
  );
}
