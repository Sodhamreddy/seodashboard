import { NextResponse } from 'next/server';
import { loadClients } from '@/lib/clients';
import { citySerpBlocked, citySerpProgress, runCitySerp } from '@/lib/kleza/city-serp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function clientOf(value: unknown) {
  const domain = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return domain && (await loadClients()).some((c) => c.domain === domain) ? domain : null;
}

/**
 * POST { client }: starts a check of every city keyword of the client on
 * Google search (through Serper) and answers at once; the check runs on the
 * server to the end, about a minute for 120 keywords, and saves today's
 * positions (lib/kleza/city-serp). A check already running is joined, not
 * started twice.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { client?: unknown } | null;
  const domain = await clientOf(body?.client);
  if (!domain) return NextResponse.json({ error: 'Choose a saved client first.' }, { status: 400 });
  const blocked = await citySerpBlocked(domain);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
  // Not awaited: the outcome is read back through GET, so leaving the screen does not lose it.
  runCitySerp(domain).catch(() => undefined);
  return NextResponse.json({ ok: true, progress: citySerpProgress(domain) }, { status: 202 });
}

/** GET ?client=: the client's running check (done, total, seconds left), or how the last one ended. */
export async function GET(request: Request) {
  const domain = await clientOf(new URL(request.url).searchParams.get('client'));
  if (!domain) return NextResponse.json({ error: 'Choose a saved client first.' }, { status: 400 });
  return NextResponse.json({ progress: citySerpProgress(domain) }, { headers: { 'cache-control': 'no-store' } });
}
