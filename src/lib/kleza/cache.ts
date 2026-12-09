/**
 * Disk-backed cache for monthly provider reports.
 *
 * A finished month barely changes, but GA4, Google Ads and Search Console
 * were asked again on every client switch: three months of GA4 alone is a
 * dozen API calls and several seconds. Keeping each (client, provider, month)
 * report on disk makes a client that has been opened once open instantly,
 * across restarts too.
 *
 * Freshness follows the month's age: the month that just ended still settles
 * (GA4 processing, late Ads conversions), so it is kept 6 hours; older months
 * for 7 days. Failed or not-connected results are never stored, so fixing a
 * connection shows on the next load.
 *
 * Server-only.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readJson, writeJson } from '@/lib/store';
import { lastFullMonth, shiftMonth } from './period';

type Entry<T> = { at: number; value: T };

const HOUR = 3_600_000;
const memory = new Map<string, Entry<unknown>>();

/** How long a month's (or a range's) report stays fresh: a range is as fresh as its last month. */
export function monthTtl(monthKey: string): number {
  const latest = lastFullMonth();
  const last = monthKey.split('..').pop() ?? monthKey;
  if (last >= latest) return 6 * HOUR;
  if (last === shiftMonth(latest, 1)) return 24 * HOUR;
  return 7 * 24 * HOUR;
}

function pathFor(key: string) {
  const safe = key.replace(/[^\w.-]+/g, '_').slice(0, 80);
  const hash = createHash('sha1').update(key).digest('hex').slice(0, 10);
  return join('cache', `${safe}-${hash}.json`);
}

/**
 * The cached value for `key` while younger than `ttl`, else `load()` — stored
 * only when `keep(value)` says the result is worth keeping.
 */
export async function diskCached<T>(
  key: string,
  ttl: number,
  load: () => Promise<T>,
  keep: (value: T) => boolean,
): Promise<T> {
  const now = Date.now();
  const hot = memory.get(key) as Entry<T> | undefined;
  if (hot && now - hot.at < ttl) return hot.value;

  const path = pathFor(key);
  const stored = await readJson<Entry<T> | null>(path, null).catch(() => null);
  if (stored && now - stored.at < ttl) {
    memory.set(key, stored);
    return stored.value;
  }

  const value = await load();
  if (keep(value)) {
    const entry = { at: now, value };
    memory.set(key, entry);
    await writeJson(path, entry).catch(() => undefined);
  }
  return value;
}
