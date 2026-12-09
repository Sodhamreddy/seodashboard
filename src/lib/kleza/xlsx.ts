/**
 * Reads an .xlsx workbook into plain cell grids: no dependency beyond Node's
 * zlib and the cheerio the app already has.
 *
 * An .xlsx file is a zip of XML parts. This reads the zip's central
 * directory, inflates the parts it needs (workbook, relationships, shared
 * strings, styles, sheets, drawings) and turns each sheet into rows of
 * string | number | Date | null. Numbers formatted as dates come back as
 * Dates (UTC), so a month header reads as a month, not 46296.
 *
 * Server-only. Bounded: refuses archives with too many parts or that inflate
 * past 60 MB, so a crafted upload cannot exhaust memory.
 */
import { inflateRawSync } from 'node:zlib';
import { load, type CheerioAPI } from 'cheerio';

export type Cell = string | number | Date | null;

export type Sheet = {
  name: string;
  /** Hidden or very hidden in Excel. */
  hidden: boolean;
  /** rows[r][c], zero-based; ragged, trailing blanks trimmed. */
  rows: Cell[][];
  /** Merged ranges, "B2:F2". */
  merged: string[];
  /** Pictures placed on the sheet (screenshots and the like). */
  images: number;
};

export class WorkbookError extends Error {}

const MAX_PARTS = 2000;
const MAX_INFLATED = 60 * 1024 * 1024;

/* ── Zip ─────────────────────────────────────────────────────────────── */

function unzip(buffer: Buffer): Map<string, Buffer> {
  // End of central directory: 22 bytes, then up to 64 KB of comment.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new WorkbookError('This is not an .xlsx file (no zip directory found).');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (count > MAX_PARTS) throw new WorkbookError('The workbook has too many parts to read.');

  const parts = new Map<string, Buffer>();
  let inflated = 0;
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new WorkbookError('The workbook’s zip directory is damaged.');
    const method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    if (buffer.readUInt32LE(local) !== 0x04034b50) throw new WorkbookError('The workbook’s zip entries are damaged.');
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + compressed);
    let data: Buffer;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: MAX_INFLATED });
    else continue; // Not a method Excel writes; skip the part.
    inflated += data.length;
    if (inflated > MAX_INFLATED) throw new WorkbookError('The workbook is too large to read.');
    parts.set(name.replace(/^\/+/, ''), data);
  }
  return parts;
}

/* ── XML helpers ─────────────────────────────────────────────────────── */

const xml = (data: Buffer | undefined): CheerioAPI | null => (data ? load(data.toString('utf8'), { xmlMode: true }) : null);

/** A relationship target, resolved against the part that owns it. */
function resolveTarget(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') parts.pop();
    else if (step !== '.') parts.push(step);
  }
  return parts.join('/');
}

function relationships(parts: Map<string, Buffer>, owner: string): Map<string, { target: string; type: string }> {
  const slash = owner.lastIndexOf('/');
  const relsPath = `${owner.slice(0, slash)}/_rels/${owner.slice(slash + 1)}.rels`;
  const $ = xml(parts.get(relsPath));
  const map = new Map<string, { target: string; type: string }>();
  $?.('Relationship').each((_, el) => {
    const id = $(el).attr('Id');
    const target = $(el).attr('Target');
    if (id && target && $(el).attr('TargetMode') !== 'External') {
      map.set(id, { target: resolveTarget(owner, target), type: $(el).attr('Type') ?? '' });
    }
  });
  return map;
}

/** Column letters to a zero-based index: A → 0, AB → 27. */
export function columnIndex(letters: string) {
  let index = 0;
  for (const ch of letters.toUpperCase()) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index - 1;
}

/* ── Dates ───────────────────────────────────────────────────────────── */

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

/** Whether a number format shows a date or time. */
function isDateFormat(code: string) {
  const bare = code
    .replace(/"[^"]*"/g, '') // quoted literals
    .replace(/\[[^\]]*\]/g, '') // colours, locales, elapsed-time brackets
    .replace(/\\./g, '');
  return /[dmyhs]/i.test(bare) && !/^general$/i.test(bare.trim());
}

/** An Excel serial date (1900 system) as a UTC Date. */
function serialToDate(serial: number, date1904: boolean) {
  const days = date1904 ? serial + 1462 : serial;
  return new Date(Math.round((days - 25569) * 86_400_000));
}

/* ── Workbook ────────────────────────────────────────────────────────── */

export function readWorkbook(buffer: Buffer): Sheet[] {
  const parts = unzip(buffer);
  const workbookPath = 'xl/workbook.xml';
  const $wb = xml(parts.get(workbookPath));
  if (!$wb) throw new WorkbookError('This .xlsx file has no workbook part.');
  const date1904 = ['1', 'true'].includes($wb('workbookPr').attr('date1904') ?? '');
  const rels = relationships(parts, workbookPath);

  // Shared strings: rich-text runs joined, phonetic hints left out.
  const strings: string[] = [];
  const $ss = xml(parts.get('xl/sharedStrings.xml'));
  $ss?.('si').each((_, si) => {
    strings.push(
      $ss(si)
        .find('t')
        .filter((__, t) => $ss(t).parents('rPh').length === 0)
        .map((__, t) => $ss(t).text())
        .get()
        .join(''),
    );
  });

  // Styles: which cell formats are dates.
  const dateStyles = new Set<number>();
  const $st = xml(parts.get('xl/styles.xml'));
  if ($st) {
    const custom = new Map<number, string>();
    $st('numFmts numFmt').each((_, el) => {
      custom.set(Number($st(el).attr('numFmtId')), $st(el).attr('formatCode') ?? '');
    });
    $st('cellXfs > xf').each((i, el) => {
      const id = Number($st(el).attr('numFmtId') ?? 0);
      const code = custom.get(id);
      if (code ? isDateFormat(code) : BUILTIN_DATE_FORMATS.has(id)) dateStyles.add(i);
    });
  }

  const sheets: Sheet[] = [];
  $wb('sheets > sheet').each((_, el) => {
    const name = ($wb(el).attr('name') ?? '').trim();
    const state = $wb(el).attr('state') ?? 'visible';
    const relId = $wb(el).attr('r:id') ?? '';
    const path = rels.get(relId)?.target;
    const $s = path ? xml(parts.get(path)) : null;
    if (!path || !$s) return;

    const rows: Cell[][] = [];
    $s('sheetData > row').each((__, rowEl) => {
      const r = Number($s(rowEl).attr('r') ?? rows.length + 1) - 1;
      const row: Cell[] = [];
      $s(rowEl)
        .children('c')
        .each((___, c) => {
          const ref = $s(c).attr('r') ?? '';
          const col = columnIndex(ref.replace(/\d+/g, ''));
          const type = $s(c).attr('t') ?? 'n';
          const v = $s(c).children('v').text();
          let value: Cell = null;
          if (type === 's') value = strings[Number(v)] ?? null;
          else if (type === 'inlineStr') value = $s(c).find('is t').map((____, t) => $s(t).text()).get().join('');
          else if (type === 'str') value = v;
          else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
          else if (type === 'e') value = null;
          else if (v !== '') {
            const n = Number(v);
            value = Number.isNaN(n) ? v : dateStyles.has(Number($s(c).attr('s') ?? 0)) ? serialToDate(n, date1904) : n;
          }
          if (typeof value === 'string' && value.trim() === '') value = null;
          if (col >= 0) row[col] = value;
        });
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
      while (row.length && row[row.length - 1] == null) row.pop();
      rows[r] = row;
    });
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];

    const merged = $s('mergeCells mergeCell')
      .map((__, m) => $s(m).attr('ref') ?? '')
      .get()
      .filter(Boolean);

    // Pictures: the sheet's drawing part, counted by picture element.
    let images = 0;
    const drawingRel = $s('drawing').attr('r:id');
    const drawingPath = drawingRel ? relationships(parts, path).get(drawingRel)?.target : undefined;
    const $d = drawingPath ? xml(parts.get(drawingPath)) : null;
    if ($d) images = $d('xdr\\:pic, pic').length;

    sheets.push({ name, hidden: state !== 'visible', rows, merged, images });
  });
  if (!sheets.length) throw new WorkbookError('The workbook has no readable sheets.');
  return sheets;
}

/* ── CSV ─────────────────────────────────────────────────────────────── */

/**
 * A .csv file as a one-sheet workbook, every cell text (or null when blank).
 * The delimiter is whichever of comma, semicolon or tab the first line uses
 * most, so a file saved by Excel in any locale reads. Quoted fields may hold
 * delimiters, doubled quotes and line breaks.
 */
export function readCsv(raw: string): Sheet[] {
  const source = raw.replace(/^\uFEFF/, '');
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const delimiter = [',', ';', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ',');
  const rows: Cell[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    const cells: Cell[] = row.map((value) => value.trim() || null);
    while (cells.length && cells[cells.length - 1] == null) cells.pop();
    rows.push(cells);
    row = [];
    field = '';
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && !field.trim()) {
      quoted = true;
      field = '';
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      endRow();
    } else field += ch;
  }
  if (field || row.length) endRow();
  return [{ name: 'CSV', hidden: false, rows, merged: [], images: 0 }];
}
