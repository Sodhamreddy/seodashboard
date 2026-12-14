'use client';

/**
 * "Check now": runs every city keyword through Google search (Serper) on the
 * server, then reloads the screen with the new positions. A check of 120
 * keywords takes about a minute.
 */
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

export function CheckNowButton({ domain, count, disabled, reason }: { domain: string; count: number; disabled?: boolean; reason?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [, startTransition] = useTransition();

  async function run() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/kleza/rankings/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client: domain }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; checked?: number; failed?: number } | null;
      if (!response.ok) throw new Error(body?.error ?? `The check failed (${response.status}).`);
      setMessage({ text: `Checked ${body?.checked ?? 0} keywords${body?.failed ? `; ${body.failed} could not be checked` : ''}.` });
      startTransition(() => router.refresh());
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'The check failed.', bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lr-check">
      <button type="button" className="btn primary sm" onClick={run} disabled={busy || disabled} title={disabled ? reason : undefined} aria-busy={busy}>
        {busy ? (
          <>
            <span className="kz-spin" aria-hidden="true" style={{ width: 14, height: 14, borderWidth: 2 }} />
            Checking {count} keywords… about a minute
          </>
        ) : (
          `Check ${count} keywords now`
        )}
      </button>
      {disabled && reason ? <span className="muted">{reason}</span> : null}
      {message ? <span className={message.bad ? 'bad' : 'muted'}>{message.text}</span> : null}
    </div>
  );
}
