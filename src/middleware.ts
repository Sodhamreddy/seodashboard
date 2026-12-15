import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, clientOf, verifySessionToken } from '@/lib/auth';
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

/**
 * A client login sees its own dashboard and report, and nothing else: no
 * Settings, Data Import, other clients, workspace or the older tools, and no
 * API but signing out and its PDF. (Which client it sees is enforced where the
 * data is loaded, in loadClientContext; this keeps it off everything else.)
 */
const CLIENT_PAGES = /^\/(client\/(overview|business-profile|analytics|google-ads|yelp|social|local-rankings|ai-visibility)|client-report)\/?$/;
const CLIENT_APIS = ['/api/auth/logout', '/api/kleza/report-pdf'];
const CLIENT_HOME = '/client/overview';

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (session && pathname === '/login') {
    return NextResponse.redirect(publicUrl(request, clientOf(session) ? CLIENT_HOME : HOME_PATH));
  }

  if (session && clientOf(session)) {
    if (CLIENT_PAGES.test(pathname) || CLIENT_APIS.includes(pathname)) return NextResponse.next();
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not available on a client login.' }, { status: 403 });
    return NextResponse.redirect(publicUrl(request, CLIENT_HOME));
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
