'use client';

/**
 * "Download PDF": asks the server for the PDF (it prints the report with
 * Chrome, which takes a few seconds — longer on a client's first load), shows
 * that it is working, then saves the file under the name the server gives.
 */
import { useState, type ReactNode } from 'react';

export function KzPdfButton({
  href,
  className = 'btn sm',
  children = 'Download PDF',
}: {
  /** A PDF endpoint: /api/kleza/report-pdf?… or /api/kleza/reports/<id>/pdf */
  href: string;
  className?: string;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(href);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `The PDF could not be made (${response.status}).`);
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'report.pdf';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PDF could not be made.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={className} onClick={download} disabled={busy} title={error || undefined} aria-busy={busy}>
      {busy ? (
        <>
          <span className="kz-spin" aria-hidden="true" style={{ width: 14, height: 14, borderWidth: 2 }} />
          Preparing PDF…
        </>
      ) : error ? (
        <span className="bad">PDF failed — retry</span>
      ) : (
        <>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
          </svg>
          {children}
        </>
      )}
    </button>
  );
}
