/**
 * Imported monthly workbooks, per client, under `.data/imports/<domain>/`.
 *
 * Every upload is kept as its own version — the parsed JSON beside the
 * original file — and nothing is overwritten. The client screens read the
 * merged view: for each section and month, the newest upload that has that
 * month wins, so re-importing October replaces October and leaves August as
 * the earlier file had it.
 *
 * Yelp Ads and Business Profile figures can also be entered on Data Import
 * (typed in, or imported as a plain table), kept per client under
 * `.data/figures/`. They merge in the same way: for each month, whichever was
 * saved last, an upload or an entry, is shown.
 *
 * Google's own Business Profile figures, where a client's listings are
 * connected, come first: a month Google has replaces what was saved for it,
 * and saved figures fill only the months Google does not have.
 *
 * Server-only.
 */
import { fromPagePlace } from './position';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadGbpLive } from '../providers/gbpPerformance';
import { enteredFiguresPath, readJson, writeJson } from '../store';
import {
  emptyWorkbookData,
  parseWorkbook,
  PARSER_VERSION,
  type FigureSection,
  type GbpMonth,
  type ImportWarning,
  type ParsedWorkbook,
  type SheetMapping,
  type WorkbookData,
  type YelpMonth,
} from './workbook';
import { readWorkbook } from './xlsx';

const ROOT = join(process.cwd(), '.data', 'imports');
const safe = (value: string) => value.replace(/[^a-z0-9._-]+/gi, '_').toLowerCase();
const dirOf = (domain: string) => join(ROOT, safe(domain));

export type ImportSummary = {
  id: string;
  domain: string;
  file: string;
  size: number;
  uploadedAt: string;
  uploadedBy: string;
  months: string[];
  names: string[];
  sheets: SheetMapping[];
  warnings: ImportWarning[];
  /** The parser that read it (absent: before versioning). */
  parser?: number;
};

export type ImportRecord = ImportSummary & { data: WorkbookData };

/**
 * Where a merged figure came from: the file and when it was uploaded. For
 * figures entered on Data Import, `entered` is set, `file` is the table they
 * were imported from ('' when typed in) and `uploadedAt` is when they were saved.
 */
/**
 * Where a month's figures came from: an upload, an entry (`entered`), Google
 * live (`live`, read at `uploadedAt`), or for a range added up from months of
 * several of those, which (`range`: "workbook, entered").
 */
export type ImportRef = {
  id: string;
  file: string;
  uploadedAt: string;
  entered?: true;
  live?: true;
  by?: string;
  range?: string;
  /** A range shown from only the months on record: how many of how many, and which ("Aug – Oct 2026"). */
  partial?: { have: number; of: number; months: string };
};

/** One month of figures entered on Data Import. */
export type EnteredFigure<T> = {
  value: T;
  savedAt: string;
  savedBy: string;
  /** The CSV or Excel file the figures were imported from; absent when typed in. */
  file?: string;
};

export type EnteredFigures = { yelp: Record<string, EnteredFigure<YelpMonth>>; gbp: Record<string, EnteredFigure<GbpMonth>> };

export type ImportedView = WorkbookData & {
  /** section → month → the upload it came from ('serp' and 'aiSerp' use key ''). */
  from: Partial<Record<keyof WorkbookData, Record<string, ImportRef>>>;
  /** Every month with any imported figure, oldest first. */
  months: string[];
  /** Newest upload, for "Last import" lines. */
  latest: ImportSummary | null;
  /** Google's live Business Profile figures, when they were asked for: whether they came, and why not. */
  gbpLive?: { state: 'live' | 'off'; reason: string; listings: number; fetchedAt: string | null; fix?: 'settings' };
};

export async function saveImport(
  domain: string,
  file: string,
  original: Buffer,
  parsed: ParsedWorkbook,
  uploadedBy: string,
): Promise<ImportRecord> {
  const id = `imp_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  const record: ImportRecord = {
    id,
    domain,
    file: file.replace(/[\\/]/g, '_').slice(0, 160),
    size: original.length,
    uploadedAt: new Date().toISOString(),
    uploadedBy,
    months: parsed.months,
    names: parsed.names,
    sheets: parsed.sheets,
    warnings: parsed.warnings,
    parser: PARSER_VERSION,
    data: parsed.data,
  };
  const dir = dirOf(domain);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${id}.xlsx`), original);
  await writeFile(join(dir, `${id}.json`), JSON.stringify(record), 'utf8');
  return record;
}

async function readRecords(domain: string): Promise<ImportRecord[]> {
  let names: string[];
  try {
    names = await readdir(dirOf(domain));
  } catch {
    return [];
  }
  const records = await Promise.all(
    names
      .filter((name) => /^imp_[a-z0-9]+\.json$/.test(name))
      .map(async (name) => {
        try {
          const record = JSON.parse(await readFile(join(dirOf(domain), name), 'utf8')) as ImportRecord;
          return (record.parser ?? 1) < PARSER_VERSION ? await reparse(domain, record) : record;
        } catch {
          return null;
        }
      }),
  );
  return records.filter((r): r is ImportRecord => r != null).sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
}

/**
 * An upload read by an older parser, read again from its saved file and
 * stored back; the upload keeps its id, name and time. If the file is gone
 * or no longer parses, the stored reading stands.
 */
async function reparse(domain: string, record: ImportRecord): Promise<ImportRecord> {
  try {
    const original = await readFile(join(dirOf(domain), `${record.id}.xlsx`));
    const parsed = parseWorkbook(readWorkbook(original));
    const next: ImportRecord = {
      ...record,
      months: parsed.months,
      names: parsed.names,
      sheets: parsed.sheets,
      warnings: parsed.warnings,
      parser: PARSER_VERSION,
      data: parsed.data,
    };
    await writeFile(join(dirOf(domain), `${record.id}.json`), JSON.stringify(next), 'utf8');
    return next;
  } catch {
    return record;
  }
}

/** Uploads for a client, newest first, without their data. */
export async function listImports(domain: string): Promise<ImportSummary[]> {
  return (await readRecords(domain)).reverse().map(({ data: _data, ...summary }) => summary);
}

export async function deleteImport(domain: string, id: string): Promise<boolean> {
  if (!/^imp_[a-z0-9]+$/.test(id)) return false;
  const dir = dirOf(domain);
  const existed = (await readdir(dir).catch(() => [] as string[])).includes(`${id}.json`);
  await rm(join(dir, `${id}.json`), { force: true });
  await rm(join(dir, `${id}.xlsx`), { force: true });
  return existed;
}

export async function loadEntered(domain: string): Promise<EnteredFigures> {
  const stored = await readJson<Partial<EnteredFigures>>(enteredFiguresPath(domain), {});
  return { yelp: stored.yelp ?? {}, gbp: stored.gbp ?? {} };
}

/**
 * Saves a section's months for a client; a null month removes its entry, so
 * that month falls back to the workbook (or to nothing).
 */
export async function saveEntered(
  domain: string,
  section: FigureSection,
  months: Record<string, YelpMonth | GbpMonth | null>,
  savedBy: string,
  file?: string,
) {
  const figures = await loadEntered(domain);
  const target = figures[section] as Record<string, EnteredFigure<YelpMonth | GbpMonth>>;
  const savedAt = new Date().toISOString();
  for (const [month, value] of Object.entries(months)) {
    if (value == null) delete target[month];
    else target[month] = { value, savedAt, savedBy, ...(file ? { file } : {}) };
  }
  await writeJson(enteredFiguresPath(domain), figures);
}

function merge(records: ImportRecord[], entered: EnteredFigures): ImportedView {
  const view: ImportedView = { ...emptyWorkbookData(), from: {}, months: [], latest: null };
  const monthly = ['gbp', 'analytics', 'ads', 'yelp', 'yelpCalls', 'social'] as const;
  // "section month" → when the figures shown were saved, so a later entry or upload wins.
  const savedAt: Record<string, string> = {};
  for (const record of records) {
    const ref: ImportRef = { id: record.id, file: record.file, uploadedAt: record.uploadedAt };
    for (const section of monthly) {
      const source = record.data[section] as Record<string, unknown>;
      for (const [month, value] of Object.entries(source ?? {})) {
        (view[section] as Record<string, unknown>)[month] = value;
        (view.from[section] ??= {})[month] = ref;
        savedAt[`${section} ${month}`] = record.uploadedAt;
      }
    }
    if (record.data.serp) {
      // The sheet writes positions as page.place (1.3 = page 1, 3rd); everything past here reads plain positions (3).
      view.serp = { ...record.data.serp, rows: record.data.serp.rows.map((r) => ({ ...r, positions: r.positions.map(fromPagePlace) })) };
      view.from.serp = { '': ref };
    }
    if (record.data.aiSerp) {
      view.aiSerp = record.data.aiSerp;
      view.from.aiSerp = { '': ref };
    }
  }
  for (const section of ['yelp', 'gbp'] as const) {
    for (const [month, entry] of Object.entries(entered[section])) {
      if ((savedAt[`${section} ${month}`] ?? '') > entry.savedAt) continue;
      (view[section] as Record<string, unknown>)[month] = entry.value;
      (view.from[section] ??= {})[month] = { id: 'entered', file: entry.file ?? '', uploadedAt: entry.savedAt, entered: true, by: entry.savedBy };
    }
  }
  view.months = [
    ...new Set([...Object.keys(view.gbp), ...Object.keys(view.analytics), ...Object.keys(view.ads), ...Object.keys(view.yelp), ...Object.keys(view.social)]),
  ].sort();
  const newest = records[records.length - 1];
  if (newest) {
    const { data: _data, ...summary } = newest;
    view.latest = summary;
  }
  return view;
}

/**
 * Every upload and entry for a client merged: the latest saved wins per
 * section and month. With `liveGbp`, Google's Business Profile figures come
 * first for every month Google has; they are left out of `months`, so they do
 * not move the month a client's screens open on.
 */
export async function loadImported(domain: string, options: { liveGbp?: boolean } = {}): Promise<ImportedView> {
  const [records, entered, live] = await Promise.all([
    readRecords(domain),
    loadEntered(domain),
    options.liveGbp ? loadGbpLive(domain) : null,
  ]);
  const view = merge(records, entered);
  if (live) {
    // Live first: Google's month replaces a saved one.
    for (const [month, value] of Object.entries(live.months)) {
      view.gbp[month] = value;
      (view.from.gbp ??= {})[month] = { id: 'google', file: '', uploadedAt: live.fetchedAt ?? '', live: true };
    }
    view.gbpLive = { state: live.state, reason: live.reason, listings: live.listings, fetchedAt: live.fetchedAt, ...(live.fix ? { fix: live.fix } : {}) };
  }
  return view;
}

/** A month as Data Import's figure editor shows it. */
export type FigureMonth<T> = {
  month: string;
  value: T;
  from: ImportRef;
  /** An upload also has this month: removing the entry shows the upload's figures. */
  inWorkbook: boolean;
};

/** A section's months for the figure editor, newest first. */
export async function loadFigureMonths(domain: string, section: 'yelp'): Promise<FigureMonth<YelpMonth>[]>;
export async function loadFigureMonths(domain: string, section: 'gbp'): Promise<FigureMonth<GbpMonth>[]>;
export async function loadFigureMonths(domain: string, section: FigureSection): Promise<FigureMonth<YelpMonth | GbpMonth>[]> {
  const [records, entered] = await Promise.all([readRecords(domain), loadEntered(domain)]);
  const view = merge(records, entered);
  const uploaded = new Set(records.flatMap((record) => Object.keys(record.data[section] ?? {})));
  const byMonth = view[section] as Record<string, YelpMonth | GbpMonth>;
  return Object.keys(byMonth)
    .sort()
    .reverse()
    .map((month) => ({ month, value: byMonth[month], from: view.from[section]![month], inWorkbook: uploaded.has(month) }));
}
