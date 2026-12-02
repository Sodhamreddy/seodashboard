'use client';

/**
 * When a client has no Facebook Page set: the Pages the Meta token can read,
 * each with "Use for <client>", which saves the Page id on the client (the same
 * field as Settings → Client integrations) and reloads with its figures.
 */
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { MetaPage } from '@/lib/providers/meta';

export function PagePicker({ clientId, clientName, pages }: { clientId: string | null; clientName: string; pages: MetaPage[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [, startTransition] = useTransition();

  async function choose(page: MetaPage) {
    if (!clientId) return;
    setBusy(page.id);
    setError('');
    const response = await fetch('/api/clients', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: clientId, facebookPageId: page.id }),
    }).catch(() => null);
    if (!response?.ok) {
      setBusy('');
      setError('Could not save the Page for this client.');
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Pick {clientName}’s Facebook Page</h3>
          <div className="card-sub">Pages the Meta token can read · its linked Instagram account comes with it</div>
        </div>
      </div>
      {error && (
        <p className="bad" role="alert" style={{ margin: '0 0 10px' }}>
          {error}
        </p>
      )}
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th>Page</th>
              <th>Website</th>
              <th>Instagram</th>
              <th aria-label="Action" />
            </tr>
          </thead>
          <tbody>
            {pages.map((page) => (
              <tr key={page.id}>
                <td>
                  <b>{page.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {page.id}
                  </div>
                </td>
                <td className="muted" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {page.website.split(/[,\s]+/)[0] || '—'}
                </td>
                <td>{page.instagram ? `@${page.instagram.username}` : <span className="muted">—</span>}</td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="btn sm" disabled={!clientId || busy !== ''} onClick={() => choose(page)}>
                    {busy === page.id ? 'Saving…' : `Use for ${clientName}`}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!clientId && (
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          This site is not in the client roster; add it under All clients first.
        </p>
      )}
    </section>
  );
}
