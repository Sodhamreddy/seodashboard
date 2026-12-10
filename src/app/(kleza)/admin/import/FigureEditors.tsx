'use client';

/**
 * Data Import's figure editors for the two sources no API feeds: Yelp Ads
 * (one row per month) and Business Profile (calls and website visits per
 * location, a month at a time). Figures are typed in, or read from a CSV or
 * Excel file and checked here before saving. A saved month is shown on the
 * client's screens and in its report; whichever was saved last, an entry or
 * a workbook upload, wins for that month.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { FigureMonth, ImportRef } from '@/lib/kleza/imports';
import { monthOf, shiftMonth } from '@/lib/kleza/period';
import type { GbpLocation, GbpMonth, YelpMonth } from '@/lib/kleza/workbook';
import { useReportUnsaved } from './ImportScreen';

/* ── Shared ──────────────────────────────────────────────────────────── */

/** How far back the month pickers reach. */
const MONTHS_BACK = 24;

type Message = { tone: 'good' | 'bad'; text: string } | null;

/** "1,204", "$3.25" → number; "" → null; anything else → NaN. */
function parseFigure(input: string): number | null {
  const s = input.replace(/[$,\s]/g, '');
  if (!s) return null;
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

/** "1:47", "1m 47s", "107" (seconds) → seconds; "" → null; anything else → NaN. */
function parseCall(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  const clock = /^(\d+):([0-5]\d)$/.exec(s);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^\d+$/.test(s)) return Number(s);
  const parts = /^(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(s);
  return parts && (parts[1] || parts[2]) ? Number(parts[1] ?? 0) * 60 + Number(parts[2] ?? 0) : NaN;
}

const showFigure = (value: number | null | undefined) => (value == null ? '' : String(Number(value.toFixed(2))));

const showCall = (value: number | null | undefined) => {
  if (value == null) return '';
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const bad = (value: number | null) => value != null && Number.isNaN(value);

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

/** Where a month's figures on record came from, for the Source column. */
function Source({ from, changed }: { from?: ImportRef; changed: boolean }) {
  if (changed || !from) return <span className="pill amber">Unsaved</span>;
  if (!from.entered) {
    return (
      <span className="pill gray" title={`${from.file}, uploaded ${day(from.uploadedAt)}`}>
        Workbook
      </span>
    );
  }
  return (
    <span className="pill blue" title={`${from.file ? `Imported from ${from.file}` : 'Entered by hand'} on ${day(from.uploadedAt)}${from.by ? ` by ${from.by}` : ''}`}>
      {from.file ? 'Imported file' : 'Entered'}
    </span>
  );
}

function downloadCsv(name: string, rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const s = String(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([`﻿${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Oct 2026", the form the CSV files use. */
const csvMonth = (key: string) => `${monthOf(key).short} ${key.slice(0, 4)}`;

function FileButton({ disabled, onFile }: { disabled: boolean; onFile: (file: File) => void }) {
  return (
    <label className={disabled ? 'btn sm is-disabled' : 'btn sm'} style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
      </svg>
      Import CSV or Excel
      <input
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

function DownloadButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn sm" onClick={onClick}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
      </svg>
      Download CSV
    </button>
  );
}

/** Reads a table file on the server; nothing is saved. */
async function readFile<T>(domain: string, section: 'yelp' | 'gbp', file: File) {
  const body = new FormData();
  body.set('domain', domain);
  body.set('section', section);
  body.set('file', file);
  const response = await fetch('/api/kleza/figures', { method: 'POST', body }).catch(() => null);
  const data = (await response?.json().catch(() => null)) as { ok: true; file: string; months: Record<string, T>; notes: string[] } | { error: string } | null;
  if (!response?.ok || !data || !('ok' in data)) throw new Error((data && 'error' in data && data.error) || 'The file could not be read. Try again.');
  return data;
}

/** Saves months (null removes a month's entry), one request per source file. */
async function saveMonths(domain: string, section: 'yelp' | 'gbp', groups: Map<string, Record<string, unknown>>) {
  for (const [file, months] of groups) {
    const response = await fetch('/api/kleza/figures', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ domain, section, months, ...(file ? { file } : {}) }),
    }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { error?: string } | null;
    if (!response?.ok) throw new Error(data?.error || 'Saving failed. Try again.');
  }
}

/** "October 2026", "August, September and October 2026", "5 months (June to October 2026)". */
const listMonths = (keys: string[]) => {
  const sorted = [...keys].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const oneYear = first.slice(0, 4) === last.slice(0, 4);
  const name = (key: string) => (oneYear ? monthOf(key).label.replace(/ \d{4}$/, '') : monthOf(key).label);
  if (sorted.length === 1) return monthOf(first).label;
  if (sorted.length > 3) return `${sorted.length} months (${name(first)} to ${name(last)}${oneYear ? ` ${last.slice(0, 4)}` : ''})`;
  return `${sorted.slice(0, -1).map(name).join(', ')} and ${name(last)}${oneYear ? ` ${last.slice(0, 4)}` : ''}`;
};

function SaveBar({
  changed,
  busy,
  invalid,
  saved,
  onSave,
  onDiscard,
}: {
  changed: number;
  busy: boolean;
  invalid: string;
  saved: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="set-save">
      <button className="btn primary" type="button" disabled={busy || !changed || !!invalid} onClick={onSave}>
        {busy ? 'Saving…' : changed > 1 ? `Save ${changed} months` : 'Save changes'}
      </button>
      {changed > 0 ? (
        <>
          <button className="btn" type="button" disabled={busy} onClick={onDiscard}>
            Discard
          </button>
          <span className="foot-note" style={{ color: invalid ? '#B91C1C' : '#92400E' }}>
            {invalid || `Unsaved figures for ${changed} month${changed === 1 ? '' : 's'}.`}
          </span>
        </>
      ) : saved ? (
        <span className="foot-note good">Saved. The client’s screens and report use these figures from the next load.</span>
      ) : null}
    </div>
  );
}

/* ── Yelp Ads ────────────────────────────────────────────────────────── */

const YELP_FIELDS = [
  { key: 'impressions', label: 'Impressions' },
  { key: 'clicks', label: 'Clicks' },
  { key: 'cpc', label: 'Avg. CPC ($)' },
  { key: 'spend', label: 'Spend ($)' },
  { key: 'leads', label: 'Leads' },
  { key: 'calls', label: 'Calls' },
  { key: 'avgCallSeconds', label: 'Avg. call (m:ss)' },
] as const;

type YelpField = (typeof YELP_FIELDS)[number]['key'];
type YelpDraft = Record<YelpField, string>;

const yelpDraft = (value?: YelpMonth): YelpDraft => ({
  impressions: showFigure(value?.impressions),
  clicks: showFigure(value?.clicks),
  cpc: showFigure(value?.cpc),
  spend: showFigure(value?.spend),
  leads: showFigure(value?.leads),
  calls: showFigure(value?.calls),
  avgCallSeconds: showCall(value?.avgCallSeconds),
});

const parseYelpField = (field: YelpField, text: string) => (field === 'avgCallSeconds' ? parseCall(text) : parseFigure(text));

const sameDraft = <T extends Record<string, string>>(a: T, b: T) => Object.keys(a).every((key) => a[key].trim() === b[key].trim());

export function YelpFigures({
  domain,
  clientName,
  latest,
  months,
  focus,
}: {
  domain: string;
  clientName: string;
  /** The latest complete month. */
  latest: string;
  months: FigureMonth<YelpMonth>[];
  /** A month to open with (from a screen's "Enter figures" link). */
  focus?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [stored, setStored] = useState(months);
  useEffect(() => setStored(months), [months]);
  const byMonth = new Map(stored.map((m) => [m.month, m]));

  const [added, setAdded] = useState<string[]>(() => (focus && !months.some((m) => m.month === focus) ? [focus] : []));
  const [edits, setEdits] = useState<Record<string, YelpDraft>>({});
  const [fileOf, setFileOf] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  const keys = [...new Set([...stored.map((m) => m.month), ...added])].sort().reverse();
  const draftOf = (key: string) => edits[key] ?? yelpDraft(byMonth.get(key)?.value);
  const changed = keys.filter((key) => (byMonth.has(key) ? !!edits[key] && !sameDraft(edits[key], yelpDraft(byMonth.get(key)!.value)) : true));
  // A new month left empty is not a change worth a save.
  const toSave = changed.filter((key) => byMonth.has(key) || Object.values(draftOf(key)).some((v) => v.trim()));
  const invalidCells = changed.flatMap((key) => YELP_FIELDS.filter((f) => bad(parseYelpField(f.key, draftOf(key)[f.key]))).map((f) => `${monthOf(key).short} ${f.label}`));
  const emptyStored = changed.filter((key) => byMonth.has(key) && Object.values(draftOf(key)).every((v) => !v.trim()));
  const invalid = invalidCells.length
    ? `Fix the highlighted ${invalidCells.length === 1 ? 'figure' : 'figures'} first.`
    : emptyStored.length
      ? `${monthOf(emptyStored[0]).label} has no figures left. Enter at least one, or remove the month.`
      : '';
  useReportUnsaved('yelp', toSave.length > 0);

  const options = Array.from({ length: MONTHS_BACK }, (_, i) => shiftMonth(latest, i)).filter((key) => !keys.includes(key));
  const [adding, setAdding] = useState('');
  const addKey = options.includes(adding) ? adding : (options[0] ?? '');
  const firstInput = useRef<HTMLInputElement>(null);
  const [focusKey, setFocusKey] = useState(focus ?? '');
  useEffect(() => {
    if (focusKey) firstInput.current?.focus();
  }, [focusKey]);

  function edit(key: string, field: YelpField, value: string) {
    setSaved(false);
    setEdits((current) => ({ ...current, [key]: { ...draftOf(key), [field]: value } }));
    setFileOf(({ [key]: _gone, ...rest }) => rest);
  }

  function discard() {
    setEdits({});
    setAdded([]);
    setFileOf({});
    setNotes([]);
    setMessage(null);
  }

  async function importFile(file: File) {
    setBusy(true);
    setMessage(null);
    setNotes([]);
    try {
      const data = await readFile<YelpMonth>(domain, 'yelp', file);
      const read = Object.keys(data.months);
      setEdits((current) => ({ ...current, ...Object.fromEntries(read.map((key) => [key, yelpDraft(data.months[key])])) }));
      setAdded((current) => [...new Set([...current, ...read.filter((key) => !byMonth.has(key))])]);
      setFileOf((current) => ({ ...current, ...Object.fromEntries(read.map((key) => [key, data.file])) }));
      setNotes(data.notes);
      setSaved(false);
      setMessage({ tone: 'good', text: `Read ${listMonths(read)} from ${data.file}. Check the figures below, then save.` });
    } catch (error) {
      setMessage({ tone: 'bad', text: (error as Error).message });
    }
    setBusy(false);
  }

  async function save() {
    if (!toSave.length || invalid) return;
    const groups = new Map<string, Record<string, unknown>>();
    const values: Record<string, YelpMonth> = {};
    for (const key of toSave) {
      const draft = draftOf(key);
      const call = parseCall(draft.avgCallSeconds);
      values[key] = {
        impressions: parseFigure(draft.impressions),
        clicks: parseFigure(draft.clicks),
        cpc: parseFigure(draft.cpc),
        spend: parseFigure(draft.spend),
        leads: parseFigure(draft.leads),
        calls: parseFigure(draft.calls),
        avgCallSeconds: call,
        recordedAvgCallSeconds: call,
      };
      const file = fileOf[key] ?? '';
      groups.set(file, { ...(groups.get(file) ?? {}), [key]: values[key] });
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveMonths(domain, 'yelp', groups);
    } catch (error) {
      setBusy(false);
      setMessage({ tone: 'bad', text: (error as Error).message });
      return;
    }
    const now = new Date().toISOString();
    setStored((current) => {
      const next = new Map(current.map((m) => [m.month, m]));
      for (const key of toSave) {
        const from: ImportRef = { id: 'entered', file: fileOf[key] ?? '', uploadedAt: now, entered: true };
        next.set(key, { month: key, value: values[key], from, inWorkbook: next.get(key)?.inWorkbook ?? false });
      }
      return [...next.values()];
    });
    setEdits({});
    setAdded((current) => current.filter((key) => !toSave.includes(key)));
    setFileOf({});
    setNotes([]);
    setBusy(false);
    setSaved(true);
    startTransition(() => router.refresh());
  }

  async function remove(key: string) {
    const entry = byMonth.get(key);
    if (!entry) {
      setAdded((current) => current.filter((k) => k !== key));
      setEdits(({ [key]: _gone, ...rest }) => rest);
      setFileOf(({ [key]: _gone, ...rest }) => rest);
      return;
    }
    const after = entry.inWorkbook ? 'The workbook’s figures for that month show again.' : 'That month will have no Yelp figures.';
    if (!window.confirm(`Remove the Yelp figures entered for ${monthOf(key).label}? ${after}`)) return;
    setBusy(true);
    try {
      await saveMonths(domain, 'yelp', new Map([['', { [key]: null }]]));
      setEdits(({ [key]: _gone, ...rest }) => rest);
      setMessage({ tone: 'good', text: `Removed the figures entered for ${monthOf(key).label}. ${after}` });
      startTransition(() => router.refresh());
    } catch (error) {
      setMessage({ tone: 'bad', text: (error as Error).message });
    }
    setBusy(false);
  }

  function download() {
    const rows = [...keys].reverse().map((key) => {
      const d = draftOf(key);
      return [csvMonth(key), ...YELP_FIELDS.map((f) => d[f.key])];
    });
    if (!keys.includes(latest)) rows.push([csvMonth(latest), ...YELP_FIELDS.map(() => '')]);
    downloadCsv(`${domain}-yelp-ads.csv`, [['Month', ...YELP_FIELDS.map((f) => f.label)], ...rows]);
  }

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Yelp Ads figures</h3>
          <div className="card-sub">
            {clientName} · one row per month, as Yelp’s ad reporting shows it. Type the figures in, or import a CSV or Excel file with the same columns.
          </div>
        </div>
        <div className="fig-tools">
          <FileButton disabled={busy} onFile={importFile} />
          <DownloadButton onClick={download} />
        </div>
      </div>

      {message && (
        <p role="status" className={`fig-msg ${message.tone}`}>
          {message.text}
        </p>
      )}
      {notes.length > 0 && (
        <ul className="fig-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      {keys.length ? (
        <div className="tbl-wrap" style={{ marginTop: 12 }}>
          <table className="tbl fig-grid">
            <thead>
              <tr>
                <th>Month</th>
                {YELP_FIELDS.map((f) => (
                  <th key={f.key} className="num">
                    {f.label}
                  </th>
                ))}
                <th>Source</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const draft = draftOf(key);
                const entry = byMonth.get(key);
                const isChanged = changed.includes(key);
                return (
                  <tr key={key}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <b>{monthOf(key).label}</b>
                    </td>
                    {YELP_FIELDS.map((f, i) => {
                      const was = yelpDraft(entry?.value)[f.key];
                      return (
                        <td key={f.key}>
                          <input
                            ref={key === focusKey && i === 0 ? firstInput : undefined}
                            className={entry && draft[f.key].trim() !== was.trim() ? 'fig-in changed' : 'fig-in'}
                            inputMode={f.key === 'avgCallSeconds' ? 'text' : 'decimal'}
                            aria-label={`${f.label}, ${monthOf(key).label}`}
                            aria-invalid={bad(parseYelpField(f.key, draft[f.key]))}
                            value={draft[f.key]}
                            onChange={(event) => edit(key, f.key, event.target.value)}
                          />
                        </td>
                      );
                    })}
                    <td>
                      <Source from={entry?.from} changed={isChanged && !!entry} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {(!entry || entry.from.entered) && (
                        <button type="button" className="btn sm" disabled={busy} onClick={() => remove(key)}>
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="foot-note" style={{ margin: '12px 0 0' }}>
          No Yelp figures for {clientName} yet. Add a month below, or import a file.
        </p>
      )}

      {options.length > 0 && (
        <div className="fig-add">
          <select aria-label="Month to add" value={addKey} onChange={(event) => setAdding(event.target.value)}>
            {options.map((key) => (
              <option key={key} value={key}>
                {monthOf(key).label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn sm"
            disabled={!addKey}
            onClick={() => {
              setAdded((current) => [...current, addKey]);
              setFocusKey(addKey);
              setAdding('');
            }}
          >
            Add month
          </button>
          <span className="foot-note">Complete months only: a month still running would read as a fall.</span>
        </div>
      )}

      <SaveBar changed={toSave.length} busy={busy} invalid={invalid} saved={saved} onSave={save} onDiscard={discard} />
    </section>
  );
}

/* ── Business Profile ────────────────────────────────────────────────── */

type LocationDraft = { store: string; name: string; address: string; calls: string; visits: string };

const locationDraft = (l: GbpLocation, figures = true): LocationDraft => ({
  store: l.store,
  name: l.name,
  address: l.address,
  calls: figures ? showFigure(l.calls) : '',
  visits: figures ? showFigure(l.visits) : '',
});

const sameLocations = (a: LocationDraft[], b: LocationDraft[]) => a.length === b.length && a.every((row, i) => sameDraft(row, b[i]));

const gbpTotal = (month: GbpMonth, field: 'calls' | 'visits') =>
  month.locations.some((l) => l[field] != null) ? month.locations.reduce((sum, l) => sum + (l[field] ?? 0), 0) : null;

const GBP_COLUMNS = [
  { key: 'store', label: 'Store code', text: true },
  { key: 'name', label: 'Business name', text: true },
  { key: 'address', label: 'Address', text: true },
  { key: 'calls', label: 'Phone calls', text: false },
  { key: 'visits', label: 'Website visits', text: false },
] as const;

export function GbpFigures({
  domain,
  clientName,
  latest,
  months,
  focus,
}: {
  domain: string;
  clientName: string;
  /** The latest complete month. */
  latest: string;
  months: FigureMonth<GbpMonth>[];
  /** A month to open with (from a screen's "Enter figures" link). */
  focus?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [stored, setStored] = useState(months);
  useEffect(() => setStored(months), [months]);
  const byMonth = new Map(stored.map((m) => [m.month, m]));

  const [selected, setSelected] = useState(focus ?? latest);
  const [edits, setEdits] = useState<Record<string, LocationDraft[]>>({});
  const [fileOf, setFileOf] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  /** A month's rows as on record; a month without figures starts from the nearest month's locations, figures blank. */
  const base = (key: string): LocationDraft[] => {
    const own = byMonth.get(key);
    if (own) return own.value.locations.map((l) => locationDraft(l));
    const near = stored.find((m) => m.month < key) ?? stored[stored.length - 1];
    if (near) return near.value.locations.map((l) => locationDraft(l, false));
    return [{ store: '', name: clientName, address: '', calls: '', visits: '' }];
  };
  const rowsOf = (key: string) => edits[key] ?? base(key);
  const changed = Object.keys(edits)
    .filter((key) => !sameLocations(edits[key], base(key)))
    .sort()
    .reverse();
  const withFigures = (rows: LocationDraft[]) => rows.filter((r) => r.calls.trim() || r.visits.trim());
  const toSave = changed.filter((key) => byMonth.has(key) || withFigures(rowsOf(key)).length);
  const problems = toSave.flatMap((key) => {
    const rows = rowsOf(key);
    const label = monthOf(key).label;
    if (rows.some((r) => bad(parseFigure(r.calls)) || bad(parseFigure(r.visits)))) return [`Fix the highlighted figures in ${label} first.`];
    if (!withFigures(rows).length) return [`${label} has no calls or visits left. Enter them for at least one location, or remove the month.`];
    if (withFigures(rows).some((r) => !r.store.trim() && !r.name.trim())) return [`Every location in ${label} needs a store code or a business name.`];
    return [];
  });
  const invalid = problems[0] ?? '';
  useReportUnsaved('gbp', toSave.length > 0);

  const choices = [...new Set([...Array.from({ length: MONTHS_BACK }, (_, i) => shiftMonth(latest, i)), ...stored.map((m) => m.month), ...Object.keys(edits)])]
    .sort()
    .reverse();
  const rows = rowsOf(selected);
  const entry = byMonth.get(selected);
  const near = !entry ? (stored.find((m) => m.month < selected) ?? stored[stored.length - 1]) : undefined;

  function setRows(key: string, next: LocationDraft[]) {
    setSaved(false);
    setEdits((current) => ({ ...current, [key]: next }));
    setFileOf(({ [key]: _gone, ...rest }) => rest);
  }

  function discard() {
    setEdits({});
    setFileOf({});
    setNotes([]);
    setMessage(null);
  }

  async function importFile(file: File) {
    setBusy(true);
    setMessage(null);
    setNotes([]);
    try {
      const data = await readFile<GbpMonth>(domain, 'gbp', file);
      const read = Object.keys(data.months).sort();
      setEdits((current) => ({ ...current, ...Object.fromEntries(read.map((key) => [key, data.months[key].locations.map((l) => locationDraft(l))])) }));
      setFileOf((current) => ({ ...current, ...Object.fromEntries(read.map((key) => [key, data.file])) }));
      setSelected(read[read.length - 1]);
      setNotes(data.notes);
      setSaved(false);
      setMessage({ tone: 'good', text: `Read ${listMonths(read)} from ${data.file}. Check each month below, then save.` });
    } catch (error) {
      setMessage({ tone: 'bad', text: (error as Error).message });
    }
    setBusy(false);
  }

  async function save() {
    if (!toSave.length || invalid) return;
    const groups = new Map<string, Record<string, unknown>>();
    const values: Record<string, GbpMonth> = {};
    for (const key of toSave) {
      values[key] = {
        locations: withFigures(rowsOf(key)).map((r) => ({
          store: r.store.trim(),
          name: r.name.trim(),
          address: r.address.trim(),
          calls: parseFigure(r.calls),
          visits: parseFigure(r.visits),
        })),
      };
      const file = fileOf[key] ?? '';
      groups.set(file, { ...(groups.get(file) ?? {}), [key]: values[key] });
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveMonths(domain, 'gbp', groups);
    } catch (error) {
      setBusy(false);
      setMessage({ tone: 'bad', text: (error as Error).message });
      return;
    }
    const now = new Date().toISOString();
    setStored((current) => {
      const next = new Map(current.map((m) => [m.month, m]));
      for (const key of toSave) {
        const from: ImportRef = { id: 'entered', file: fileOf[key] ?? '', uploadedAt: now, entered: true };
        next.set(key, { month: key, value: values[key], from, inWorkbook: next.get(key)?.inWorkbook ?? false });
      }
      return [...next.values()].sort((a, b) => b.month.localeCompare(a.month));
    });
    setEdits({});
    setFileOf({});
    setNotes([]);
    setBusy(false);
    setSaved(true);
    startTransition(() => router.refresh());
  }

  async function remove(key: string) {
    const own = byMonth.get(key);
    if (!own) return;
    const after = own.inWorkbook ? 'The workbook’s figures for that month show again.' : 'That month will have no Business Profile figures.';
    if (!window.confirm(`Remove the Business Profile figures entered for ${monthOf(key).label}? ${after}`)) return;
    setBusy(true);
    try {
      await saveMonths(domain, 'gbp', new Map([['', { [key]: null }]]));
      setEdits(({ [key]: _gone, ...rest }) => rest);
      setMessage({ tone: 'good', text: `Removed the figures entered for ${monthOf(key).label}. ${after}` });
      startTransition(() => router.refresh());
    } catch (error) {
      setMessage({ tone: 'bad', text: (error as Error).message });
    }
    setBusy(false);
  }

  function download() {
    downloadCsv(`${domain}-business-profile-${selected}.csv`, [
      ['Month', ...GBP_COLUMNS.map((c) => c.label)],
      ...rows.map((r) => [csvMonth(selected), r.store, r.name, r.address, r.calls, r.visits]),
    ]);
  }

  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>Business Profile figures</h3>
          <div className="card-sub">
            {clientName} · phone calls and website visits per location, a month at a time. Type them in, or import a CSV or Excel file
            with the same columns. Once Google’s own figures are connected, they are used instead for every month Google has.
          </div>
        </div>
        <div className="fig-tools">
          <FileButton disabled={busy} onFile={importFile} />
          <DownloadButton onClick={download} />
        </div>
      </div>

      {message && (
        <p role="status" className={`fig-msg ${message.tone}`}>
          {message.text}
        </p>
      )}
      {notes.length > 0 && (
        <ul className="fig-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      <div className="fig-add" style={{ marginTop: 12 }}>
        <label className="fld" style={{ minWidth: 240 }}>
          Month
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {choices.map((key) => (
              <option key={key} value={key}>
                {monthOf(key).label}
                {changed.includes(key) ? ' · unsaved' : byMonth.has(key) ? ' · on record' : ''}
              </option>
            ))}
          </select>
        </label>
        <span className="foot-note" style={{ alignSelf: 'flex-end', paddingBottom: 10 }}>
          {entry ? (
            <Source from={entry.from} changed={changed.includes(selected)} />
          ) : near ? (
            `No figures for ${monthOf(selected).label} yet. The locations are copied from ${monthOf(near.month).label}; enter this month’s calls and visits.`
          ) : (
            `No figures for ${monthOf(selected).label} yet.`
          )}
        </span>
      </div>

      <div className="tbl-wrap" style={{ marginTop: 12 }}>
        <table className="tbl fig-grid">
          <thead>
            <tr>
              {GBP_COLUMNS.map((c) => (
                <th key={c.key} className={c.text ? undefined : 'num'}>
                  {c.label}
                </th>
              ))}
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {GBP_COLUMNS.map((c) => {
                  const value = row[c.key];
                  const was = entry?.value.locations[i] ? locationDraft(entry.value.locations[i])[c.key] : null;
                  return (
                    <td key={c.key}>
                      <input
                        className={`fig-in${c.text ? ' text' : ''}${was != null && value.trim() !== was.trim() ? ' changed' : ''}`}
                        inputMode={c.text ? 'text' : 'decimal'}
                        aria-label={`${c.label}, location ${i + 1}, ${monthOf(selected).label}`}
                        aria-invalid={!c.text && bad(parseFigure(value))}
                        value={value}
                        style={c.key === 'address' ? { minWidth: 220 } : c.key === 'name' ? { minWidth: 180 } : undefined}
                        onChange={(event) => setRows(selected, rows.map((r, j) => (j === i ? { ...r, [c.key]: event.target.value } : r)))}
                      />
                    </td>
                  );
                })}
                <td style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    className="btn sm"
                    aria-label={`Remove location ${i + 1}`}
                    title="Remove this location from the month"
                    disabled={busy || rows.length === 1}
                    onClick={() => setRows(selected, rows.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="fig-add">
        <button
          type="button"
          className="btn sm"
          disabled={busy || rows.length >= 200}
          onClick={() => setRows(selected, [...rows, { store: '', name: '', address: '', calls: '', visits: '' }])}
        >
          Add location
        </button>
        <span className="foot-note">A location left without calls or visits is not saved for this month.</span>
      </div>

      {stored.length > 0 && (
        <div className="set-sec">
          <h4>Months on record</h4>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Locations</th>
                  <th className="num">Phone calls</th>
                  <th className="num">Website visits</th>
                  <th>Source</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {stored.map((m) => (
                  <tr key={m.month}>
                    <td>
                      <b>{monthOf(m.month).label}</b>
                    </td>
                    <td className="num">{m.value.locations.length}</td>
                    <td className="num">{gbpTotal(m.value, 'calls')?.toLocaleString('en-US') ?? '—'}</td>
                    <td className="num">{gbpTotal(m.value, 'visits')?.toLocaleString('en-US') ?? '—'}</td>
                    <td>
                      <Source from={m.from} changed={changed.includes(m.month)} />
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <span className="actions" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn sm" disabled={m.month === selected} onClick={() => setSelected(m.month)}>
                          {m.month === selected ? 'Shown above' : 'Edit'}
                        </button>
                        {m.from.entered && (
                          <button type="button" className="btn sm" disabled={busy} onClick={() => remove(m.month)}>
                            Remove
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SaveBar changed={toSave.length} busy={busy} invalid={invalid} saved={saved} onSave={save} onDiscard={discard} />
    </section>
  );
}
