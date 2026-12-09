import { normalizeDomain } from './env';
import { formatEmails, invalidEmails, parseEmails } from './kleza/emails';
import type { TrackedKeyword } from './keywords-list';
import { CLIENTS_PATH, readJson, writeJson } from './store';

/**
 * The client roster behind the top-bar switcher.
 *
 * There is no cap on how many clients this holds — it is a flat JSON array
 * under `.data/`, so a few hundred rows costs nothing. The switcher gets a
 * filter box once the list is long enough that scrolling stops being enough.
 *
 * A client is just a saved (name, domain) pair. Switching to one sets the
 * existing `seodash_domain` cookie, so every panel that already reads
 * `getActiveDomain()` keeps working unchanged — the roster is a convenience
 * layer on top of that, not a new scoping mechanism.
 */

export type Client = {
  id: string;
  name: string;
  domain: string;
  addedAt: string;
  /**
   * Per-client provider identifiers.
   *
   * These exist because the account ids they replace were global environment
   * variables, which is fine for one client and actively wrong for several: a
   * single `GA4_PROPERTY_ID` reported the first client's traffic under every
   * other client's name. Anything a provider cannot derive from the domain
   * alone belongs here.
   *
   * Search Console is deliberately absent — `resolvePropertyForDomain` already
   * finds the right property from the domain, so storing it would only let the
   * two disagree.
   */
  ga4PropertyId?: string;
  /** Google Ads customer id, digits only. */
  adsCustomerId?: string;
  /**
   * Business Profile listing ids, comma-separated ("123…, 456…"): calls,
   * website visits, directions and views add up every listing; reviews are
   * read from the first.
   */
  gmbLocationId?: string;
  /**
   * Google Maps place ids, comma-separated: each listing's star rating and up
   * to five reviews through the Places API, until Business Profile access
   * brings every review.
   */
  placeIds?: string;
  /**
   * Facebook Page id. The Social Media screen reads the Page's insights with
   * META_ACCESS_TOKEN, and the Instagram Business account linked to it.
   */
  facebookPageId?: string;
  /** Who receives the monthly report PDF: "a@x.com, b@y.com". */
  reportTo?: string;
  /** Copied on every report email. */
  reportCc?: string;
  /** The name after "Hi" in the report email ("Nikhil"); without it, "Hello,". */
  reportGreeting?: string;
  /**
   * Keywords tracked for this client, each with an optional search location.
   * Edited in Settings as `Location | Keyword` lines; the SERP page checks
   * this list rather than a one-off box.
   */
  keywords?: TrackedKeyword[];
};


/**
 * Business Profile listing ids from a saved value: one or more, separated by
 * commas or spaces, each bare ("1234…") or as a resource name
 * ("locations/1234…", "accounts/9/locations/1234…").
 */
export function locationIdsOf(value: string | undefined): string[] {
  const ids = (value ?? '')
    .split(/[\s,;]+/)
    .map((part) => part.split('/').pop() ?? '')
    .filter(Boolean);
  return [...new Set(ids)];
}

/** Google Maps place ids from a saved value: comma- or space-separated, bare or as "places/…". */
export function placeIdsOf(value: string | undefined): string[] {
  return [...new Set((value ?? '').split(/[\s,;]+/).map((part) => part.split('/').pop() ?? '').filter(Boolean))];
}

/** Each listing is one request to Google per load, so a client's list is capped. */
const MAX_LISTINGS = 25;

function newId() {
  return `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export async function loadClients(): Promise<Client[]> {
  return readJson<Client[]>(CLIENTS_PATH, []);
}

async function saveClients(clients: Client[]) {
  await writeJson(CLIENTS_PATH, clients);
}

export async function addClient(name: string, domainInput: string): Promise<Client | { error: string }> {
  const domain = normalizeDomain(domainInput);
  if (!domain || !domain.includes('.')) {
    return { error: 'Enter a valid domain, for example example.com.' };
  }

  const trimmedName = name.trim();
  const clients = await loadClients();

  const existing = clients.find((client) => client.domain === domain);
  if (existing) {
    // Re-adding an existing domain is treated as a rename, not a duplicate row.
    if (trimmedName && trimmedName !== existing.name) {
      existing.name = trimmedName;
      await saveClients(clients);
    }
    return existing;
  }

  const client: Client = {
    id: newId(),
    name: trimmedName || domain,
    domain,
    addedAt: new Date().toISOString(),
  };
  await saveClients([...clients, client]);
  return client;
}

export async function removeClient(id: string) {
  const clients = await loadClients();
  await saveClients(clients.filter((client) => client.id !== id));
}

/**
 * Updates the provider identifiers on one client.
 *
 * An empty string clears a field rather than storing '', so "not configured"
 * has exactly one representation and the fallback logic stays simple.
 */
export async function updateClientProviders(
  id: string,
  patch: {
    ga4PropertyId?: string;
    adsCustomerId?: string;
    gmbLocationId?: string;
    placeIds?: string;
    facebookPageId?: string;
    reportTo?: string;
    reportCc?: string;
    reportGreeting?: string;
    keywords?: TrackedKeyword[];
  },
): Promise<Client | { error: string }> {
  const clients = await loadClients();
  const client = clients.find((entry) => entry.id === id);
  if (!client) return { error: 'Client not found.' };

  const clean = (value: string | undefined) => {
    const trimmed = (value ?? '').trim();
    return trimmed === '' ? undefined : trimmed;
  };

  if ('ga4PropertyId' in patch) {
    // Accept "properties/123" as well as a bare id.
    const raw = clean(patch.ga4PropertyId);
    client.ga4PropertyId = raw ? raw.replace(/^properties\//, '') : undefined;
  }
  if ('adsCustomerId' in patch) {
    // The Ads API rejects dashes.
    const raw = clean(patch.adsCustomerId);
    client.adsCustomerId = raw ? raw.replace(/\D/g, '') : undefined;
  }
  if ('gmbLocationId' in patch) {
    // Google's listing ids are numbers; a pasted resource name is cut down to one.
    const ids = locationIdsOf(patch.gmbLocationId);
    const bad = ids.filter((id) => !/^\d{5,25}$/.test(id));
    if (bad.length) return { error: `A Business Profile ID is a long number, for example 12345678901234567890. Not one: ${bad.join(', ')}` };
    if (ids.length > MAX_LISTINGS) return { error: `At most ${MAX_LISTINGS} Business Profile listings per client.` };
    client.gmbLocationId = ids.length ? ids.join(', ') : undefined;
  }
  if ('placeIds' in patch) {
    const ids = placeIdsOf(patch.placeIds);
    const bad = ids.filter((id) => !/^[A-Za-z0-9_-]{10,400}$/.test(id));
    if (bad.length) return { error: `Not a Google place ID: ${bad.join(', ')}. Use Find on Google to pick the listing.` };
    if (ids.length > MAX_LISTINGS) return { error: `At most ${MAX_LISTINGS} Google listings per client.` };
    client.placeIds = ids.length ? ids.join(', ') : undefined;
  }
  if ('facebookPageId' in patch) {
    // The bare id or username, or a pasted Page link: facebook.com/<username>,
    // facebook.com/<name>-<id>, or profile.php?id=<id>.
    const raw = clean(patch.facebookPageId);
    const last = raw?.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop();
    const id = raw?.match(/[?&]id=(\d+)/)?.[1] ?? last?.match(/-(\d{6,})$/)?.[1] ?? last;
    client.facebookPageId = id || undefined;
  }
  for (const field of ['reportTo', 'reportCc'] as const) {
    if (!(field in patch)) continue;
    const list = parseEmails(patch[field]);
    const bad = invalidEmails(list);
    if (bad.length) return { error: `Not an email address: ${bad.join(', ')}` };
    client[field] = list.length ? formatEmails(list) : undefined;
  }
  if ('reportGreeting' in patch) {
    // A name, not an address: "Hi Nikhil," wants "Nikhil", without a trailing comma.
    client.reportGreeting = clean(patch.reportGreeting)?.replace(/^(hi|hello|dear)\s+/i, '').replace(/[,\s]+$/, '').slice(0, 80) || undefined;
  }
  if ('keywords' in patch) {
    // An empty list clears the field, so "no keywords" has one representation.
    client.keywords = patch.keywords && patch.keywords.length > 0 ? patch.keywords : undefined;
  }

  await saveClients(clients);
  return client;
}

export async function renameClient(id: string, name: string): Promise<Client | { error: string }> {
  const trimmedName = name.trim();
  if (!trimmedName) return { error: 'Name cannot be empty.' };

  const clients = await loadClients();
  const client = clients.find((entry) => entry.id === id);
  if (!client) return { error: 'Client not found.' };

  client.name = trimmedName;
  await saveClients(clients);
  return client;
}
