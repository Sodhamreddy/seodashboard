import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { HOME_PATH } from '@/lib/home';
import { publicUrl } from '@/lib/public-url';

/**
 * Everything except these is behind the login gate.
 *
 * `/api/serp/runs` is the one route a machine calls: the SERP Agent posting a
 * run, with no session cookie. It enforces a bearer token of its own and
 * refuses outright when that token is unset.
 */
const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/serp/runs',
];

/**
 * Screens taken out of the app (AI SERP, AI Marketing Analyst). Their code
 * stays; old links and bookmarks land on the client overview instead.
 */
const RETIRED_PATHS = ['/client/ai-serp', '/workspace/analyst'];

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (session && pathname === '/login') {
    return NextResponse.redirect(publicUrl(request, HOME_PATH));
  }

  if (session && RETIRED_PATHS.includes(pathname)) {
    return NextResponse.redirect(publicUrl(request, `/client/overview${search}`));
  }

  if (isPublic || session) return NextResponse.next();

  // Unauthenticated API calls get a 401 rather than an HTML redirect.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const loginUrl = publicUrl(request, '/login');
  if (pathname !== '/') loginUrl.searchParams.set('next', `${pathname}${search}`);
  const response = NextResponse.redirect(loginUrl);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/|robots.txt).*)'],
};
