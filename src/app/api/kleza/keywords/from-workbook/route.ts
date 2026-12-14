import { NextResponse } from 'next/server';
import { parseWorkbook } from '@/lib/kleza/workbook';
import { readWorkbook, WorkbookError } from '@/lib/kleza/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * POST multipart/form-data { file }: a monthly client workbook (.xlsx).
 * Answers with the city keywords in its SERP tab ({ location, keyword }, one
 * per pair) for Settings to drop into the tracked keyword list. Nothing is
 * stored here; the list is saved with the rest of the client's settings.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'Choose an .xlsx workbook.' }, { status: 400 });
  const name = 'name' in file && typeof file.name === 'string' ? file.name : 'workbook.xlsx';
  if (!/\.xlsx$/i.test(name)) return NextResponse.json({ error: 'Only .xlsx workbooks can be read.' }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'The workbook is larger than 15 MB.' }, { status: 413 });

  let serp;
  try {
    serp = parseWorkbook(readWorkbook(Buffer.from(await file.arrayBuffer()))).data.serp;
  } catch (error) {
    return NextResponse.json({ error: error instanceof WorkbookError ? error.message : 'The workbook could not be read.' }, { status: 422 });
  }
  const seen = new Set<string>();
  const keywords = (serp?.rows ?? [])
    .map((row) => ({ location: row.location.trim(), keyword: row.keyword.trim() }))
    .filter((k) => k.keyword && !seen.has(`${k.location}|${k.keyword}`.toLowerCase()) && Boolean(seen.add(`${k.location}|${k.keyword}`.toLowerCase())));
  if (!keywords.length) return NextResponse.json({ error: 'That workbook has no SERP tab with keywords in it.' }, { status: 422 });
  return NextResponse.json({ ok: true, keywords });
}
