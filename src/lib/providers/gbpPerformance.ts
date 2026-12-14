import { providerIdsFor } from '../client-config';
import { bareListingId } from '../listing-id';
import { lastFullMonth, monthOf, shiftMonth } from '../kleza/period';
import type { GbpLocation, GbpMonth } from '../kleza/workbook';
import { apiGet, businessToken, formatAddress, gmbFailureReason, isFailure, listGmbLocations, type GmbFailure } from './gmb';

/**
 * Google Business Profile · performance: phone calls, website clicks,
 * direction requests and profile views for each of a client's listings, added
 * up by calendar month.
 *
 * Two APIs, both behind the same approval and `business.manage` scope as the
 * reviews (see gmb.ts):
 *   • Performance (businessprofileperformance.googleapis.com/v1), daily
 *     figures per listing, `fetchMultiDailyMetricsTimeSeries`.
 *   • Business Information (mybusinessbusinessinformation.googleapis.com/v1),
 *     the listing's name, store code and address for the tables.
 *
 * Which listings belong to a client is saved in Settings (Business Profile
 * IDs), never guessed: a listing missing from one client's list must not show
 * up under another's name. Only complete months are read, and a listing that
 * fails makes the whole client "off" rather than a smaller total that would
 * read as a fall.
 */

const PERF_ROOT = 'https://businessprofileperformance.googleapis.com/v1';
const INFO_ROOT = 'https://mybusinessbusinessinformation.googleapis.com/v1';

/**
 * The last complete month and the seventeen before it: all Google keeps (the
 * Performance API answers for the last 18 months only), so "Last 6 months"
 * has its six before it, and a year is compared as far back as Google goes.
 */
const MONTHS = 18;

const IMPRESSIONS = [
  'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
  'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
  'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
  'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
] as const;
const METRICS = ['CALL_CLICKS', 'WEBSITE_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', ...IMPRESSIONS] as const;
type Field = 'calls' | 'visits' | 'directions' | 'views';
const FIELD: Record<(typeof METRICS)[number], Field> = {
  CALL_CLICKS: 'calls',
  WEBSITE_CLICKS: 'visits',
  BUSINESS_DIRECTION_REQUESTS: 'directions',
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 'views',
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 'views',
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: 'views',
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 'views',
};

export type GbpLive = {
  /** 'live': Google's figures were read; 'off': see `reason`. */
  state: 'live' | 'off';
  reason: string;
  /** Month → each listing's figures. Empty when off. */
  months: Record<string, GbpMonth>;
  /** Listings saved for the client. */
  listings: number;
  fetchedAt: string | null;
  /** 'settings': the client's saved listings are what is wrong (none, or one not on the account), not the connection. */
  fix?: 'settings';
};

/** The daily series as Google returns them; `value` is an int64 string, absent when zero. */
export type PerformancePayload = {
  multiDailyMetricTimeSeries?: {
    dailyMetricTimeSeries?: {
      dailyMetric?: string;
      timeSeries?: { datedValues?: { date?: { year?: number; month?: number; day?: number }; value?: string }[] };
    }[];
  }[];
};

type ListingInfo = { title?: string; storeCode?: string; storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string; postalCode?: string } };

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * One listing's daily series added up by month. A month counts once any of
 * its days has a value, so a quiet month (calls 0, views 40) reads 0. A month
 * where no day has any value is left out: that is Google answering past what
 * it keeps (it lists the days, empty), not a month with no customers, and
 * adding it as 0 would turn a missing year into a rise.
 */
export function monthlyTotals(payload: PerformancePayload): Record<string, Record<Field, number>> {
  const out: Record<string, Record<Field, number>> = {};
  const seen = new Set<string>();
  for (const multi of payload.multiDailyMetricTimeSeries ?? []) {
    for (const series of multi.dailyMetricTimeSeries ?? []) {
      const field = FIELD[series.dailyMetric as keyof typeof FIELD];
      if (!field) continue;
      for (const point of series.timeSeries?.datedValues ?? []) {
        const { year, month } = point.date ?? {};
        if (!year || !month) continue;
        const key = `${year}-${pad(month)}`;
        const totals = (out[key] ??= { calls: 0, visits: 0, directions: 0, views: 0 });
        if (point.value != null) seen.add(key);
        const value = Number(point.value ?? 0);
        if (Number.isFinite(value)) totals[field] += value;
      }
    }
  }
  for (const key of Object.keys(out)) if (!seen.has(key)) delete out[key];
  return out;
}

/** Every listing's monthly totals as the screens' Business Profile months, listings in the order saved in Settings. */
export function toMonths(listings: { id: string; info: ListingInfo | null; totals: Record<string, Record<Field, number>> }[], first: string, last: string) {
  const months: Record<string, GbpMonth> = {};
  const keys = [...new Set(listings.flatMap((l) => Object.keys(l.totals)))].filter((key) => key >= first && key <= last).sort();
  for (const key of keys) {
    months[key] = {
      locations: listings.map((l): GbpLocation => {
        const t = l.totals[key];
        return {
          store: l.info?.storeCode ?? '',
          name: l.info?.title ?? `Listing ${l.id}`,
          address: formatAddress(l.info?.storefrontAddress),
          calls: t ? t.calls : null,
          visits: t ? t.visits : null,
          directions: t ? t.directions : null,
          views: t ? t.views : null,
        };
      }),
    };
  }
  return months;
}

function performanceUrl(id: string, first: string, last: string) {
  const start = monthOf(first);
  const end = monthOf(last);
  const params = new URLSearchParams();
  for (const metric of METRICS) params.append('dailyMetrics', metric);
  const [sy, sm] = start.key.split('-').map(Number);
  const [ey, em] = end.key.split('-').map(Number);
  params.set('dailyRange.start_date.year', String(sy));
  params.set('dailyRange.start_date.month', String(sm));
  params.set('dailyRange.start_date.day', '1');
  params.set('dailyRange.end_date.year', String(ey));
  params.set('dailyRange.end_date.month', String(em));
  params.set('dailyRange.end_date.day', String(Number(end.to.slice(8, 10))));
  return `${PERF_ROOT}/locations/${id}:fetchMultiDailyMetricsTimeSeries?${params}`;
}

async function readListing(id: string, token: string, first: string, last: string) {
  // Asked without the zero-padding Business Profile's screens add ("0397…" → "397…"); the same listing either way.
  const asked = bareListingId(id);
  const [payload, info] = await Promise.all([
    (apiGet(performanceUrl(asked, first, last), token) as Promise<PerformancePayload>).catch((error: unknown) => {
      throw { id, failure: isFailure(error) ? error : ({ kind: 'error', detail: String(error).slice(0, 200) } as GmbFailure) };
    }),
    // The name and address are for display; a listing still counts without them.
    (apiGet(`${INFO_ROOT}/locations/${asked}?readMask=title,storeCode,storefrontAddress`, token) as Promise<ListingInfo>).catch(() => null),
  ]);
  return { id, info, totals: monthlyTotals(payload) };
}

/**
 * Why a listing could not be read. Past the token check the app is approved
 * and allowed Business Profile, so a 404, or a 403 that is about permission
 * rather than the project or its quota, means the ID is not one of the
 * connected account's listings: a Settings problem, not a connection one.
 * A store code saved in place of an ID is named as one, with its listing.
 */
async function listingReason(failure: GmbFailure, id: string, domain: string): Promise<{ reason: string; fix?: 'settings' }> {
  const detail = 'detail' in failure ? failure.detail.toLowerCase() : '';
  const projectWide = /quota|project|disabled|has not been used|accessnotconfigured/.test(detail);
  if (failure.kind === 'no-location' || (failure.kind === 'not-allowlisted' && detail.includes('permission') && !projectWide)) {
    const all = await listGmbLocations();
    const owner = Array.isArray(all) ? all.find((l) => l.storeCode === id) : undefined;
    const what = owner
      ? `${id} is the store code of “${owner.title}”${owner.address ? ` (${owner.address})` : ''}, not a listing ID`
      : `Google has no listing ${id} on the connected account`;
    return {
      reason: `The Business Profile listing saved for ${domain} is wrong: ${what}. The Google connection itself is fine; nothing needs reconnecting. In Settings, on this client, click “Remove it” beside ${id}, tick the client’s listing and save.`,
      fix: 'settings',
    };
  }
  return { reason: gmbFailureReason(failure) };
}

/* Figures for a finished month do not change, so a client is read at most every 30 minutes; a failure is retried after 5. */
const cache = new Map<string, { at: number; ttl: number; value: Promise<GbpLive> }>();

/** A client's Business Profile figures from Google, or why there are none. */
export async function loadGbpLive(domain: string, now = new Date()): Promise<GbpLive> {
  const ids = await providerIdsFor(domain);
  const listings = ids.gmbLocationIds;
  const last = lastFullMonth(now);
  const first = shiftMonth(last, MONTHS - 1);
  const off = (reason: string, fix?: 'settings'): GbpLive => ({ state: 'off', reason, months: {}, listings: listings.length, fetchedAt: null, ...(fix ? { fix } : {}) });

  const token = await businessToken();
  const unlisted = `No Business Profile listing is saved for ${ids.domain}: pick its listings in Settings → Client setup.`;
  if (isFailure(token)) return off(listings.length ? gmbFailureReason(token) : `${gmbFailureReason(token)} ${unlisted}`);
  if (!listings.length) return off(unlisted, 'settings');

  const key = `${listings.join(',')}|${first}|${last}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;

  const value = (async (): Promise<GbpLive> => {
    try {
      const read = await Promise.all(listings.map((id) => readListing(id, token, first, last)));
      return { state: 'live', reason: '', months: toMonths(read, first, last), listings: listings.length, fetchedAt: new Date().toISOString() };
    } catch (error) {
      if (error && typeof error === 'object' && 'failure' in error && 'id' in error) {
        const { id, failure } = error as { id: string; failure: GmbFailure };
        const why = await listingReason(failure, id, ids.domain);
        return off(why.reason, why.fix);
      }
      return off(gmbFailureReason({ kind: 'error', detail: String(error).slice(0, 200) }));
    }
  })();
  cache.set(key, { at: Date.now(), ttl: 30 * 60_000, value });
  value.then((result) => {
    if (result.state === 'off') cache.set(key, { at: Date.now(), ttl: 5 * 60_000, value });
  });
  return value;
}
