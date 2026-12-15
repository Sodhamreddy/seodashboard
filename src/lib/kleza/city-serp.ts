/**
 * City keywords on Google search, checked through Serper on demand.
 *
 * Each keyword is searched on Google from its city (Serper's `location`), and
 * the client's website is looked for in the top 30 results: its position and
 * the page that ranked are saved. Not found means "not in the top 30".
 *
 * The keywords are the client's tracked list in Settings (Location | Keyword)
 * when it has located keywords, else the city keywords of the imported
 * workbook's SERP tab (AHNS: 4 keywords × 30 cities = 120).
 *
 * Each keyword is searched with its city in the words, as the workbook
 * tracks it ("Senior In home care in Birmingham, MI"): without the city,
 * Google answers for wherever it places the searcher and the site barely
 * shows. Checked on 2026-12-14: with the city it was the 1st result, as the
 * workbook's 1.1 (page 1, 1st) says; without it, not on page 1.
 *
 * Saved per client as the workbook's SERP tab is shaped — the keywords, and a
 * column of positions per check day. The workbook's positions are the same
 * measure (Google positions, written page.place and loaded as plain numbers),
 * so cityHistory() puts its scans before the checks and a check compares
 * with the workbook's last scan. A second check on the same day replaces
 * that day's column.
 *
 * Server-only.
 */
import type { Metric } from './metrics';
import { loadClients } from '../clients';
import { checkGoogleRank, serperConfigured } from '../free-serp';
import { readJson, writeJson, citySerpPath } from '../store';
import { loadImported } from './imports';

export type CityKeyword = { location: string; keyword: string };

export type CitySerpRow = CityKeyword & {
  /** One per check day, oldest first; null = not in the top 30. */
  positions: (number | null)[];
  /** The client's page that ranked at the latest check, when it did. */
  url?: string;
};

export type CitySerp = {
  /** Check days (YYYY-MM-DD), oldest first; the columns of `positions`. */
  scans: string[];
  rows: CitySerpRow[];
  /** The latest check: when, how many were looked up, and what failed. */
  last?: { at: string; checked: number; failed: { location: string; keyword: string; message: string }[] };
  /**
   * Check days searched as "keyword in City" (see cityQuery). Checks before
   * that searched the keyword alone, which measures something else (results
   * for anywhere, not the city), so they are left out when loading.
   */
  cityScans?: string[];
};

/** Days kept: two years of monthly checks. */
const MAX_SCANS = 24;
/** Lookups at once: Serper allows far more; a handful keeps a check under a minute without bursts. */
const AT_ONCE = 6;

const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

/** "Birmingham, MI" → "Birmingham, Michigan, United States", the form Google's locations use. */
export function serperLocation(location: string): string {
  const [city, region] = location.split(',').map((part) => part.trim());
  const state = region && STATES[region.toUpperCase()];
  return state ? `${city}, ${state}, United States` : location.trim();
}

const pairKey = (k: CityKeyword) => `${k.location.trim().toLowerCase()}\u0000${k.keyword.trim().toLowerCase()}`;

export async function loadCitySerp(domain: string): Promise<CitySerp> {
  const saved = await readJson<CitySerp>(citySerpPath(domain), { scans: [], rows: [] });
  return cityOnly(saved);
}

/** Only the checks searched with the city; a check of the keyword alone is dropped, and its "last" with it. */
export function cityOnly(saved: CitySerp): CitySerp {
  const marked = new Set(saved.cityScans ?? []);
  const keep = saved.scans.map((d, i) => ({ d, i })).filter((x) => marked.has(x.d));
  if (keep.length === saved.scans.length) return saved;
  const scans = keep.map((x) => x.d);
  const lastDay = saved.last?.at.slice(0, 10);
  return {
    scans,
    rows: saved.rows.map((r) => ({ ...r, positions: keep.map((x) => r.positions[x.i] ?? null), url: scans.length ? r.url : undefined })),
    last: lastDay && marked.has(lastDay) ? saved.last : undefined,
    cityScans: scans,
  };
}

/** The keywords a check looks up, and where the list comes from. */
export async function cityKeywords(domain: string): Promise<{ keywords: CityKeyword[]; from: 'settings' | 'workbook' | null }> {
  const client = (await loadClients()).find((c) => c.domain === domain);
  const tracked = (client?.keywords ?? []).filter((k): k is CityKeyword => Boolean(k.location?.trim() && k.keyword.trim()));
  if (tracked.length) return { keywords: tracked.map((k) => ({ location: k.location.trim(), keyword: k.keyword.trim() })), from: 'settings' };
  const serp = (await loadImported(domain)).serp;
  if (serp?.rows.length) {
    const seen = new Set<string>();
    const keywords = serp.rows.map((r) => ({ location: r.location, keyword: r.keyword })).filter((k) => !seen.has(pairKey(k)) && Boolean(seen.add(pairKey(k))));
    return { keywords, from: 'workbook' };
  }
  return { keywords: [], from: null };
}

/** The words searched: the keyword with its city, as a customer types it ("Senior In home care in Birmingham, MI"). */
export function cityQuery(k: CityKeyword) {
  const city = k.location.split(',')[0].trim();
  return city && k.keyword.toLowerCase().includes(city.toLowerCase()) ? k.keyword : `${k.keyword} in ${k.location}`;
}

/** One keyword in one city. A place Google does not know as a location is searched by its words alone. */
async function lookUp(k: CityKeyword, domain: string) {
  try {
    const found = await checkGoogleRank(cityQuery(k), domain, { country: 'us', location: serperLocation(k.location) });
    return { ...found, keyword: k.keyword };
  } catch (error) {
    if (!(error instanceof Error && /HTTP 400/.test(error.message))) throw error;
    const found = await checkGoogleRank(cityQuery(k), domain, { country: 'us' });
    return { ...found, keyword: k.keyword };
  }
}

/** Where a client's check has got to, for the "Check now" button to follow it (and pick it up again after the screen is left). */
export type CitySerpProgress = {
  running: boolean;
  /** Keywords to look up, and how many have been (found, not found or failed). */
  total: number;
  done: number;
  failed: number;
  startedAt: string;
  /** Seconds the rest should take, from the pace so far. */
  secondsLeft: number | null;
  finishedAt?: string;
  /** Keywords where the website came up in the top 30, so far. */
  found: number;
  /** When it finished: keywords checked, or why the check failed. */
  checked?: number;
  /** The saved check it produced (its `last.at`), so a screen can tell whether it already shows it. */
  savedAt?: string;
  error?: string;
};

type Job = { promise?: Promise<CitySerp>; started: number; total: number; done: number; failed: number; found: number; finished?: number; checked?: number; savedAt?: string; error?: string };

/** Kept on globalThis so every route module, and a reloaded one in dev, sees the same jobs. */
const jobs: Map<string, Job> = ((globalThis as { __kzCitySerpJobs?: Map<string, Job> }).__kzCitySerpJobs ??= new Map());

/** A finished check is reported for this long, so a screen opened after it ended still hears how it went. */
const REPORT_FOR_MS = 10 * 60_000;
/** Pace assumed until a few lookups are in: about a minute for 120 keywords. */
const SECONDS_PER_KEYWORD = 0.5;

/** The client's running check, or the one that ended in the last ten minutes; null when there is neither. */
export function citySerpProgress(domain: string): CitySerpProgress | null {
  const job = jobs.get(domain);
  if (!job || (job.finished && Date.now() - job.finished > REPORT_FOR_MS)) return null;
  const elapsed = (Date.now() - job.started) / 1000;
  const left = job.total - job.done;
  const pace = job.done >= AT_ONCE ? elapsed / job.done : SECONDS_PER_KEYWORD;
  return {
    running: !job.finished,
    total: job.total,
    done: job.done,
    failed: job.failed,
    found: job.found,
    startedAt: new Date(job.started).toISOString(),
    secondsLeft: job.finished ? 0 : job.total ? Math.max(0, Math.round(job.done >= AT_ONCE ? pace * left : SECONDS_PER_KEYWORD * job.total - elapsed)) : null,
    ...(job.finished ? { finishedAt: new Date(job.finished).toISOString(), checked: job.checked, savedAt: job.savedAt, error: job.error } : {}),
  };
}

/** Why a check cannot start for this client, or null when it can. */
export async function citySerpBlocked(domain: string): Promise<string | null> {
  if (!serperConfigured()) return 'Google rank checks need a Serper API key. Add it in Settings → Serper API key.';
  if (!(await cityKeywords(domain)).keywords.length) return 'There are no city keywords to check: add them in Settings (Location | Keyword) or import the workbook’s SERP tab.';
  return null;
}

/**
 * Checks every city keyword now and saves the day's column. One check per
 * client at a time: a second call joins the running one. The check runs on
 * the server to the end whether or not anyone is still waiting on it.
 */
export function runCitySerp(domain: string): Promise<CitySerp> {
  const busy = jobs.get(domain);
  if (busy?.promise && !busy.finished) return busy.promise;
  const state: Job = { started: Date.now(), total: 0, done: 0, failed: 0, found: 0 };
  jobs.set(domain, state);
  const job = (async () => {
    const blocked = await citySerpBlocked(domain);
    if (blocked) throw new Error(blocked);
    const { keywords } = await cityKeywords(domain);
    state.total = keywords.length;

    const found: ({ position: number | null; url?: string } | null)[] = new Array(keywords.length).fill(null);
    const failed: NonNullable<CitySerp['last']>['failed'] = [];
    let next = 0;
    let quota = false;
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, keywords.length) }, async () => {
        while (next < keywords.length && !quota) {
          const i = next++;
          try {
            found[i] = await lookUp(keywords[i], domain);
            if (found[i]?.position != null) state.found++;
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Lookup failed.';
            failed.push({ ...keywords[i], message });
            state.failed++;
            // A rejected key or an empty quota fails every lookup the same way: stop rather than spend the rest.
            if (/rejected|quota/i.test(message)) quota = true;
          }
          state.done++;
        }
      }),
    );
    if (failed.length === keywords.length || (quota && found.every((f) => f == null))) {
      throw new Error(failed[0]?.message ?? 'Every lookup failed.');
    }

    const saved = await loadCitySerp(domain);
    const day = new Date().toISOString().slice(0, 10);
    const scans = saved.scans.includes(day) ? saved.scans : [...saved.scans, day].sort();
    const col = scans.indexOf(day);
    const pad = (positions: (number | null)[], from: string[]) => scans.map((d) => (from.includes(d) ? positions[from.indexOf(d)] ?? null : null));
    const rows = new Map<string, CitySerpRow>(saved.rows.map((r) => [pairKey(r), { ...r, positions: pad(r.positions, saved.scans) }]));
    keywords.forEach((k, i) => {
      const row = rows.get(pairKey(k)) ?? { ...k, positions: scans.map(() => null) };
      const hit = found[i];
      // A failed lookup keeps whatever that day had (null), so it reads as unchecked, not as lost.
      if (hit) {
        row.positions[col] = hit.position;
        row.url = hit.position != null ? hit.url : undefined;
      }
      rows.set(pairKey(k), row);
    });
    const keep = Math.max(0, scans.length - MAX_SCANS);
    const result: CitySerp = {
      scans: scans.slice(keep),
      rows: [...rows.values()].map((r) => ({ ...r, positions: r.positions.slice(keep) })),
      last: { at: new Date().toISOString(), checked: keywords.length - failed.length, failed },
      cityScans: scans.slice(keep).filter((d) => d === day || (saved.cityScans ?? []).includes(d)),
    };
    await writeJson(citySerpPath(domain), result);
    return result;
  })().then(
    (result) => {
      Object.assign(state, { finished: Date.now(), checked: result.last?.checked ?? 0, savedAt: result.last?.at });
      return result;
    },
    (error) => {
      Object.assign(state, { finished: Date.now(), error: error instanceof Error ? error.message : 'The check failed.' });
      throw error;
    },
  );
  state.promise = job;
  return job;
}

/** Where each scan of a history came from: the imported workbook, or a Google search check. */
export type CityHistory = CitySerp & { origin: ('workbook' | 'google')[] };

/**
 * The workbook's scans followed by the Google search checks, as one series,
 * so a check compares with the workbook's last scan. Both are plain Google
 * positions (the workbook's page.place is converted on loading). A workbook
 * scan on or after the first check is left out; the check wins. With no
 * check yet, the checks alone (none) are returned, so "not checked yet"
 * still reads as such.
 */
export function cityHistory(serp: CitySerp, workbook: { scans: string[]; rows: { location: string; keyword: string; positions: (number | null)[] }[] } | null): CityHistory {
  if (!serp.scans.length || !workbook?.scans.length) return { ...serp, origin: serp.scans.map(() => 'google' as const) };
  const before = workbook.scans.map((d, i) => ({ d, i })).filter((x) => x.d && x.d < serp.scans[0]);
  const scans = [...before.map((x) => x.d), ...serp.scans];
  const origin = [...before.map(() => 'workbook' as const), ...serp.scans.map(() => 'google' as const)];
  // Only the keywords the checks look up: a workbook keyword never checked would read as "not found".
  const past = new Map(workbook.rows.map((r) => [pairKey(r), r]));
  const rows = serp.rows.map((r) => {
    const old = past.get(pairKey(r));
    return { ...r, positions: [...before.map((x) => old?.positions[x.i] ?? null), ...serp.scans.map((_, i) => r.positions[i] ?? null)] };
  });
  return { scans, rows, last: serp.last, origin };
}

/**
 * The city keyword series for a screen: the Google search checks after the
 * workbook's scans, or the workbook's scans alone until the first check,
 * or null when there is neither.
 */
export function citySeries(serp: CitySerp, workbook: Parameters<typeof cityHistory>[1]): CityHistory | null {
  if (serp.scans.length) return cityHistory(serp, workbook);
  if (!workbook?.scans.length || !workbook.rows.length) return null;
  return { scans: workbook.scans, rows: workbook.rows.map((r) => ({ location: r.location, keyword: r.keyword, positions: r.positions })), origin: workbook.scans.map(() => 'workbook' as const) };
}

/**
 * "City searches on page 1": of the city keywords, how many have the website
 * in Google's first 10 results at the latest scan (on or before `upTo`),
 * against the scan before. Replaces an average position, which reads badly
 * (37.0 says little); a count of searches on page 1 says what matters.
 */
export function cityPageOneMetric(series: CityHistory | null, upTo?: string): Metric | null {
  const s = series ? citySerpSummary(series, upTo) : null;
  if (!series || !s) return null;
  const label = (i: number) =>
    new Date(`${series.scans[i]}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const counts = series.scans.slice(0, s.latest + 1).map((_, i) => series.rows.filter((r) => r.positions[i] != null && r.positions[i]! <= 10).length);
  return {
    key: 'serpTop10',
    label: 'City searches on page 1',
    source: series.origin[s.latest] === 'google' ? 'Google search (Serper)' : 'Monthly workbook',
    status: 'live',
    value: s.top10,
    prev: s.prevTop10,
    series: counts,
    seriesLabels: series.scans.slice(0, s.latest + 1).map((_, i) => label(i)),
    format: 'int',
    better: 'up',
    ...(s.prev >= 0 ? { prevLabel: label(s.prev) } : {}),
  };
}

/**
 * The latest scan on or before `upTo`, as counts out of every city search:
 * in the top 3, on page 1, in the first 30. Null when no scan is that old.
 */
export function cityBandsAt(series: CityHistory, upTo: string) {
  const i = series.scans.reduce((found, day, j) => (day <= upTo ? j : found), -1);
  if (i < 0) return null;
  const at = series.rows.map((r) => r.positions[i] ?? null);
  const count = (test: (p: number) => boolean) => at.filter((p) => p != null && test(p)).length;
  return { scan: series.scans[i], total: series.rows.length, top3: count((p) => p <= 3), page1: count((p) => p <= 10), top30: count((p) => p <= 30) };
}

/** Positions in bands, for the summary: found at all, first page, top 3, number 1. */
export function citySerpSummary(serp: CitySerp, upTo?: string) {
  const latest = serp.scans.reduce((found, day, i) => (!upTo || day <= upTo ? i : found), -1);
  if (latest < 0) return null;
  const prev = latest > 0 ? latest - 1 : -1;
  const at = (i: number) => (i < 0 ? null : serp.rows.map((r) => r.positions[i] ?? null));
  const count = (list: (number | null)[] | null, test: (p: number) => boolean) => (list ? list.filter((p) => p != null && test(p)).length : null);
  const avg = (list: (number | null)[] | null) => {
    const found = (list ?? []).filter((p): p is number => p != null);
    return found.length ? found.reduce((a, b) => a + b, 0) / found.length : null;
  };
  const now = at(latest);
  const before = at(prev);
  let improved = 0;
  let declined = 0;
  for (const r of serp.rows) {
    const a = r.positions[latest];
    const b = prev >= 0 ? r.positions[prev] : undefined;
    if (b === undefined) continue;
    // Newly found counts as climbing, newly lost as slipping.
    if (a != null && (b == null || a < b)) improved++;
    else if (b != null && (a == null || a > b)) declined++;
  }
  return {
    latest,
    prev,
    tracked: serp.rows.length,
    locations: new Set(serp.rows.map((r) => r.location)).size,
    found: count(now, () => true)!,
    prevFound: count(before, () => true),
    top3: count(now, (p) => p <= 3)!,
    prevTop3: count(before, (p) => p <= 3),
    top10: count(now, (p) => p <= 10)!,
    prevTop10: count(before, (p) => p <= 10),
    average: avg(now),
    prevAverage: avg(before),
    improved,
    declined,
  };
}
