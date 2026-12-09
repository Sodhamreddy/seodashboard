import { NextResponse } from 'next/server';
import {
  addClient,
  loadClients,
  removeClient,
  renameClient,
  updateClientProviders,
} from '@/lib/clients';
import { getActiveDomain } from '@/lib/domain';
import { parseKeywordLines } from '@/lib/keywords-list';
import { invalidateCache } from '@/lib/providers/cache';

export const runtime = 'nodejs';

export async function GET() {
  const clients = await loadClients();
  // The active domain travels with the roster so a client-side consumer (the
  // report builder) does not have to parse the cookie itself.
  return NextResponse.json({ clients, activeDomain: getActiveDomain() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { name?: string; domain?: string };
  const result = await addClient(String(body.name ?? ''), String(body.domain ?? ''));

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, client: result });
}

export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    ga4PropertyId?: string;
    adsCustomerId?: string;
    gmbLocationId?: string;
    placeIds?: string;
    facebookPageId?: string;
    reportTo?: string;
    reportCc?: string;
    reportGreeting?: string;
    /** Raw textarea contents: `Location | Keyword` lines. */
    keywordText?: string;
  };
  if (!body.id) return NextResponse.json({ error: 'A client id is required.' }, { status: 400 });

  // A provider/keyword update and a rename are different edits; the presence of
  // any such field selects the former so an empty string can still clear one.
  const idFields = ['ga4PropertyId', 'adsCustomerId', 'gmbLocationId', 'placeIds', 'facebookPageId', 'reportTo', 'reportCc', 'reportGreeting'] as const;
  const touchesKeywords = 'keywordText' in body;
  const touchesIds = idFields.some((field) => field in body) || touchesKeywords;

  const result = touchesIds
    ? await updateClientProviders(body.id, {
        ...Object.fromEntries(
          idFields.filter((field) => field in body).map((field) => [field, body[field]]),
        ),
        ...(touchesKeywords ? { keywords: parseKeywordLines(String(body.keywordText ?? '')) } : {}),
      })
    : await renameClient(body.id, String(body.name ?? ''));

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  /*
   * Provider reports are cached per domain for up to five minutes, so setting a
   * client's Ads customer id and reloading kept showing the "no account
   * configured" empty state that was cached a moment earlier — the id was
   * saved, the page just was not asked again. The cache is keyed by domain, so
   * dropping every entry that names this one is enough.
   */
  if (touchesIds) invalidateCache(result.domain);

  return NextResponse.json({ ok: true, client: result });
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  if (!body.id) return NextResponse.json({ error: 'A client id is required.' }, { status: 400 });

  await removeClient(body.id);
  return NextResponse.json({ ok: true });
}
