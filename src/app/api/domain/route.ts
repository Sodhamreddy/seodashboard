import { NextResponse } from 'next/server';
import { DOMAIN_COOKIE } from '@/lib/domain';
import { normalizeDomain } from '@/lib/env';
import { publicUrl } from '@/lib/public-url';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { domain?: string };
  const domain = normalizeDomain(String(body.domain ?? ''));

  if (!domain || !domain.includes('.')) {
    return NextResponse.json(
      { error: 'Enter a valid domain, for example example.com.' },
      { status: 400 },
    );
  }

  const response = NextResponse.json({ ok: true, domain });
  response.cookies.set(DOMAIN_COOKIE, domain, {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 180,
  });
  return response;
}

/**
 * GET ?domain=&next=/client/yelp?month=2026-10 — switch the active client,
 * then open a screen for it (links from Data Import to a client's screens).
 * `next` must be a path on this site.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const domain = normalizeDomain(url.searchParams.get('domain') ?? '');
  const next = url.searchParams.get('next') ?? '/client/overview';
  const target = next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/client/overview';
  // publicUrl: behind the proxy, request.url names the internal host.
  const response = NextResponse.redirect(publicUrl(request, target));
  if (domain && domain.includes('.')) {
    response.cookies.set(DOMAIN_COOKIE, domain, { httpOnly: false, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 180 });
  }
  return response;
}
