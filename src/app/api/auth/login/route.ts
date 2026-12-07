import { NextResponse } from 'next/server';
import { publicOrigin, publicUrl } from '@/lib/public-url';
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from '@/lib/auth';
import { authCredentials, authReadiness } from '@/lib/env';
import { HOME_PATH } from '@/lib/home';

export const runtime = 'nodejs';

/**
 * Resolves a caller-supplied `next` into a URL guaranteed to be same-origin.
 *
 * Prefix checks alone do not hold. "//evil.com" is protocol-relative,
 * "/\\evil.com" is normalised to that by browsers, and "/..//evil.com"
 * resolves to a *path* of "//evil.com" which turns protocol-relative the next
 * time it is used as a base. So: collapse the leading slashes to exactly one
 * (killing the protocol-relative form), resolve against the real request
 * origin, then require the origin to have survived. Anything else → dashboard.
 */
function safeRedirectUrl(next: string, request: Request) {
  // The base is the PUBLIC origin, not `request.url`. Behind a proxy the latter
  // is the internal address, so a successful sign-in redirected the browser to
  // localhost:7002/dashboard. The same-origin check below still holds, because
  // both sides of the comparison now use that public origin.
  const base = new URL(publicOrigin(request));
  const fallback = new URL(HOME_PATH, base);

  if (!next || !next.startsWith('/')) return fallback;

  let candidate: URL;
  try {
    candidate = new URL(next.replace(/^[/\\]+/, '/'), base);
  } catch {
    return fallback;
  }
  return candidate.origin === base.origin ? candidate : fallback;
}

/** Constant-time-ish compare so a wrong username and wrong password cost the same. */
function matches(actual: string, expected: string) {
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function POST(request: Request) {
  let username = '';
  let password = '';
  let next = '';

  // A form POST is the no-JS / pre-hydration path: the browser submits the
  // form element directly. It gets redirects; the fetch() path gets JSON.
  const contentType = request.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (isJson) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    username = String(body.username ?? '');
    password = String(body.password ?? '');
    next = String(body.next ?? '');
  } else {
    const form = await request.formData();
    username = String(form.get('username') ?? '');
    password = String(form.get('password') ?? '');
    next = String(form.get('next') ?? '');
  }

  const destination = safeRedirectUrl(next, request);

  const expected = authCredentials();

  /*
   * Refuse before comparing when a production deploy has no credentials set.
   * Without this, empty env vars would make `expected.username/password` empty
   * strings, and an empty submission would compare equal — an open door.
   */
  const readiness = authReadiness();
  if (!readiness.ready) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    // The detail is for whoever runs the server, so it goes to the log, not the browser.
    console.error(`Sign-in is not configured. Missing: ${readiness.missing.join('; ')}.`);
    const message = 'Sign-in is not set up on the server yet.';
    return isJson
      ? NextResponse.json({ error: message }, { status: 503 })
      : NextResponse.redirect(publicUrl(request, '/login?error=setup'), { status: 303 });
  }

  const ok =
    matches(username.trim(), expected.username) && matches(password, expected.password);

  if (!ok) {
    // Uniform delay blunts trivial credential-stuffing loops.
    await new Promise((resolve) => setTimeout(resolve, 450));
    return isJson
      ? NextResponse.json({ error: 'Incorrect username or password.' }, { status: 401 })
      : NextResponse.redirect(publicUrl(request, '/login?error=1'), { status: 303 });
  }

  const response = isJson
    ? NextResponse.json({ ok: true, redirectTo: `${destination.pathname}${destination.search}` })
    : NextResponse.redirect(destination, { status: 303 });

  response.cookies.set(
    SESSION_COOKIE,
    await createSessionToken(expected.username),
    sessionCookieOptions(),
  );
  return response;
}
