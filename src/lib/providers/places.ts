import { loadClients, placeIdsOf } from '../clients';
import { diskCached } from '../kleza/cache';

/**
 * Google reviews through the Places API (New): a listing's star rating, its
 * review count and up to five reviews Google picks by relevance.
 *
 * This needs no Business Profile approval, only an API key from a Google
 * Cloud project with "Places API (New)" turned on and billing linked
 * (`GOOGLE_PLACES_API_KEY`). It cannot list every review or reply to one;
 * that stays with the Business Profile API (gmb.ts), which takes over the
 * Reviews view once Google approves access.
 *
 * Which listings belong to a client is picked in Settings (Google reviews),
 * never guessed from the name.
 *
 * Billing: a details request that asks for reviews is Google's "Place Details
 * Enterprise + Atmosphere" item (1,000 free a month at the time of writing),
 * so each listing is read at most every 12 hours and kept on disk. Finding a
 * listing in Settings is a Text Search (5,000 free a month).
 */

const ROOT = 'https://places.googleapis.com/v1';
const DETAILS_FIELDS = 'id,displayName,formattedAddress,rating,userRatingCount,reviews,googleMapsUri';
const SEARCH_FIELDS = 'places.id,places.displayName,places.formattedAddress';
const TTL = 12 * 60 * 60_000;

export function placesKey() {
  return process.env.GOOGLE_PLACES_API_KEY?.trim() ?? '';
}

export type PlaceReview = {
  author: string;
  /** The reviewer's Google Maps profile, shown as the author link. */
  authorUri: string;
  rating: number;
  text: string;
  publishTime: string;
  /** "3 weeks ago", as Google words it. */
  relative: string;
  /** The review on Google Maps. */
  uri: string;
};

export type PlaceReviews = {
  id: string;
  name: string;
  address: string;
  rating: number | null;
  count: number;
  mapsUri: string;
  reviews: PlaceReview[];
  readAt: string;
};

export type PlacesResult = {
  /** 'live': at least one listing was read; 'off': see `reason`. */
  state: 'live' | 'off';
  reason: string;
  places: PlaceReviews[];
  /** Listings that could not be read while others were, with why. */
  failed: string[];
};

type ApiError = { error: string };
const isApiError = (value: unknown): value is ApiError => typeof value === 'object' && value !== null && 'error' in value;

/** Google's error answer as the thing to fix. */
function explain(status: number, body: string, what: string): string {
  const lower = body.toLowerCase();
  if (lower.includes('billing')) return 'Google Cloud billing is not linked to the project of the Places API key, so Google refuses the request. Link a billing account in Google Cloud.';
  if (lower.includes('has not been used') || lower.includes('service_disabled') || lower.includes('is disabled')) {
    return 'Places API (New) is not turned on in the Google Cloud project of the Places API key. Turn it on under APIs & Services.';
  }
  if (lower.includes('api key not valid') || lower.includes('api_key_invalid')) return 'The Places API key on the server is not valid.';
  if (lower.includes('api_key_service_blocked') || lower.includes('are blocked')) return 'The Places API key is restricted to other APIs. Allow Places API (New) on the key in Google Cloud.';
  if (status === 403) {
    return 'Google refused the Places API key. In the key’s Google Cloud project: turn on Places API (New), link a billing account, and allow Places API (New) on the key (Credentials → API restrictions).';
  }
  if (status === 404 || lower.includes('not found') || (status === 400 && lower.includes('place'))) return `Google did not find ${what}. Pick the listing again in Settings.`;
  if (status === 429 || lower.includes('quota')) return 'Google’s Places quota is used up for now. It resets with Google’s quota period.';
  return `Google Places answered ${status}: ${body.slice(0, 160)}`;
}

async function call<T>(url: string, init: RequestInit & { fields: string }, what: string): Promise<T | ApiError> {
  const { fields, ...rest } = init;
  try {
    const response = await fetch(url, {
      ...rest,
      headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': placesKey(), 'X-Goog-FieldMask': fields, ...(rest.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { error: explain(response.status, await response.text(), what) };
    return (await response.json()) as T;
  } catch (error) {
    return { error: `Google Places could not be reached: ${String(error).slice(0, 120)}` };
  }
}

type Text = { text?: string };
type DetailsPayload = {
  id?: string;
  displayName?: Text;
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: {
    rating?: number;
    text?: Text;
    originalText?: Text;
    authorAttribution?: { displayName?: string; uri?: string };
    publishTime?: string;
    relativePublishTimeDescription?: string;
    googleMapsUri?: string;
  }[];
};

/** One listing's rating and reviews, from disk when read in the last 12 hours. */
export async function getPlaceReviews(placeId: string): Promise<PlaceReviews | ApiError> {
  return diskCached<PlaceReviews | ApiError>(
    `places:${placeId}`,
    TTL,
    async () => {
      const body = await call<DetailsPayload>(`${ROOT}/places/${encodeURIComponent(placeId)}?languageCode=en`, { fields: DETAILS_FIELDS }, `the listing ${placeId}`);
      if (isApiError(body)) return body;
      return {
        id: body.id ?? placeId,
        name: body.displayName?.text ?? placeId,
        address: body.formattedAddress ?? '',
        rating: typeof body.rating === 'number' ? body.rating : null,
        count: body.userRatingCount ?? 0,
        mapsUri: body.googleMapsUri ?? '',
        reviews: (body.reviews ?? []).map((r) => ({
          author: r.authorAttribution?.displayName?.trim() || 'A Google user',
          authorUri: r.authorAttribution?.uri ?? '',
          rating: r.rating ?? 0,
          text: (r.originalText?.text ?? r.text?.text ?? '').trim(),
          publishTime: r.publishTime ?? '',
          relative: r.relativePublishTimeDescription ?? '',
          uri: r.googleMapsUri ?? '',
        })),
        readAt: new Date().toISOString(),
      };
    },
    (value) => !isApiError(value),
  );
}

/** Each of a client's Google listings with its rating and reviews, or why there are none. */
export async function loadPlacesReviews(domain: string): Promise<PlacesResult> {
  const client = (await loadClients()).find((entry) => entry.domain === domain);
  const ids = placeIdsOf(client?.placeIds);
  const off = (reason: string): PlacesResult => ({ state: 'off', reason, places: [], failed: [] });
  if (!placesKey()) return off('Google’s rating and reviews need a Places API key on the server (Settings → Set up on the server).');
  if (!ids.length) return off(`No Google listing is picked for ${domain}: find it under Settings → Client setup → Google reviews.`);

  const read = await Promise.all(ids.map((id) => getPlaceReviews(id)));
  const places = read.filter((r): r is PlaceReviews => !isApiError(r));
  const failed = [...new Set(read.filter(isApiError).map((r) => r.error))];
  if (!places.length) return off(failed[0] ?? 'Google returned no listing.');
  return { state: 'live', reason: '', places, failed };
}

export type PlaceMatch = { id: string; name: string; address: string };

/** Listings matching a business name and place, for picking a client's in Settings. */
export async function searchPlaces(query: string): Promise<PlaceMatch[] | ApiError> {
  if (!placesKey()) return { error: 'The Places API key is not set on the server yet (Settings → Set up on the server).' };
  const body = await call<{ places?: { id?: string; displayName?: Text; formattedAddress?: string }[] }>(
    `${ROOT}/places:searchText`,
    { method: 'POST', body: JSON.stringify({ textQuery: query, pageSize: 6, languageCode: 'en' }), fields: SEARCH_FIELDS },
    'a listing',
  );
  if (isApiError(body)) return body;
  return (body.places ?? []).filter((p) => p.id).map((p) => ({ id: p.id!, name: p.displayName?.text ?? p.id!, address: p.formattedAddress ?? '' }));
}
