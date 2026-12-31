import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { checkMetaToken } from '@/lib/providers/meta';
import { saveKey, type ServiceKeyName } from '@/lib/service-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST { name, key } saves a key pasted in Settings; DELETE ?name= removes it
 * (the server's env value applies again). `serper` is the rank-check key,
 * `meta` the Facebook access token, checked with Facebook before it is kept.
 * Behind the sign-in like every /api route, and closed to client logins. The
 * key is never sent back.
 */

const NAMES = new Set<ServiceKeyName>(['serper', 'meta']);
const isName = (name: unknown): name is ServiceKeyName => typeof name === 'string' && NAMES.has(name as ServiceKeyName);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { name?: string; key?: string };
  if (!isName(body.name)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 });
  const key = String(body.key ?? '').trim();
  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);

  if (body.name === 'meta') {
    if (!/^EA[A-Za-z0-9]{40,1000}$/.test(key)) {
      return NextResponse.json(
        { error: 'That does not look like a Facebook access token. It starts with “EA” and is one long line of letters and numbers.' },
        { status: 400 },
      );
    }
    const check = await checkMetaToken(key);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    await saveKey('meta', key, session?.u, { label: check.name, expires: check.expires });
    return NextResponse.json({ ok: true, name: check.name, expires: check.expires, missing: check.missing });
  }

  if (!/^[A-Za-z0-9_-]{20,200}$/.test(key)) {
    return NextResponse.json({ error: 'That does not look like a Serper API key. Copy it again from serper.dev → API key.' }, { status: 400 });
  }
  await saveKey('serper', key, session?.u);
  return NextResponse.json({ ok: true, length: key.length });
}

export async function DELETE(request: Request) {
  const name = new URL(request.url).searchParams.get('name');
  if (!isName(name)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 });
  await saveKey(name, null);
  return NextResponse.json({ ok: true });
}
