import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { loadClients } from '@/lib/clients';
import { saveEntered } from '@/lib/kleza/imports';
import { lastFullMonth, monthOf } from '@/lib/kleza/period';
import { readFigureTable, type FigureSection, type GbpLocation, type GbpMonth, type YelpMonth } from '@/lib/kleza/workbook';
import { readCsv, readWorkbook, WorkbookError } from '@/lib/kleza/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const MAX_MONTHS = 60;
const MAX_LOCATIONS = 200;

const isSection = (value: unknown): value is FigureSection => value === 'yelp' || value === 'gbp';

const COLUMNS: Record<FigureSection, string> = {
  yelp: 'a Month column and Yelp figures (Impressions, Clicks, Avg. CPC, Spend, Leads, Calls, Avg. call)',
  gbp: 'a Month column and Phone calls or Website visits (with Store code, Business name and Address for each location)',
};

/**
 * Yelp Ads and Business Profile figures entered on Data Import.
 *
 * POST multipart/form-data { domain, section, file }: reads a CSV or Excel
 * table and answers with the months in it, for the editor to show before
 * anything is saved. Stores nothing.
 *
 * PUT { domain, section, months: { "2026-10": figures | null }, file? }:
 * saves the months; null removes a month's entry. `file` names the table the
 * figures were imported from, when they were.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const domain = String(form?.get('domain') ?? '').trim().toLowerCase();
  const section = form?.get('section');
  const file = form?.get('file');
  if (!domain || !isSection(section) || !(file instanceof Blob)) {
    return NextResponse.json({ error: 'Choose a client and a .csv or .xlsx file.' }, { status: 400 });
  }
  const client = (await loadClients()).find((entry) => entry.domain === domain);
  if (!client) return NextResponse.json({ error: 'That client is not on the roster.' }, { status: 404 });

  const name = ('name' in file && typeof file.name === 'string' ? file.name : 'figures.csv').replace(/[\\/]/g, '_').slice(0, 160);
  const csv = /\.csv$/i.test(name);
  if (!csv && !/\.xlsx$/i.test(name)) {
    return NextResponse.json({ error: 'Only .csv and .xlsx files can be imported (save .xls files as .xlsx first).' }, { status: 415 });
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'The file is larger than 5 MB.' }, { status: 413 });

  const buffer = Buffer.from(await file.arrayBuffer());
  let table;
  try {
    const sheets = csv ? readCsv(buffer.toString('utf8')) : readWorkbook(buffer);
    table = section === 'yelp' ? readFigureTable('yelp', sheets, client.name) : readFigureTable('gbp', sheets, client.name);
  } catch (error) {
    const message = error instanceof WorkbookError ? error.message : 'The file could not be read.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
  if (!table) {
    return NextResponse.json({ error: `No table with ${COLUMNS[section]} was found. Download the CSV for the columns it reads.` }, { status: 422 });
  }

  // Only complete months are reported; a month in progress would read as a fall.
  const latest = lastFullMonth();
  const notes = [...table.notes];
  const months: Record<string, YelpMonth | GbpMonth> = {};
  for (const [key, value] of Object.entries(table.months).sort(([a], [b]) => b.localeCompare(a))) {
    if (key > latest) notes.push(`${monthOf(key).label} is not over yet and was left out.`);
    else if (Object.keys(months).length >= MAX_MONTHS) notes.push(`${monthOf(key).label} was left out: at most ${MAX_MONTHS} months per file.`);
    else months[key] = value;
  }
  if (!Object.keys(months).length) {
    return NextResponse.json({ error: ['No complete month with figures was found.', ...notes].join(' ') }, { status: 422 });
  }
  return NextResponse.json({ ok: true, file: name, months, notes });
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    domain?: unknown;
    section?: unknown;
    months?: unknown;
    file?: unknown;
  } | null;
  const domain = String(body?.domain ?? '').trim().toLowerCase();
  const section = body?.section;
  const months = body?.months;
  if (!domain || !isSection(section) || !months || typeof months !== 'object' || Array.isArray(months)) {
    return NextResponse.json({ error: 'domain, section and months are required.' }, { status: 400 });
  }
  if (!(await loadClients()).some((entry) => entry.domain === domain)) {
    return NextResponse.json({ error: 'That client is not on the roster.' }, { status: 404 });
  }
  const entries = Object.entries(months as Record<string, unknown>);
  if (!entries.length || entries.length > MAX_MONTHS) {
    return NextResponse.json({ error: `Send between 1 and ${MAX_MONTHS} months.` }, { status: 400 });
  }

  const latest = lastFullMonth();
  const problems: string[] = [];
  const clean: Record<string, YelpMonth | GbpMonth | null> = {};
  for (const [key, raw] of entries) {
    if (!MONTH.test(key) || key > latest) {
      problems.push(`${MONTH.test(key) ? monthOf(key).label : `“${key}”`} is not a complete month.`);
      continue;
    }
    clean[key] = raw == null ? null : section === 'yelp' ? yelpMonth(raw, key, problems) : gbpMonth(raw, key, problems);
  }
  if (problems.length) return NextResponse.json({ error: problems.join(' ') }, { status: 400 });

  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  const file = typeof body?.file === 'string' && body.file.trim() ? body.file.trim().replace(/[\\/]/g, '_').slice(0, 160) : undefined;
  await saveEntered(domain, section, clean, session?.u ?? 'admin', file);
  return NextResponse.json({ ok: true });
}

/* ── Checks ──────────────────────────────────────────────────────────── */

function figure(value: unknown, what: string, key: string, problems: string[]): number | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12) {
    problems.push(`${monthOf(key).label}: ${what} must be a number of zero or more.`);
    return null;
  }
  return value;
}

const words = (value: unknown, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function yelpMonth(raw: unknown, key: string, problems: string[]): YelpMonth | null {
  if (typeof raw !== 'object' || raw == null) {
    problems.push(`${monthOf(key).label}: no figures were sent.`);
    return null;
  }
  const r = raw as Record<string, unknown>;
  const before = problems.length;
  const call = figure(r.avgCallSeconds, 'average call length', key, problems);
  const month: YelpMonth = {
    impressions: figure(r.impressions, 'impressions', key, problems),
    clicks: figure(r.clicks, 'clicks', key, problems),
    cpc: figure(r.cpc, 'average cost per click', key, problems),
    spend: figure(r.spend, 'spend', key, problems),
    leads: figure(r.leads, 'leads', key, problems),
    calls: figure(r.calls, 'calls', key, problems),
    avgCallSeconds: call == null ? null : Math.round(call),
    recordedAvgCallSeconds: call == null ? null : Math.round(call),
  };
  if (problems.length === before && Object.values(month).every((v) => v == null)) {
    problems.push(`${monthOf(key).label}: enter at least one figure, or remove the month.`);
  }
  return month;
}

function gbpMonth(raw: unknown, key: string, problems: string[]): GbpMonth | null {
  const list = typeof raw === 'object' && raw != null ? (raw as { locations?: unknown }).locations : null;
  if (!Array.isArray(list) || !list.length || list.length > MAX_LOCATIONS) {
    problems.push(`${monthOf(key).label}: send between 1 and ${MAX_LOCATIONS} locations.`);
    return null;
  }
  const before = problems.length;
  const locations: GbpLocation[] = [];
  for (const item of list) {
    const r = (typeof item === 'object' && item != null ? item : {}) as Record<string, unknown>;
    const location: GbpLocation = {
      store: words(r.store, 60),
      name: words(r.name),
      address: words(r.address, 300),
      calls: figure(r.calls, 'phone calls', key, problems),
      visits: figure(r.visits, 'website visits', key, problems),
    };
    const unnamed = `${monthOf(key).label}: every location needs a store code or a business name.`;
    if (!location.store && !location.name && !problems.includes(unnamed)) problems.push(unnamed);
    locations.push(location);
  }
  if (problems.length === before && locations.every((l) => l.calls == null && l.visits == null)) {
    problems.push(`${monthOf(key).label}: enter calls or visits for at least one location.`);
  }
  return { locations };
}
