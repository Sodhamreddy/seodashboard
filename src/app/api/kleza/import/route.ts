import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { loadClients } from '@/lib/clients';
import { deleteImport, saveImport } from '@/lib/kleza/imports';
import { parseWorkbook } from '@/lib/kleza/workbook';
import { readWorkbook, WorkbookError } from '@/lib/kleza/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * POST multipart/form-data { domain, file }: a monthly client workbook (.xlsx).
 * It is read, mapped tab by tab, checked, and stored as a new version for that
 * client; earlier uploads are kept. Answers with the mapping and warnings.
 *
 * DELETE ?domain=&id= removes one upload (its months fall back to older ones).
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const domain = String(form?.get('domain') ?? '').trim().toLowerCase();
  const file = form?.get('file');
  if (!domain || !(file instanceof Blob)) {
    return NextResponse.json({ error: 'Choose a client and an .xlsx file.' }, { status: 400 });
  }
  const clients = await loadClients();
  const client = clients.find((entry) => entry.domain === domain);
  if (!client) return NextResponse.json({ error: 'That client is not on the roster.' }, { status: 404 });

  const name = 'name' in file && typeof file.name === 'string' ? file.name : 'workbook.xlsx';
  if (!/\.xlsx$/i.test(name)) {
    return NextResponse.json({ error: 'Only .xlsx workbooks can be imported (save .xls or .csv files as .xlsx first).' }, { status: 415 });
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'The workbook is larger than 15 MB.' }, { status: 413 });

  const buffer = Buffer.from(await file.arrayBuffer());
  let parsed;
  try {
    parsed = parseWorkbook(readWorkbook(buffer));
  } catch (error) {
    const message = error instanceof WorkbookError ? error.message : 'The workbook could not be read.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
  if (!parsed.sheets.some((sheet) => sheet.status === 'mapped' || sheet.status === 'stale')) {
    return NextResponse.json(
      {
        error:
          'None of the workbook’s tabs matched the monthly report template (GMB Report, Google Analysis, Google Ads, Yelp Ads, SM Insights, SERP, AI SERP).',
      },
      { status: 422 },
    );
  }

  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  const record = await saveImport(domain, name, buffer, parsed, session?.u ?? 'admin');
  const { data: _data, ...summary } = record;
  return NextResponse.json({ ok: true, import: summary });
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const domain = (url.searchParams.get('domain') ?? '').trim().toLowerCase();
  const id = url.searchParams.get('id') ?? '';
  if (!domain || !id) return NextResponse.json({ error: 'domain and id are required.' }, { status: 400 });
  const removed = await deleteImport(domain, id);
  return removed ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'No such import.' }, { status: 404 });
}
