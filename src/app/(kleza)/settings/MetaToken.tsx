'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Live = { ok: true; name: string; expires: string | null; missing: string[] } | { ok: false; error: string } | null;

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Paste or replace the Facebook access token that Social Media reads
 * Facebook and Instagram with. Facebook checks the token before it is kept;
 * the token never comes back to the browser, only whose it is, when it runs
 * out and whether it works right now (`live`, checked as Settings opens).
 */
export function MetaToken({
  saved,
  fromEnv,
  live,
}: {
  saved: { at: string; label?: string; expires?: string | null } | null;
  fromEnv: boolean;
  live: Live;
}) {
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
      body: JSON.stringify({ name: 'meta', key }),
    }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { error?: string; name?: string; expires?: string | null; missing?: string[] };
    setBusy(false);
    if (!response?.ok) {
      setMessage({ tone: 'bad', text: data.error ?? 'Could not save. Try again.' });
      return;
    }
    setKey('');
    const until = data.expires ? ` It runs out on ${day(data.expires)}.` : '';
    const missing = data.missing?.length ? ` It is missing these permissions: ${data.missing.join(', ')}.` : '';
    setMessage({ tone: missing ? 'bad' : 'good', text: `Saved and working for ${data.name}. Social Media uses it from now on.${until}${missing}` });
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    const response = await fetch('/api/kleza/settings/keys?name=meta', { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    setMessage(
      response?.ok
        ? { tone: 'good', text: fromEnv ? 'Removed. The token set on the server applies again.' : 'Removed.' }
        : { tone: 'bad', text: 'Could not remove. Try again.' },
    );
    router.refresh();
  }

  const source = saved ? `pasted here on ${day(saved.at)}` : 'set on the server';
  const daysLeft = live?.ok && live.expires ? Math.floor((new Date(live.expires).getTime() - Date.now()) / 86_400_000) : null;

  return (
    <div className="set-key">
      <p className="set-key-state">
        {!saved && !fromEnv ? (
          <>
            <span className="pill gray">Not set up</span> Paste a Facebook access token to turn on Facebook and Instagram figures.
          </>
        ) : live?.ok ? (
          <>
            <span className={daysLeft != null && daysLeft <= 14 ? 'pill amber' : 'pill green'}>Working</span>
            <span>
              Connected as <b>{live.name}</b> ({source}).{' '}
              {live.expires ? (daysLeft != null && daysLeft <= 14 ? `Runs out in ${Math.max(daysLeft, 0)} days, on ${day(live.expires)}: paste a new one soon.` : `Runs out on ${day(live.expires)}.`) : 'Does not run out.'}
            </span>
          </>
        ) : (
          <>
            <span className="pill red">Not working</span>
            <span>
              The token {source} no longer works. {live?.error} Paste a new one below.
            </span>
          </>
        )}
      </p>
      {live?.ok && live.missing.length > 0 && (
        <p className="foot-note bad" style={{ margin: '0 0 12px' }}>
          This token is missing permissions Social Media needs: {live.missing.join(', ')}. Generate a new one with them ticked.
        </p>
      )}
      <form className="set-key-form" onSubmit={save}>
        <input
          type="password"
          value={key}
          placeholder={saved || fromEnv ? 'Paste a new token to replace it' : 'Paste the Facebook access token'}
          autoComplete="off"
          spellCheck={false}
          aria-label="Facebook access token"
          onChange={(e) => setKey(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || !key.trim()}>
          {busy ? 'Checking…' : saved || fromEnv ? 'Replace token' : 'Save token'}
        </button>
        {saved && (
          <button className="btn" type="button" disabled={busy} onClick={remove}>
            Remove
          </button>
        )}
      </form>
      {message && <p className={`foot-note ${message.tone}`}>{message.text}</p>}
      <p className="foot-note">
        Facebook checks the token before it is saved. Get one in Meta Business Settings → Users → System users → Generate new token (it does not
        run out), with pages_show_list, pages_read_engagement, read_insights, instagram_basic, instagram_manage_insights and ads_read ticked.
      </p>
    </div>
  );
}
