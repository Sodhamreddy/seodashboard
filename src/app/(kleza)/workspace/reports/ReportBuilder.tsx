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
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { KzEmailField, toEmailValue } from '@/components/kleza/KzEmailField';
import { KzPdfButton } from '@/components/kleza/KzPdfButton';
import { KzScreen } from '@/components/kleza/KzScreen';
import { greetingLine, renderEmail, type EmailDraft } from '@/lib/kleza/email-render';
import { invalidEmails, parseEmails } from '@/lib/kleza/emails';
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

/** A moment in the reader's own time zone; UTC on the server, so the first render matches. */
function When({ iso }: { iso: string }) {
  const [text, setText] = useState(() => stamp(iso));
  useEffect(() => {
    setText(
      new Date(iso).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
    );
  }, [iso]);
  return <>{text}</>;
}

/** `datetime-local` value for a Date, in the browser's time zone. */
function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Tomorrow at 9:00, the browser's time: the time a "send later" starts on. */
function tomorrowNine() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return localInput(date);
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
  email,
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
  /** The selected client's saved report recipients and greeting name (Settings → Client integrations). */
  recipients: { to: string; cc: string; greeting: string };
  /** The email that goes with the PDF, for this client and months. */
  email: EmailDraft;
  /**
   * Whether SMTP is configured, and what is missing if not; REPORT_CC always
   * copied; the From line and its display name, which signs the email.
   */
  mail: { ready: boolean; note: string; alwaysCc: string[]; from: string; sender: string };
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
  const [to, setTo] = useState(() => toEmailValue(recipients.to));
  const [cc, setCc] = useState(() => toEmailValue(recipients.cc));
  const [greeting, setGreeting] = useState(recipients.greeting);
  const [view, setView] = useState(0);
  const [sending, setSending] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<{ ok: boolean; text: string } | null>(null);
  // Send later: the picked date and time, in the browser's time zone.
  const [later, setLater] = useState(false);
  const [sendAt, setSendAt] = useState('');

  const client = clients.find((entry) => entry.domain === domain) ?? { name: domain, domain };
  const selected = sections.filter((section) => checked.has(section.key)).map((section) => section.key);
  const query = `client=${encodeURIComponent(domain)}&month=${month}&compare=${compare}`;
  const reportHref = `/client-report?${query}&sections=${selected.join(',')}`;
  // The same report as a server-rendered PDF file.
  const pdfHref = `/api/kleza/report-pdf?${query}&sections=${selected.join(',')}`;
  const periodText = `${monthName(month, options)} vs ${monthName(compare, options)}`;
  const sectionLabel = (key: ReportSectionKey) => sections.find((section) => section.key === key)?.label ?? key;
  const toList = parseEmails(to);
  const ccList = parseEmails(cc);
  const badEmails = invalidEmails([...toList, ...ccList]);
  // As the send route copies them: typed CC plus REPORT_CC, minus anyone in To.
  const ccShown = parseEmails([...ccList, ...mail.alwaysCc]).filter((address) => !toList.includes(address));
  const canSend = mail.ready && !busy && sending === null && toList.length > 0 && !badEmails.length && selected.length > 0;
  const sendAtDate = sendAt ? new Date(sendAt) : null;
  const sendAtOk = Boolean(sendAtDate && !Number.isNaN(sendAtDate.getTime()) && sendAtDate.getTime() > Date.now() + 60_000);
  // A pending schedule on the report just made, or the History copy of it once the page refreshes.
  const savedSchedule = saved ? (history.find((entry) => entry.id === saved.id) ?? saved).schedule : undefined;
  const emailHtml = useMemo(() => renderEmail(email, { greeting, sender: mail.sender }).html, [email, greeting, mail.sender]);
  const [emailHeight, setEmailHeight] = useState(520);

  /* PDF preview: side tabs pick the section the frame shows. */
  const tabs: { key: string; label: string; ready: boolean; extra?: boolean }[] = [
    ...sections
      .filter((section) => checked.has(section.key))
      .map((section) => ({ key: section.key, label: section.label, ready: availability[section.key]?.ready ?? false })),
    { key: 'sources', label: 'Data sources', ready: true, extra: true },
    { key: 'all', label: 'Full report', ready: true },
  ];
  const [focus, setFocus] = useState<string>('summary');
  const activeFocus = tabs.some((tab) => tab.key === focus) ? focus : tabs[0].key;
  const focusRef = useRef(activeFocus);
  focusRef.current = activeFocus;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const [frameHeight, setFrameHeight] = useState(560);
  const [frameReady, setFrameReady] = useState(false);
  // The frame loads once per client, months and sections; switching tabs
  // only messages it, so it is instant.
  const frameSrc = useMemo(() => `${reportHref}&embed=1&focus=${focusRef.current}`, [reportHref]);

  useEffect(() => setFrameReady(false), [frameSrc]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow || event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; height?: unknown } | null;
      if (data?.type === 'kz-report-ready') {
        setFrameReady(true);
        frame.contentWindow?.postMessage({ type: 'kz-report-focus', focus: focusRef.current }, window.location.origin);
      } else if (data?.type === 'kz-report-height' && typeof data.height === 'number') {
        setFrameHeight(Math.min(Math.max(data.height, 200), 30_000));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage({ type: 'kz-report-focus', focus: activeFocus }, window.location.origin);
  }, [activeFocus]);

  function showSection(key: string, button: HTMLElement) {
    setFocus(key);
    // On narrow screens the tabs are one sideways-scrolling row: bring the
    // chosen tab fully into it.
    const row = button.parentElement;
    if (row && row.scrollWidth > row.clientWidth) {
      const tab = button.getBoundingClientRect();
      const box = row.getBoundingClientRect();
      if (tab.left < box.left || tab.right > box.right) row.scrollBy({ left: tab.left - box.left - 16, behavior: 'smooth' });
    }
    // Back to the top of the preview when the last section was scrolled past it.
    const card = previewRef.current;
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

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
        body: JSON.stringify(override ? { to, cc, greeting } : {}),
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

  /** Schedules a saved report's email for the picked time, to the To/CC typed here. */
  async function scheduleReport(id: string) {
    if (!sendAtDate || !sendAtOk) {
      setSendResult({ ok: false, text: 'Pick a date and time at least a minute from now.' });
      return;
    }
    setSending(id);
    setSendResult(null);
    try {
      const response = await fetch(`/api/kleza/reports/${encodeURIComponent(id)}/schedule`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ at: sendAtDate.toISOString(), to, cc, greeting }),
      });
      const body = (await response.json().catch(() => null)) as { report?: ReportEntry; error?: string } | null;
      if (!response.ok || !body?.report) throw new Error(body?.error ?? 'Could not schedule the email.');
      setSaved(body.report);
      const when = sendAtDate.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
      setSendResult({ ok: true, text: `Scheduled for ${when} to ${(body.report.schedule?.to ?? []).join(', ')}. It sends from the server, so this page can be closed.` });
    } catch (cause) {
      setSendResult({ ok: false, text: cause instanceof Error ? cause.message : 'Could not schedule the email.' });
    } finally {
      setSending(null);
      startTransition(() => router.refresh());
    }
  }

  /** Cancels a report's scheduled email. */
  async function cancelSchedule(id: string) {
    setSending(id);
    try {
      const response = await fetch(`/api/kleza/reports/${encodeURIComponent(id)}/schedule`, { method: 'DELETE' });
      const body = (await response.json().catch(() => null)) as { report?: ReportEntry; error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? 'Could not cancel the scheduled email.');
      if (body?.report && saved?.id === id) setSaved(body.report);
      setSendResult({ ok: true, text: 'Scheduled email cancelled.' });
    } catch (cause) {
      setSendResult({ ok: false, text: cause instanceof Error ? cause.message : 'Could not cancel the scheduled email.' });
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
    if (entry) await (later ? scheduleReport(entry.id) : emailReport(entry.id, true));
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

  function sendNow() {
    if (saved) void (later ? scheduleReport(saved.id) : emailReport(saved.id, true));
    else void generateAndEmail();
  }

  const sendLabel = later
    ? sending
      ? 'Scheduling…'
      : saved
        ? 'Schedule this email'
        : 'Generate & schedule email'
    : sending
      ? 'Rendering PDF and sending…'
      : saved
        ? 'Email this report'
        : 'Generate & email PDF';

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
            <KzEmailField label="To" value={to} onChange={setTo} placeholder="owner@client.com, manager@client.com" />
            <KzEmailField label="CC" value={cc} onChange={setCc} placeholder="team@client.com" />
            {mail.alwaysCc.length > 0 && <span className="foot-note">Always copied: {mail.alwaysCc.join(', ')}</span>}
            <label className="fld">
              <span>Greeting</span>
              <span className="em-greet">
                <span aria-hidden="true">Hi</span>
                <input type="text" value={greeting} onChange={(event) => setGreeting(event.target.value)} placeholder="Nikhil" maxLength={80} />
              </span>
              <span className="em-hint">
                Opens “{greetingLine(greeting)}”{recipients.greeting ? '' : ' · save a default under Settings → Client integrations'}
              </span>
            </label>
            <div className="em-subj">
              <span>Subject</span>
              <b>{email.subject}</b>
            </div>
            <div className="em-later">
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={later}
                  onChange={(event) => {
                    setLater(event.target.checked);
                    if (event.target.checked && !sendAt) setSendAt(tomorrowNine());
                  }}
                />
                Send later
              </label>
              {later && (
                <label className="fld">
                  <span>Date and time (your time zone)</span>
                  <input type="datetime-local" value={sendAt} min={localInput(new Date())} onChange={(event) => setSendAt(event.target.value)} />
                </label>
              )}
            </div>
            {savedSchedule && (
              <p className="foot-note" style={{ margin: 0 }}>
                <span className="pill blue">Scheduled</span> <When iso={savedSchedule.at} /> to {savedSchedule.to.join(', ')}{' '}
                <button type="button" className="btn sm" onClick={() => saved && cancelSchedule(saved.id)} disabled={sending !== null}>
                  Cancel
                </button>
              </p>
            )}
            <div className="actions">
              {mail.ready && (
                <button type="button" className="btn primary" onClick={sendNow} disabled={!canSend || (later && !sendAtOk)}>
                  {sendLabel}
                </button>
              )}
              <button type="button" className="btn" onClick={() => setView(2)}>
                Preview email
              </button>
              {mail.ready && toList.length > 0 && !badEmails.length && (
                <span className="foot-note" style={{ alignSelf: 'center' }}>
                  {toList.length + ccShown.length} {toList.length + ccShown.length === 1 ? 'recipient' : 'recipients'}
                </span>
              )}
            </div>
            {!mail.ready && (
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
    <section className="card" ref={previewRef}>
      <div className="card-h">
        <div>
          <h3>PDF preview</h3>
          <div className="card-sub">
            {client.name} · {periodText} · {selected.length} {selected.length === 1 ? 'section' : 'sections'} · pick a section, or Full
            report for the whole PDF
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
        <div className="rp-prev">
          <div className="rp-tabs" role="tablist" aria-orientation="vertical" aria-label="Report sections">
            {tabs.map((tab, index) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={tab.key === activeFocus}
                aria-controls="report-preview-frame"
                className={tab.extra ? 'rp-tab rp-gap' : 'rp-tab'}
                onClick={(event) => showSection(tab.key, event.currentTarget)}
              >
                <span>{index < tabs.length - 2 ? `${index + 1}. ${tab.label}` : tab.label}</span>
                {!tab.ready && (
                  <span className="rp-nc" title="Not connected: the report prints a short note here">
                    No data
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="rp-frame">
            {!frameReady && (
              <div className="rp-loading" role="status">
                <span className="kz-spin" aria-hidden="true" style={{ width: 16, height: 16, borderWidth: 2 }} />
                Loading preview…
              </div>
            )}
            <iframe
              ref={frameRef}
              key={frameSrc}
              id="report-preview-frame"
              title={`Report preview for ${client.name}`}
              src={frameSrc}
              style={{ height: frameHeight }}
            />
          </div>
        </div>
      ) : (
        <p className="foot-note">Tick at least one section on the Generate tab to preview the report.</p>
      )}
    </section>
  );

  /* ── Email preview ───────────────────────────────────────────────── */
  const emailPanel = (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Email preview</h3>
          <div className="card-sub">
            What {client.name} receives with the PDF · {periodText} · recipients and greeting are set on the Generate tab
          </div>
        </div>
        <div className="actions">
          <button type="button" className="btn sm" onClick={() => setView(0)}>
            Edit recipients
          </button>
          {mail.ready && (
            <button type="button" className="btn sm primary" onClick={sendNow} disabled={!canSend || (later && !sendAtOk)}>
              {sendLabel}
            </button>
          )}
        </div>
      </div>
      {(sendResult || error) && (
        <p role="status" className={sendResult?.ok && !error ? 'good' : 'bad'} style={{ margin: '0 0 12px', fontSize: 13.5 }}>
          {error || sendResult?.text}
        </p>
      )}
      <div className="mp">
        <dl className="mp-head">
          <div>
            <dt>From</dt>
            <dd>{mail.from || <span className="muted">Not set up: {mail.note}</span>}</dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>{toList.length ? toList.join('; ') : <span className="muted">No recipient yet</span>}</dd>
          </div>
          {ccShown.length > 0 && (
            <div>
              <dt>Cc</dt>
              <dd>{ccShown.join('; ')}</dd>
            </div>
          )}
          <div>
            <dt>Subject</dt>
            <dd>
              <b>{email.subject}</b>
            </dd>
          </div>
        </dl>
        <div className="mp-att" title="Attached when the email is sent">
          <span className="mp-pdf" aria-hidden="true">
            PDF
          </span>
          {email.filename}
        </div>
        <div className="mp-body">
          <iframe
            title={`Email to ${client.name}`}
            // No scripts; same origin only so the frame can be measured to fit.
            sandbox="allow-same-origin"
            srcDoc={emailHtml}
            style={{ height: emailHeight }}
            onLoad={(event) => {
              const doc = event.currentTarget.contentDocument;
              if (doc) setEmailHeight(Math.min(Math.max(doc.documentElement.scrollHeight + 8, 160), 8000));
            }}
          />
        </div>
      </div>
      {email.skipped.length > 0 && (
        <p className="foot-note" style={{ margin: '12px 0 0' }}>
          Not in this email: no data for {client.name} from {email.skipped.join(', ')}. Each appears here once it is connected, or once that month’s workbook is imported under Data Import.
        </p>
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
                    {entry.schedule && (
                      <div style={{ marginTop: 4, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="pill blue" title={[...entry.schedule.to, ...entry.schedule.cc].join(', ')}>
                          Scheduled <When iso={entry.schedule.at} />
                        </span>
                        <button type="button" className="btn sm" onClick={() => cancelSchedule(entry.id)} disabled={sending !== null}>
                          Cancel
                        </button>
                      </div>
                    )}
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
      views={['Generate', 'PDF preview', 'Email preview', 'History']}
      panels={[generatePanel, previewPanel, emailPanel, historyPanel]}
      view={view}
      onViewChange={setView}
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
