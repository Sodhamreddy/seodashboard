'use client';

/**
 * "Check now": starts a check of every city keyword on Google search
 * (Serper). The check runs on the server, so leaving this tab or screen does
 * not stop it: the button asks the server where it has got to when it
 * appears, follows it with a count of keywords done and a countdown, and
 * reloads the screen with the new positions when it ends.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import type { CitySerpProgress } from '@/lib/kleza/city-serp';

/** How often a running check is asked about. */
const POLL_MS = 2000;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function CheckNowButton({
  domain,
  count,
  disabled,
  reason,
  shownAt,
}: {
  domain: string;
  count: number;
  disabled?: boolean;
  reason?: string;
  /** The saved check this screen shows (its `last.at`): a check that ended since is loaded in. */
  shownAt?: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<CitySerpProgress | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean; signIn?: boolean } | null>(null);
  const [starting, setStarting] = useState(false);
  /** When the last answer came, so the countdown runs down between polls. */
  const [heardAt, setHeardAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [, startTransition] = useTransition();
  const following = useRef(false);
  const shown = useRef(shownAt);
  shown.current = shownAt;

  const hear = useCallback(
    (next: CitySerpProgress | null, fresh: boolean) => {
      setHeardAt(Date.now());
      if (next?.running) {
        following.current = true;
        setProgress(next);
        return;
      }
      setProgress(null);
      const done = (p: CitySerpProgress) =>
        `Done: checked ${p.checked ?? 0} keywords; the website came up in the first 30 results for ${p.found}${p.failed ? `; ${p.failed} could not be checked` : ''}.`;
      if (!fresh || !following.current) {
        // Arriving after a check ended: the tab was left mid-check, or the reload that shows it put this button somewhere new.
        if (!next || next.running) return;
        if (next.error) setMessage({ text: `The last check failed: ${next.error}`, bad: true });
        else if (next.savedAt && next.savedAt !== shown.current) {
          // The screen does not show it yet: load it in.
          setMessage({ text: done(next) });
          startTransition(() => router.refresh());
        } else if (next.finishedAt && Date.now() - Date.parse(next.finishedAt) < 120_000) {
          // It does, and it is just in: still say how it went.
          setMessage({ text: done(next) });
        }
        return;
      }
      following.current = false;
      if (next?.error) {
        setMessage({ text: next.error, bad: true });
        return;
      }
      if (next) setMessage({ text: done(next) });
      startTransition(() => router.refresh());
    },
    [router],
  );

  // On arrival: is a check for this client already running (started here earlier, or by someone else)?
  useEffect(() => {
    let live = true;
    following.current = false;
    setProgress(null);
    fetch(`/api/kleza/rankings/check?client=${encodeURIComponent(domain)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((body: { progress?: CitySerpProgress | null }) => live && hear(body.progress ?? null, false))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [domain, hear]);

  // While one runs: ask every two seconds, and tick the countdown every second.
  const running = Boolean(progress?.running);
  useEffect(() => {
    if (!running) return;
    const poll = setInterval(() => {
      fetch(`/api/kleza/rankings/check?client=${encodeURIComponent(domain)}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((body: { progress?: CitySerpProgress | null }) => hear(body.progress ?? null, true))
        .catch(() => undefined);
    }, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [running, domain, hear]);

  async function run() {
    setStarting(true);
    setMessage(null);
    try {
      const response = await fetch('/api/kleza/rankings/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client: domain }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; progress?: CitySerpProgress | null } | null;
      // The session ran out while the page stayed open (sign-ins last 12 hours): nothing was checked.
      if (response.status === 401) {
        setMessage({ text: 'Your sign-in has expired, so the check did not start.', bad: true, signIn: true });
        return;
      }
      if (!response.ok) throw new Error(body?.error ?? `The check could not start (${response.status}).`);
      following.current = true;
      setNow(Date.now());
      hear(body?.progress ?? null, true);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'The check could not start.', bad: true });
    } finally {
      setStarting(false);
    }
  }

  const total = progress?.total || count;
  const done = progress?.done ?? 0;
  const left = progress?.secondsLeft == null ? null : Math.max(0, progress.secondsLeft - Math.floor((now - heardAt) / 1000));
  const busy = starting || running;

  return (
    <div className="lr-check">
      <button type="button" className="btn primary sm" onClick={run} disabled={busy || disabled} title={disabled ? reason : undefined} aria-busy={busy}>
        {busy ? (
          <>
            <span className="kz-spin" aria-hidden="true" style={{ width: 14, height: 14, borderWidth: 2 }} />
            {running ? `Checking… ${done} of ${total}` : 'Starting the check…'}
          </>
        ) : (
          `Check ${count} keywords now`
        )}
      </button>
      {running ? (
        <span className="lr-progress" role="status" aria-live="polite">
          <span className="lr-bar" aria-hidden="true">
            <span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
          </span>
          <span className="muted">
            {left == null ? 'Working out the time left…' : left > 0 ? `About ${clock(left)} left` : 'Finishing…'}
            {progress?.found ? ` · found in ${progress.found} so far` : ''}
            {progress?.failed ? ` · ${progress.failed} could not be checked` : ''} · keeps running if you leave this page
          </span>
        </span>
      ) : null}
      {disabled && reason ? <span className="muted">{reason}</span> : null}
      {message ? (
        <span className={message.bad ? 'bad' : 'muted'}>
          {message.text}
          {message.signIn ? (
            <>
              {' '}
              <a href={`/login?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
                Sign in again
              </a>
              , then click Check now.
            </>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
