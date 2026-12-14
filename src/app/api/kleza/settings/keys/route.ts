import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { saveKey } from '@/lib/service-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST { name: 'serper', key } saves an API key pasted in Settings;
 * DELETE ?name=serper removes it (the server's env value applies again).
 * Behind the sign-in like every /api route. The key is never sent back.
 */

const NAMES = new Set(['serper']);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { name?: string; key?: string };
  if (!body.name || !NAMES.has(body.name)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 });
  const key = String(body.key ?? '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(key)) {
    return NextResponse.json({ error: 'That does not look like a Serper API key. Copy it again from serper.dev → API key.' }, { status: 400 });
  }
  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  await saveKey('serper', key, session?.u);
  return NextResponse.json({ ok: true, length: key.length });
}

export async function DELETE(request: Request) {
  const name = new URL(request.url).searchParams.get('name') ?? '';
  if (!NAMES.has(name)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 });
  await saveKey('serper', null);
  return NextResponse.json({ ok: true });
}
