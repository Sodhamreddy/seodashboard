import { NextResponse } from 'next/server';
import { listClientLogins, removeClientLogin, setClientLogin } from '@/lib/client-logins';
import { loadClients } from '@/lib/clients';
import { authCredentials } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/*
 * Client logins, for the admin on All Clients: list them, set one (a new login
 * or a new password) and remove one. The middleware keeps client logins out of
 * every API but their own few, so only the admin reaches this.
 */

export async function GET() {
  return NextResponse.json({ logins: await listClientLogins() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { domain?: string; username?: string; password?: string };
  const domain = String(body.domain ?? '');
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  if (!(await loadClients()).some((client) => client.domain === domain)) {
    return NextResponse.json({ error: 'No client has that website.' }, { status: 400 });
  }
  if (username.toLowerCase() === authCredentials().username.trim().toLowerCase()) {
    return NextResponse.json({ error: 'That username is the admin’s. Pick another.' }, { status: 400 });
  }
  const problem = await setClientLogin(domain, username, password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  return NextResponse.json({ ok: true, logins: await listClientLogins() });
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { domain?: string };
  await removeClientLogin(String(body.domain ?? ''));
  return NextResponse.json({ ok: true, logins: await listClientLogins() });
}
