'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * Paste or replace the Serper API key that Google rank checks use. The key
 * goes to the server and never comes back: this shows only where the key in
 * use comes from.
 */
export function SerperKey({ saved, fromEnv }: { saved: { length: number; at: string } | null; fromEnv: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const response = await fetch('/api/kleza/settings/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'serper', key }),
    }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response?.ok) {
      setMessage({ tone: 'bad', text: data.error ?? 'Could not save. Try again.' });
      return;
    }
    setKey('');
    setMessage({ tone: 'good', text: 'Saved. Rank checks use this key from now on.' });
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    const response = await fetch('/api/kleza/settings/keys?name=serper', { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    setMessage(response?.ok ? { tone: 'good', text: fromEnv ? 'Removed. The key set on the server applies again.' : 'Removed.' } : { tone: 'bad', text: 'Could not remove. Try again.' });
    router.refresh();
  }

  const when = saved ? new Date(saved.at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return (
    <div className="set-key">
      <p className="set-key-state">
        {saved ? (
          <>
            <span className="pill green">Saved</span> A key is saved here ({saved.length} characters, {when}).
            {fromEnv ? ' It is used instead of the one set on the server.' : ''}
          </>
        ) : fromEnv ? (
          <>
            <span className="pill green">Ready</span> Using the key set on the server. Paste one below to replace it.
          </>
        ) : (
          <>
            <span className="pill gray">Not set up</span> Paste the API key from serper.dev to turn on Google rank checks.
          </>
        )}
      </p>
      <form className="set-key-form" onSubmit={save}>
        <input
          type="password"
          value={key}
          placeholder={saved || fromEnv ? 'Paste a new key to replace it' : 'Paste your Serper API key'}
          autoComplete="off"
          spellCheck={false}
          aria-label="Serper API key"
          onChange={(e) => setKey(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || !key.trim()}>
          {busy ? 'Saving…' : saved || fromEnv ? 'Replace key' : 'Save key'}
        </button>
        {saved && (
          <button className="btn" type="button" disabled={busy} onClick={remove}>
            Remove
          </button>
        )}
      </form>
      {message && <p className={`foot-note ${message.tone}`}>{message.text}</p>}
      <p className="foot-note">
        Each keyword check uses 1 to 3 searches (Google pages 1 – 3). Get or copy the key at serper.dev → API key.
      </p>
    </div>
  );
}
