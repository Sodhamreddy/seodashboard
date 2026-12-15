'use client';

/**
 * All Clients → Client logins: a username and password per client, so the
 * client can sign in and see its own dashboard only (every client screen and
 * its report, with none of the admin tools). The figures are the admin's own,
 * so whatever the admin imports or changes shows to the client too.
 *
 * Passwords are kept as hashes, so a new one is shown once, here, to pass on.
 */
import { useState, type FormEvent } from 'react';
import { KzCard } from '@/components/kleza/KzBlocks';

type Login = { username: string; domain: string; createdAt: string };
type Client = { name: string; domain: string };

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

/** "assuredhomenursing" from assuredhomenursing.com: a first suggestion. */
const suggestName = (domain: string) => domain.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9._-]/gi, '').toLowerCase();

/** 12 characters with no look-alikes (no 0/O, 1/l/I). */
function makePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function ClientLogins({ clients, logins: initial }: { clients: Client[]; logins: Login[] }) {
  const [logins, setLogins] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The details just saved, to pass on to the client. */
  const [shown, setShown] = useState<{ domain: string; username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function open(client: Client) {
    const current = logins.find((l) => l.domain === client.domain);
    setEditing(client.domain);
    setUsername(current?.username ?? suggestName(client.domain));
    setPassword(makePassword());
    setError('');
    setShown(null);
  }

  async function send(method: 'POST' | 'DELETE', body: Record<string, string>) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/clients/logins', {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as { logins?: Login[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not save (${response.status}).`);
      if (data.logins) setLogins(data.logins);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent, domain: string) {
    event.preventDefault();
    if (await send('POST', { domain, username, password })) {
      setShown({ domain, username: username.trim().toLowerCase(), password });
      setEditing(null);
      setCopied(false);
    }
  }

  async function remove(client: Client) {
    if (!window.confirm(`Remove ${client.name}’s login? They will be signed out and can no longer sign in.`)) return;
    if (await send('DELETE', { domain: client.domain })) {
      if (shown?.domain === client.domain) setShown(null);
    }
  }

  const signInUrl = typeof window === 'undefined' ? '/login' : `${window.location.origin}/login`;
  const message = (s: { username: string; password: string }) =>
    `Your marketing dashboard: ${signInUrl}\nUsername: ${s.username}\nPassword: ${s.password}`;

  return (
    <KzCard
      title="Client logins"
      sub="Each login opens that client’s own dashboard and reports only, with no admin tools. Changes you make here show for them too."
    >
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Client</th>
              <th>Login</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => {
              const login = logins.find((l) => l.domain === client.domain);
              const isOpen = editing === client.domain;
              const justSaved = shown?.domain === client.domain;
              return (
                <tr key={client.domain}>
                  <td>
                    <b>{client.name}</b>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {client.domain}
                    </div>
                  </td>
                  <td>
                    {isOpen ? (
                      <form onSubmit={(event) => save(event, client.domain)} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
                        <label className="fld">
                          <span>Username</span>
                          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="off" required minLength={3} maxLength={60} />
                        </label>
                        <label className="fld">
                          <span>Password</span>
                          <input value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required minLength={8} />
                        </label>
                        <button type="button" className="btn sm" onClick={() => setPassword(makePassword())}>
                          New password
                        </button>
                        <button type="submit" className="btn sm primary" disabled={busy}>
                          {busy ? 'Saving…' : 'Save'}
                        </button>
                        <button type="button" className="btn sm" onClick={() => setEditing(null)} disabled={busy}>
                          Cancel
                        </button>
                        {error && (
                          <span className="bad" style={{ flexBasis: '100%' }}>
                            {error}
                          </span>
                        )}
                      </form>
                    ) : justSaved && shown ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span>
                          <span className="pill green">Saved</span> Send these to {client.name}. The password is not shown again.
                        </span>
                        <pre className="cl-msg">{message(shown)}</pre>
                        <span>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => navigator.clipboard?.writeText(message(shown)).then(() => setCopied(true))}
                          >
                            {copied ? 'Copied' : 'Copy'}
                          </button>
                        </span>
                      </div>
                    ) : login ? (
                      <span>
                        <b>{login.username}</b> <span className="muted">· since {day(login.createdAt)}</span>
                      </span>
                    ) : (
                      <span className="muted">No login</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {!isOpen && (
                      <>
                        <button type="button" className="btn sm" onClick={() => open(client)}>
                          {login ? 'New password' : 'Give a login'}
                        </button>
                        {login && (
                          <>
                            {' '}
                            <button type="button" className="btn sm" onClick={() => remove(client)} disabled={busy}>
                              Remove
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error && !editing && <p className="bad">{error}</p>}
    </KzCard>
  );
}
