import { NextResponse } from 'next/server';
import { loadClients } from '@/lib/clients';
import { runCitySerp } from '@/lib/kleza/city-serp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * POST { client }: checks every city keyword of the client on Google search
 * now (through Serper) and saves today's positions (lib/kleza/city-serp).
 * Answers when the check is done, about a minute for 120 keywords.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { client?: unknown } | null;
  const domain = typeof body?.client === 'string' ? body.client.trim().toLowerCase() : '';
  if (!domain || !(await loadClients()).some((c) => c.domain === domain)) {
    return NextResponse.json({ error: 'Choose a saved client first.' }, { status: 400 });
  }
  try {
    const result = await runCitySerp(domain);
    return NextResponse.json({ ok: true, day: result.scans[result.scans.length - 1], checked: result.last?.checked ?? 0, failed: result.last?.failed.length ?? 0 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'The check failed.' }, { status: 502 });
  }
}
