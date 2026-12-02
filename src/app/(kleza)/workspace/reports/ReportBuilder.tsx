'use client';

/**
 * Reports & History: build a report (client, months, sections), preview it in
 * a frame, save it to the history and reopen saved ones.
 *
 * Client and months live in the URL (`?client=&month=&compare=`), so changing
 * one reloads the section availability from the server for that selection;
 * the page remounts this component then, which resets the section ticks to
 * "everything that has data". Saving POSTs /api/kleza/reports and opens the
 * saved report in a new tab.
 */
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { KzScreen } from '@/components/kleza/KzScreen';
import type { Month } from '@/lib/kleza/period';
import type { ReportEntry, ReportSectionDef, ReportSectionKey } from '@/lib/kleza/reports';

export type SectionAvailability = Record<ReportSectionKey, { ready: boolean; note: string }>;

type BuilderClient = { name: string; domain: string };

const shortLabel = (month: Month) => `${month.short} ${month.key.slice(0, 4)}`;

function monthName(key: string, options: Month[]) {
  return (
    options.find((option) => option.key === key)?.label ??
    new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  );
}

/** UTC, so the server render and the browser agree. */
function stamp(iso: string) {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  return `${day}, ${time} UTC`;
}

const reportLink = (id: string, print = false) => `/client-report?id=${encodeURIComponent(id)}${print ? '&print=1' : ''}`;

export function ReportBuilder({
  clients,
  domain,
  month,
  compare,
  options,
  sections,
  availability,
  history,
  brief,
  liveSources,
  recipients,
  mail,
}: {
  clients: BuilderClient[];
  domain: string;
  month: string;
  compare: string;
  options: Month[];
  sections: ReportSectionDef[];
  availability: SectionAvailability;
  /** Every saved report, newest first. */
  history: ReportEntry[];
  /** The month in brief for the selected client, as the report will open with it. */
  brief: string;
  liveSources: string[];
  /** The selected client's saved report recipients (Settings → Client integrations). */
  recipients: { to: string; cc: string };
  /** Whether SMTP is configured, and what is missing if not; REPORT_CC always copied. */
  mail: { ready: boolean; note: string; alwaysCc: string[] };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useState<Set<ReportSectionKey>>(
    () => new Set(sections.filter((section) => availability[section.key]?.ready).map((section) => section.key)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<ReportEntry | null>(null);
  const [onlyThis, setOnlyThis] = useState(false);
  const [to, setTo] = useState(recipients.to);
  const [cc, setCc] = useState(recipients.cc);
  const [sending, setSending] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<{ ok: boolean; text: string } | null>(null);

  const client = clients.find((entry) => entry.domain === domain) ?? { name: domain, domain };
  const selected = sections.filter((section) => checked.has(section.key)).map((section) => section.key);
  const query = `client=${encodeURIComponent(domain)}&month=${month}&compare=${compare}`;
  const reportHref = `/client-report?${query}&sections=${selected.join(',')}`;
  // The same report as a server-rendered PDF file.
  const pdfHref = `/api/kleza/report-pdf?${query}&sections=${selected.join(',')}`;
  const periodText = `${monthName(month, options)} vs ${monthName(compare, options)}`;
  const sectionLabel = (key: ReportSectionKey) => sections.find((section) => section.key === key)?.label ?? key;

  /** Client and months go through the URL so the server reloads availability. */
  function choose(next: { domain?: string; month?: string; compare?: string }) {
    const d = next.domain ?? domain;
    const m = next.month ?? month;
    let c = next.compare ?? compare;
    // The comparison must be an earlier month; otherwise use the month before.
    if (c >= m) c = options[options.findIndex((option) => option.key === m) + 1]?.key ?? c;
    startTransition(() => router.push(`${pathname}?client=${encodeURIComponent(d)}&month=${m}&compare=${c}`));
  }

  function toggle(key: ReportSectionKey) {
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /**
   * Emails a saved report's PDF. `override` sends to the To/CC typed here;
   * without it (History rows of other clients) the client's saved recipients
   * are used.
   */
  async function emailReport(id: string, override: boolean) {
    setSending(id);
    setSendResult(null);
    try {
      const response = await fetch(`/api/kleza/reports/${encodeURIComponent(id)}/send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(override ? { to, cc } : {}),
      });
      const body = (await response.json().catch(() => null)) as { to?: string[]; cc?: string[]; error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? 'Could not send the report.');
      setSendResult({
        ok: true,
        text: `Emailed to ${(body?.to ?? []).join(', ')}${body?.cc?.length ? `, cc ${body.cc.join(', ')}` : ''}.`,
      });
    } catch (cause) {
      setSendResult({ ok: false, text: cause instanceof Error ? cause.message : 'Could not send the report.' });
    } finally {
      setSending(null);
      startTransition(() => router.refresh());
    }
  }

  /** Saves the report, then emails it — one click from the Generate tab. */
  async function generateAndEmail() {
    if (!selected.length) {
      setError('Tick at least one section.');
      return;
    }
    setError('');
    setBusy(true);
    let entry: ReportEntry | null = null;
    try {
      const response = await fetch('/api/kleza/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domain, month, compare, sections: selected }),
      });
      const body = (await response.json().catch(() => null)) as { report?: ReportEntry; error?: string } | null;
      if (!response.ok || !body?.report) throw new Error(body?.error ?? 'Could not save the report.');
      entry = body.report;
      setSaved(entry);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the report.');
    } finally {
      setBusy(false);
    }
    if (entry) await emailReport(entry.id, true);
  }

  async function generate() {
    if (!selected.length) {
      setError('Tick at least one section.');
      return;
    }
    setError('');
    setSaved(null);
    setBusy(true);
    // Opened inside the click so a popup blocker allows it; pointed at the
    // report once it is saved, closed again if saving fails.
    const tab = window.open('', '_blank');
    try {
      const response = await fetch('/api/kleza/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domain, month, compare, sections: selected }),
      });
      const body = (await response.json().catch(() => null)) as { report?: ReportEntry; url?: string; error?: string } | null;
      if (!response.ok || !body?.report || !body.url) throw new Error(body?.error ?? 'Could not save the report.');
      setSaved(body.report);
      if (tab) tab.location.href = body.url;
      startTransition(() => router.refresh());
    } catch (cause) {
      tab?.close();
      setError(cause instanceof Error ? cause.message : 'Could not save the report.');
    } finally {
      setBusy(false);
    }
  }

  const forClient = history.filter((entry) => entry.domain === domain);
  const shown = onlyThis ? forClient : history;

  /* ── Generate ────────────────────────────────────────────────────── */
  const generatePanel = (
    <div className="split">
      <section className="card">
        <div className="card-h">
          <div>
            <h3>Build {monthName(month, options)} report</h3>
            <div className="card-sub">Sections without data start switched off; included anyway, they print a short “not connected” note</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="filters" style={{ margin: 0 }}>
            <label className="fld">
              <span>Client</span>
              <select value={domain} onChange={(event) => choose({ domain: event.target.value })}>
                {clients.map((entry) => (
                  <option key={entry.domain} value={entry.domain}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fld">
              <span>Reporting month</span>
              <select value={month} onChange={(event) => choose({ month: event.target.value })}>
                {options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="fld">
              <span>Compare with</span>
              <select value={compare} onChange={(event) => choose({ compare: event.target.value })}>
                {options
                  .filter((option) => option.key < month)
                  .map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
              </select>
            </label>
            {pending && (
              <span className="foot-note" style={{ alignSelf: 'center' }}>
                Loading…
              </span>
            )}
          </div>

          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Include</th>
                  <th>Section</th>
                  <th>Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {sections.map((section, index) => {
                  const state = availability[section.key];
                  return (
                    <tr key={section.key}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked.has(section.key)}
                          onChange={() => toggle(section.key)}
                          aria-label={`Include ${section.label}`}
                        />
                      </td>
                      <td>
                        <b>
                          {index + 1}. {section.label}
                        </b>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {section.hint}
                        </div>
                      </td>
                      <td>
                        <span className={state?.ready ? 'pill green' : 'pill gray'}>{state?.ready ? 'Ready' : 'Not connected'}</span>
                      </td>
                      <td className="muted">{state?.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="actions">
            <button type="button" className="btn primary" onClick={generate} disabled={busy || pending || !selected.length}>
              {busy ? 'Saving…' : `Generate report · ${selected.length} ${selected.length === 1 ? 'section' : 'sections'}`}
            </button>
            <a className="btn" href={reportHref} target="_blank" rel="noopener">
              Preview
            </a>
            <KzPdfButton className="btn" href={pdfHref} />
            <button type="button" className="btn sm" style={{ alignSelf: 'center' }} onClick={() => setChecked(new Set(sections.map((s) => s.key)))}>
              Tick all
            </button>
            <button
              type="button"
              className="btn sm"
              style={{ alignSelf: 'center' }}
              onClick={() => setChecked(new Set(sections.filter((s) => availability[s.key]?.ready).map((s) => s.key)))}
            >
              Only with data
            </button>
          </div>

          {error && (
            <p className="bad" role="alert" style={{ margin: 0, fontSize: 13.5 }}>
              {error}
            </p>
          )}
          {saved && (
            <p role="status" style={{ margin: 0, fontSize: 13.5 }}>
              <span className="pill green">Saved</span> {saved.clientName} · {periodText} ·{' '}
              <a href={reportLink(saved.id)} target="_blank" rel="noopener">
                Open report
              </a>{' '}
              ·{' '}
              <a href={`/api/kleza/reports/${encodeURIComponent(saved.id)}/pdf`}>Download PDF</a>
            </p>
          )}
          <p className="foot-note" style={{ margin: 0 }}>
            Generating saves the client, months and sections to the history. Opening a saved report re-reads the figures for those
            months from the connected sources; Download PDF saves the report as a PDF file.
          </p>
        </div>
      </section>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card">
          <div className="card-h">
            <div>
              <h3>Email the PDF</h3>
              <div className="card-sub">Saved recipients come from Settings → Client integrations; edits here apply to this send</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="fld">
              <span>To</span>
              <input type="text" value={to} onChange={(event) => setTo(event.target.value)} placeholder="owner@client.com" />
            </label>
            <label className="fld">
              <span>CC</span>
              <input type="text" value={cc} onChange={(event) => setCc(event.target.value)} placeholder="manager@client.com" />
            </label>
            {mail.alwaysCc.length > 0 && <span className="foot-note">Always copied: {mail.alwaysCc.join(', ')}</span>}
            {mail.ready ? (
              <div className="actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => (saved ? emailReport(saved.id, true) : generateAndEmail())}
                  disabled={busy || sending !== null || !to.trim() || !selected.length}
                >
                  {sending ? 'Rendering PDF and sending…' : saved ? 'Email this report' : 'Generate & email PDF'}
                </button>
              </div>
            ) : (
              <p className="foot-note" style={{ margin: 0, color: '#92400E' }}>
                {mail.note}
              </p>
            )}
            {sendResult && (
              <p role="status" className={sendResult.ok ? 'good' : 'bad'} style={{ margin: 0, fontSize: 13.5 }}>
                {sendResult.text}
              </p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-h">
            <div>
              <h3>{client.name}</h3>
              <div className="card-sub">
                {client.domain} · {periodText}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {liveSources.length ? (
              liveSources.map((source) => (
                <span key={source} className="pill green">
                  {source}
                </span>
              ))
            ) : (
              <span className="pill gray">No source connected</span>
            )}
          </div>
          <div className="ai-body">
            <p>{brief}</p>
          </div>
          <div className="ai-foot">This is the executive summary the report opens with. Review it before sending.</div>
        </section>

        <section className="card">
          <div className="card-h">
            <div>
              <h3>Saved for {client.name}</h3>
              <div className="card-sub">{forClient.length ? `${forClient.length} in the history` : 'None yet'}</div>
            </div>
          </div>
          {forClient.length ? (
            <ul className="ins-l">
              {forClient.slice(0, 5).map((entry) => (
                <li key={entry.id}>
                  <span className="dotb" />
                  <span>
                    {monthName(entry.month, options)} · {stamp(entry.createdAt)} ·{' '}
                    <a href={reportLink(entry.id)} target="_blank" rel="noopener">
                      Open
                    </a>{' '}
                    ·{' '}
                    <a href={reportLink(entry.id, true)} target="_blank" rel="noopener">
                      PDF
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="foot-note" style={{ margin: 0 }}>
              Generate a report and it appears here and under History.
            </p>
          )}
        </section>
      </div>
    </div>
  );

  /* ── PDF preview ─────────────────────────────────────────────────── */
  const previewPanel = (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>PDF preview</h3>
          <div className="card-sub">
            {client.name} · {periodText} · {selected.length} {selected.length === 1 ? 'section' : 'sections'} · the printable report as
            it opens
          </div>
        </div>
        <div className="actions">
          <a className="btn sm" href={reportHref} target="_blank" rel="noopener">
            Open in new tab
          </a>
          <KzPdfButton className="btn sm primary" href={pdfHref} />
        </div>
      </div>
      {selected.length ? (
        <iframe
          key={reportHref}
          title={`Report preview for ${client.name}`}
          src={`${reportHref}&embed=1`}
          style={{ width: '100%', height: 1100, border: '1px solid #E2E8F0', borderRadius: 10, background: '#F6F7F9' }}
        />
      ) : (
        <p className="foot-note">Tick at least one section on the Generate tab to preview the report.</p>
      )}
    </section>
  );

  /* ── History ─────────────────────────────────────────────────────── */
  const historyPanel = (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Report history</h3>
          <div className="card-sub">Newest first · each entry reopens on its saved client, months and sections</div>
        </div>
        <label className="fld" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
          <input type="checkbox" checked={onlyThis} onChange={() => setOnlyThis((value) => !value)} />
          <span>Only {client.name}</span>
        </label>
      </div>
      {shown.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Client</th>
                <th>Period</th>
                <th>Sections</th>
                <th>Generated</th>
                <th>Emailed</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <b>{clients.find((c) => c.domain === entry.domain)?.name ?? entry.clientName}</b>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {entry.domain}
                    </div>
                  </td>
                  <td>
                    {monthName(entry.month, options)}
                    <div className="muted" style={{ fontSize: 12 }}>
                      vs {monthName(entry.compare, options)}
                    </div>
                  </td>
                  <td title={entry.sections.map(sectionLabel).join(', ')}>
                    {entry.sections.length === sections.length ? 'All sections' : `${entry.sections.length} of ${sections.length}`}
                    <div
                      className="muted"
                      style={{ fontSize: 12, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {entry.sections.map(sectionLabel).join(', ')}
                    </div>
                  </td>
                  <td>{stamp(entry.createdAt)}</td>
                  <td>
                    <DeliveryStatus entry={entry} />
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <a href={reportLink(entry.id)} target="_blank" rel="noopener">
                      Open
                    </a>
                    {' · '}
                    <a href={`/api/kleza/reports/${encodeURIComponent(entry.id)}/pdf`}>PDF</a>
                    {mail.ready && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="btn sm"
                          disabled={sending !== null}
                          onClick={() => emailReport(entry.id, false)}
                          title="Email the PDF to this client's saved recipients"
                        >
                          {sending === entry.id ? 'Sending…' : 'Email'}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="foot-note" style={{ margin: 0 }}>
          {onlyThis ? `No report has been generated for ${client.name} yet.` : 'No report has been generated yet.'} Use the Generate tab.
        </p>
      )}
    </section>
  );

  return (
    <KzScreen
      title="Reports & History"
      subtitle="Generate, preview and reopen monthly client reports"
      views={['Generate', 'PDF preview', 'History']}
      panels={[generatePanel, previewPanel, historyPanel]}
    />
  );
}

/** The last time a saved report was emailed, and whether it went. */
function DeliveryStatus({ entry }: { entry: ReportEntry }) {
  const last = entry.deliveries?.[entry.deliveries.length - 1];
  if (!last) return <span className="muted">—</span>;
  return last.ok ? (
    <span className="pill green" title={[...last.to, ...last.cc].join(', ')}>
      Sent {stamp(last.at)}
    </span>
  ) : (
    <span className="pill red" title={last.error}>
      Failed {stamp(last.at)}
    </span>
  );
}
