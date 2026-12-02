'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { HOME_PATH } from '@/lib/home';

export function LoginForm({ defaultUsername }: { defaultUsername: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState(defaultUsername);
  const [password, setPassword] = useState('');
  // `?error=1` comes back from the no-JS form POST path.
  const [error, setError] = useState(
    searchParams.get('error') ? 'Incorrect username or password.' : '',
  );
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setError(data.error ?? 'Sign in failed.');
        setPending(false);
        return;
      }

      const next = searchParams.get('next');
      router.replace(next && next.startsWith('/') ? next : HOME_PATH);
      router.refresh();
    } catch {
      setError('Network error — could not reach the server.');
      setPending(false);
    }
  }

  const next = searchParams.get('next') ?? '';

  /*
   * `method`/`action` are the fallback path, not decoration. Without them a
   * submit that lands before React hydrates does a native GET to the current
   * URL, which puts the username and password in the address bar, browser
   * history and server logs. With them, that same submit POSTs to the API
   * route, which answers a form POST with a 303 to the dashboard.
   */
  return (
    <form onSubmit={submit} action="/api/auth/login" method="post" className="kl-form">
      <input type="hidden" name="next" value={next} />

      <div className="kl-field">
        <label htmlFor="username">Username</label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>

      <div className="kl-field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      {error && (
        <p className="kl-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="kl-btn" disabled={pending}>
        {pending && <span className="kl-spin" aria-hidden="true" />}
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
