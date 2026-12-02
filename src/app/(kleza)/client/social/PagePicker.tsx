'use client';

/**
 * When a client has no Facebook Page set: the Pages the Meta token can read,
 * each with "Use for <client>", which saves the Page id on the client (the same
 * field as Settings → Client integrations) and reloads with its figures.
 * A Page shared through a Business Manager is not in that list but can still
 * be read, so its link can be pasted below the table.
 */
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { MetaPage } from '@/lib/providers/meta';

export function PagePicker({ clientId, clientName, pages }: { clientId: string | null; clientName: string; pages: MetaPage[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [, startTransition] = useTransition();

  /** Saves a Page id, username or link on the client; `key` marks the busy button. */
  async function choose(page: string, key: string) {
    if (!clientId || !page.trim()) return;
    setBusy(key);
    setError('');
    const response = await fetch('/api/clients', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: clientId, facebookPageId: page.trim() }),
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
                  <button type="button" className="btn sm" disabled={!clientId || busy !== ''} onClick={() => choose(page.id, page.id)}>
                    {busy === page.id ? 'Saving…' : `Use for ${clientName}`}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="pp-paste"
        onSubmit={(event) => {
          event.preventDefault();
          void choose(link, 'link');
        }}
      >
        <label className="fld">
          <span>Not in the list? Paste {clientName}’s Facebook Page link or ID</span>
          <input
            type="text"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://www.facebook.com/yourpage"
            inputMode="url"
            autoComplete="off"
          />
        </label>
        <button type="submit" className="btn sm" disabled={!clientId || busy !== '' || !link.trim()}>
          {busy === 'link' ? 'Saving…' : 'Use this Page'}
        </button>
      </form>
      {!clientId && (
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          This site is not in the client roster; add it under All clients first.
        </p>
      )}
    </section>
  );
}
