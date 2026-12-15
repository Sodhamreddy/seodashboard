import { cookies } from 'next/headers';
import { SESSION_COOKIE, clientOf, verifySessionToken } from './auth';
import { clientLoginActive } from './client-logins';

/**
 * Who is looking: the client a client login is locked to, or null for the
 * admin (and for work with no browser request, such as a scheduled email,
 * where there are no cookies to read).
 */
export async function lockedClient(): Promise<string | null> {
  let token: string | undefined;
  try {
    token = cookies().get(SESSION_COOKIE)?.value;
  } catch {
    return null;
  }
  return clientOf(await verifySessionToken(token));
}

/** A client session whose login was removed or given a new password since it began. */
export async function clientSessionEnded(): Promise<boolean> {
  let token: string | undefined;
  try {
    token = cookies().get(SESSION_COOKIE)?.value;
  } catch {
    return false;
  }
  const session = await verifySessionToken(token);
  return Boolean(session && clientOf(session) && !(await clientLoginActive(session)));
}
