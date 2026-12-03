/**
 * Imported monthly workbooks, per client, under `.data/imports/<domain>/`.
 *
 * Every upload is kept as its own version — the parsed JSON beside the
 * original file — and nothing is overwritten. The client screens read the
 * merged view: for each section and month, the newest upload that has that
 * month wins, so re-importing October replaces October and leaves August as
 * the earlier file had it.
 *
 * Server-only.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  emptyWorkbookData,
  parseWorkbook,
  PARSER_VERSION,
  type ImportWarning,
  type ParsedWorkbook,
  type SheetMapping,
  type WorkbookData,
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

/** Where a merged figure came from: the file and when it was uploaded. */
export type ImportRef = { id: string; file: string; uploadedAt: string };

export type ImportedView = WorkbookData & {
  /** section → month → the upload it came from ('serp' and 'aiSerp' use key ''). */
  from: Partial<Record<keyof WorkbookData, Record<string, ImportRef>>>;
  /** Every month with any imported figure, oldest first. */
  months: string[];
  /** Newest upload, for "Last import" lines. */
  latest: ImportSummary | null;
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

/** Every upload for a client merged: newest wins per section and month. */
export async function loadImported(domain: string): Promise<ImportedView> {
  const records = await readRecords(domain);
  const view: ImportedView = { ...emptyWorkbookData(), from: {}, months: [], latest: null };
  const monthly = ['gbp', 'analytics', 'ads', 'yelp', 'yelpCalls', 'social'] as const;
  for (const record of records) {
    const ref: ImportRef = { id: record.id, file: record.file, uploadedAt: record.uploadedAt };
    for (const section of monthly) {
      const source = record.data[section] as Record<string, unknown>;
      for (const [month, value] of Object.entries(source ?? {})) {
        (view[section] as Record<string, unknown>)[month] = value;
        (view.from[section] ??= {})[month] = ref;
      }
    }
    if (record.data.serp) {
      view.serp = record.data.serp;
      view.from.serp = { '': ref };
    }
    if (record.data.aiSerp) {
      view.aiSerp = record.data.aiSerp;
      view.from.aiSerp = { '': ref };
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
