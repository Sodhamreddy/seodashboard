'use client';

/**
 * Data Import's two controls: the workbook upload (drop or choose a file,
 * for the chosen client) and the per-upload Remove button. Both reload the
 * server-rendered screen when they finish.
 */
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

type Result = { ok: true; text: string } | { ok: false; text: string };

export function ImportUploader({ clients, domain }: { clients: { name: string; domain: string }[]; domain: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [client, setClient] = useState(domain);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [, startTransition] = useTransition();
  const clientName = clients.find((c) => c.domain === client)?.name ?? client;

  function choose(next: File | null | undefined) {
    if (!next) return;
    setResult(null);
    if (!/\.xlsx$/i.test(next.name)) {
      setFile(null);
      setResult({ ok: false, text: `“${next.name}” is not an .xlsx workbook.` });
      return;
    }
    setFile(next);
  }

  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setResult(null);
    const body = new FormData();
    body.set('domain', client);
    body.set('file', file);
    const response = await fetch('/api/kleza/import', { method: 'POST', body }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as
      | { ok: true; import: { months: string[]; warnings: unknown[]; sheets: { status: string }[] } }
      | { error: string }
      | null;
    setBusy(false);
    if (!response?.ok || !data || !('ok' in data)) {
      setResult({ ok: false, text: (data && 'error' in data && data.error) || 'The upload failed. Try again.' });
      return;
    }
    const mapped = data.import.sheets.filter((s) => s.status === 'mapped' || s.status === 'stale').length;
    const warnings = data.import.warnings.length;
    setResult({
      ok: true,
      text: `Imported for ${clientName}: ${mapped} of ${data.import.sheets.length} tabs mapped${warnings ? `, ${warnings} warning${warnings === 1 ? '' : 's'} to review below` : ''}.`,
    });
    setFile(null);
    if (input.current) input.current.value = '';
    // Show the new upload, for the client it was imported to.
    startTransition(() => {
      router.replace(`/admin/import?client=${encodeURIComponent(client)}`);
      router.refresh();
    });
  }

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Upload workbook</h3>
          <div className="card-sub">The monthly Excel report: GMB, Analytics, Google Ads, Yelp, Social, SERP and AI tabs</div>
        </div>
        <label className="fld" style={{ minWidth: 220 }}>
          <span>Client</span>
          <select
            value={client}
            onChange={(event) => {
              setClient(event.target.value);
              router.replace(`/admin/import?client=${encodeURIComponent(event.target.value)}`);
            }}
          >
            {clients.map((c) => (
              <option key={c.domain} value={c.domain}>
                {c.name} · {c.domain}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        className={over ? 'imp-drop over' : 'imp-drop'}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          choose(event.dataTransfer.files?.[0]);
        }}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
        </svg>
        <b>{file ? file.name : `Drop ${clientName}’s monthly Excel report here`}</b>
        <span className="muted">
          {file
            ? `${(file.size / 1024).toFixed(0)} KB · ready to import`
            : '.xlsx files with the 8 standard tabs. Each import is stored as a new version; earlier months are never overwritten.'}
        </span>
        <div className="actions" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn sm" onClick={() => input.current?.click()} disabled={busy}>
            Choose file
          </button>
          {file && (
            <button type="button" className="btn sm primary" onClick={upload} disabled={busy}>
              {busy ? 'Importing…' : `Import for ${clientName}`}
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </div>
      {result && (
        <p role="status" className={result.ok ? 'good' : 'bad'} style={{ margin: '12px 0 0', fontSize: 13.5 }}>
          {result.text}
        </p>
      )}
    </section>
  );
}

export function RemoveImport({ domain, id, file }: { domain: string; id: string; file: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="btn sm"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm(`Remove the import “${file}”? Its months fall back to earlier uploads.`)) return;
        setBusy(true);
        await fetch(`/api/kleza/import?domain=${encodeURIComponent(domain)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
        setBusy(false);
        startTransition(() => router.refresh());
      }}
    >
      {busy ? 'Removing…' : 'Remove'}
    </button>
  );
}
