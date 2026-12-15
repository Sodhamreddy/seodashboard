/**
 * A rank check that reads real Google results.
 *
 * The first version fetched google.com/search directly and parsed the HTML.
 * That stopped working: to a plain server-side fetch Google now returns a
 * consent interstitial or JS-rendered markup with no static results, so the
 * parser found nothing and every check failed with "no readable organic
 * results". Scraping Google without a headless browser and residential IPs is
 * a losing game, and any non-Google engine gives positions that are not the
 * ones the client is asking about.
 *
 * So this calls Serper.dev — a Google SERP API: it runs the search on real
 * Google and returns the organic results as JSON, including the "local pack"
 * for place-based queries like "senior care in Ann Arbor, MI". 2,500 searches
 * are free. One key, one request, accurate Google positions.
 */

import { savedKey } from './service-keys';

const TIMEOUT_MS = 12_000;
/** Serper's search endpoint. SERPER_ENDPOINT points it at a stand-in for tests; leave it unset. */
const ENDPOINT = process.env.SERPER_ENDPOINT?.trim() || 'https://google.serper.dev/search';

export type FreeSerpMatch = {
  keyword: string;
  /** 1-based organic position on Google, or null when the domain is absent. */
  position: number | null;
  url?: string;
  /** True when the domain appears in Google's local pack for the query. */
  inLocalPack?: boolean;
};

/** The key pasted in Settings, else SERPER_API_KEY from the server's env. */
export function serperKey() {
  return savedKey('serper') || process.env.SERPER_API_KEY?.trim() || '';
}

export function serperConfigured() {
  return Boolean(serperKey());
}

function bareHost(value: string) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function matchesDomain(link: string, domain: string) {
  const host = bareHost(link);
  const wanted = domain.toLowerCase().replace(/^www\./, '');
  return host === wanted || host.endsWith(`.${wanted}`);
}

type SerperResponse = {
  organic?: { link?: string; position?: number }[];
  places?: { title?: string; website?: string }[];
};

/**
 * One live Google lookup via Serper.
 *
 * `location` is a plain place string ("Ann Arbor, Michigan, United States")
 * that Serper geolocates the search from — this is what makes a local query
 * return the ranks a searcher in that city actually sees, rather than a
 * national average.
 */
/**
 * How deep a check looks: Google answers ten results a page (it dropped its
 * 100-a-page option in 2025, and Serper with it), so a check reads up to
 * this many pages and stops at the page the site is on. Not found means
 * "not in the top SEARCH_DEPTH".
 */
export const SEARCH_PAGES = 3;
export const SEARCH_DEPTH = SEARCH_PAGES * 10;

export async function checkGoogleRank(
  keyword: string,
  domain: string,
  options: { country?: string; location?: string; pages?: number } = {},
): Promise<FreeSerpMatch> {
  const apiKey = serperKey();
  if (!apiKey) {
    throw new Error('Rank checks need a Serper API key. Add it in Settings → Serper API key.');
  }

  let seen = 0;
  let inLocalPack = false;
  for (let page = 1; page <= (options.pages ?? SEARCH_PAGES); page += 1) {
    const payload: Record<string, unknown> = {
      q: keyword,
      gl: (options.country ?? 'us').toLowerCase().slice(0, 2),
      hl: 'en',
    };
    if (page > 1) payload.page = page;
    if (options.location?.trim()) payload.location = options.location.trim();

    const response = await fetch(ENDPOINT, {
      // Never kept by Next's fetch cache: an old token or old figures would be served for a year.
      cache: 'no-store',
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify(payload),
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error('The Serper API key was rejected. Check it in Settings → Serper API key.');
    }
    if (response.status === 429) {
      throw new Error('Google SERP quota reached for now. Try again later.');
    }
    if (!response.ok) throw new Error(`Google lookup failed (HTTP ${response.status}).`);

    const data = (await response.json()) as SerperResponse;
    // The local pack (map results) comes with the first page only.
    if (page === 1) {
      inLocalPack = (data.places ?? []).some((place) => (place.website ? matchesDomain(place.website, domain) : false));
    }
    /*
     * Serper numbers each page from 1, so the position on Google is the
     * results on the pages before plus the place on this one.
     */
    const organic = data.organic ?? [];
    const index = organic.findIndex((result) => matchesDomain(result.link ?? '', domain));
    if (index >= 0) return { keyword, position: seen + index + 1, url: organic[index].link, inLocalPack };
    if (organic.length === 0) break;
    seen += organic.length;
  }
  return { keyword, position: null, inLocalPack };
}
