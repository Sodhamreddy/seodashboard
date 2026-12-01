/**
 * Local Rankings data: one row per (location, keyword) with its latest and
 * previous Google position.
 *
 * From the SERP Agent's stored runs when it has reported for this client.
 * Each run searches from one location, so a row's "previous" is the run before
 * it *for that location and device* — not simply the run before overall, which
 * would compare Detroit with Ann Arbor.
 *
 * Otherwise from Search Console, which reports one averaged position per query
 * across every searcher's location, last 28 days against the 28 before.
 *
 * Seeded keyword data is never used: a `seed` report is treated as no data.
 */
import { getKeywordReport, type KeywordReport } from '@/lib/providers/keywords';
import { loadSerp } from '@/lib/providers/serp';
import type { SerpSnapshot } from '@/lib/serp';

export type RankStatus = 'Improved' | 'Declined' | 'Unchanged' | 'New' | 'Lost' | 'Not ranking';

export type RankRow = {
  id: string;
  keyword: string;
  location: string;
  position: number | null;
  previous: number | null;
  /** Places gained (previous − latest): positive is better. Null when incomparable. */
  gain: number | null;
  status: RankStatus;
  /** SERP Agent: the day this row was last checked. */
  checked?: string;
  url?: string;
  /** Search Console only. */
  clicks?: number;
  impressions?: number;
};

export type RunBuckets = { label: string; top3: number; top10: number; beyond: number; missing: number };

export type Rankings = {
  status: 'live' | 'missing';
  source: 'SERP Agent' | 'Search Console';
  /** Why there is no data, phrased as the fix. */
  note: string;
  rows: RankRow[];
  /** Average position per run day (SERP Agent) or per week (Search Console), oldest first. */
  trend: { label: string; average: number | null }[];
  /** Position buckets per recent run day (SERP Agent) or period (Search Console). */
  buckets: RunBuckets[];
  /** Column headings for the previous and latest positions. */
  prevLabel: string;
  curLabel: string;
  /** When the newest data was taken. */
  at: string | null;
  /** Number of SERP Agent runs stored. */
  runs: number;
  /** Distinct locations among the rows, alphabetical. */
  locations: string[];
  /** Keywords tracked in Settings that no stored run has checked yet. */
  unchecked: number;
};

/* ── Formatting ──────────────────────────────────────────────────────── */

/** A position as recorded: whole ranks plain, Search Console averages to one decimal. */
export function formatPos(value: number | null | undefined) {
  if (value == null) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** `2026-11-28…` → `28 Nov`. */
export function shortDay(iso: string) {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function mean(values: (number | null | undefined)[]) {
  const known = values.filter((value): value is number => value != null);
  return known.length ? round1(known.reduce((sum, value) => sum + value, 0) / known.length) : null;
}

function statusOf(position: number | null, previous: number | null): { status: RankStatus; gain: number | null } {
  if (position != null && previous != null) {
    const gain = round1(previous - position);
    return { status: gain > 0 ? 'Improved' : gain < 0 ? 'Declined' : 'Unchanged', gain };
  }
  if (position != null) return { status: 'New', gain: null };
  if (previous != null) return { status: 'Lost', gain: null };
  return { status: 'Not ranking', gain: null };
}

function bucketsOf(label: string, positions: (number | null)[]): RunBuckets {
  return {
    label,
    top3: positions.filter((p) => p != null && p <= 3).length,
    top10: positions.filter((p) => p != null && p > 3 && p <= 10).length,
    beyond: positions.filter((p) => p != null && p > 10).length,
    missing: positions.filter((p) => p == null).length,
  };
}

/* ── SERP Agent ──────────────────────────────────────────────────────── */

type Observation = { at: string; position: number | null; url?: string; agentPrevious?: number | null };

function fromSerp(snapshots: SerpSnapshot[], tracked: { keyword: string; location?: string }[]): Rankings {
  const sorted = [...snapshots].sort((a, b) => a.at.localeCompare(b.at));
  const devices = new Set(sorted.map((s) => s.device));
  const engines = new Set(sorted.map((s) => s.engine.toLowerCase()));

  // A keyword checked on two devices or engines is two rows; label them apart only when needed.
  const place = (snapshot: SerpSnapshot) => {
    const base = snapshot.location?.trim() || 'National';
    const extra = [engines.size > 1 ? snapshot.engine : '', devices.size > 1 ? snapshot.device : ''].filter(Boolean);
    return extra.length ? `${base} (${extra.join(', ')})` : base;
  };

  const series = new Map<string, { keyword: string; location: string; obs: Observation[] }>();
  // Settings' (location, keyword) pairs that some run has checked.
  const checkedPairs = new Set<string>();
  const pair = (location: string | undefined, keyword: string) =>
    `${(location ?? '').trim().toLowerCase()}\u0000${keyword.trim().toLowerCase()}`;
  for (const snapshot of sorted) {
    const location = place(snapshot);
    for (const result of snapshot.results) {
      checkedPairs.add(pair(snapshot.location, result.keyword));
      const key = `${location.toLowerCase()}\u0000${result.keyword.toLowerCase()}`;
      const entry = series.get(key) ?? { keyword: result.keyword, location, obs: [] };
      entry.obs.push({ at: snapshot.at, position: result.position, url: result.url, agentPrevious: result.previousPosition });
      series.set(key, entry);
    }
  }

  const rows: RankRow[] = [...series.values()].map((entry, index) => {
    const latest = entry.obs[entry.obs.length - 1];
    const prior = entry.obs[entry.obs.length - 2];
    // The agent's own previous position wins when it sends one (as compareSnapshots does).
    const previous = latest.agentPrevious !== undefined ? latest.agentPrevious : (prior?.position ?? null);
    return {
      id: `serp-${index}`,
      keyword: entry.keyword,
      location: entry.location,
      position: latest.position,
      previous,
      ...statusOf(latest.position, previous),
      checked: shortDay(latest.at),
      url: latest.url,
    };
  });

  // Run days: every result checked that day, whatever the location.
  const days = new Map<string, (number | null)[]>();
  for (const snapshot of sorted) {
    const day = snapshot.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), ...snapshot.results.map((result) => result.position)]);
  }
  const dayList = [...days.entries()];

  const unchecked = tracked.filter((entry) => !checkedPairs.has(pair(entry.location, entry.keyword))).length;

  return {
    status: 'live',
    source: 'SERP Agent',
    note: '',
    rows,
    trend: dayList.slice(-12).map(([day, positions]) => ({ label: shortDay(day), average: mean(positions) })),
    buckets: dayList.slice(-4).map(([day, positions]) => bucketsOf(shortDay(day), positions)),
    prevLabel: 'Previous run',
    curLabel: 'Latest run',
    at: sorted[sorted.length - 1].at,
    runs: sorted.length,
    locations: [...new Set(rows.map((row) => row.location))].sort((a, b) => a.localeCompare(b)),
    unchecked,
  };
}

/* ── Search Console ──────────────────────────────────────────────────── */

function fromGsc(report: KeywordReport, tracked: number): Rankings {
  const rows: RankRow[] = report.keywords.map((row) => ({
    id: row.id,
    keyword: row.keyword,
    location: row.location || 'All locations',
    position: row.position,
    previous: row.previousPosition,
    ...statusOf(row.position, row.previousPosition),
    clicks: row.clicks,
    impressions: row.impressions,
  }));

  // Weekly history: the mean of each query's weekly average position.
  const weeks = Math.max(0, ...report.keywords.map((row) => row.history.length));
  const trend = Array.from({ length: weeks }, (_, week) => ({
    label: report.visibilityTrend[week] ? shortDay(report.visibilityTrend[week].date) : `Week ${week + 1}`,
    average: mean(report.keywords.map((row) => row.history[week])),
  }));

  return {
    status: 'live',
    source: 'Search Console',
    note: '',
    rows,
    trend,
    buckets: [
      // Only queries that also appeared in the earlier window have a previous position.
      bucketsOf('Previous 28 days', rows.filter((row) => row.previous != null).map((row) => row.previous)),
      bucketsOf('Last 28 days', rows.map((row) => row.position)),
    ],
    prevLabel: 'Prev 28 days',
    curLabel: 'Last 28 days',
    at: report.generatedAt,
    runs: 0,
    locations: [...new Set(rows.map((row) => row.location))],
    unchecked: tracked,
  };
}

/* ── Loader ──────────────────────────────────────────────────────────── */

export async function loadRankings(
  domain: string,
  tracked: { keyword: string; location?: string }[] = [],
): Promise<Rankings> {
  const store = await loadSerp(domain);
  if ((store.snapshots ?? []).length > 0) return fromSerp(store.snapshots, tracked);

  const report = await getKeywordReport(domain).catch(() => null);
  if (report && report.source === 'gsc' && report.provider.mode === 'live' && report.keywords.length > 0) {
    return fromGsc(report, tracked.length);
  }

  // The provider's own reason, minus its "showing seeded data" clause — nothing seeded is shown here.
  const why = report?.provider.note ? ` ${report.provider.note.replace(/\s*—\s*showing seeded data\.?/g, '.')}` : '';
  return {
    status: 'missing',
    source: 'SERP Agent',
    note: tracked.length
      ? `${tracked.length} keywords are tracked in Settings, but the SERP Agent has not reported a run for this client yet and Search Console has no ranking data for it.${why}`
      : `The SERP Agent has not reported for this client yet and Search Console has no ranking data for it.${why} Add tracked keywords (Location | Keyword) in Settings, then run a check on the SERP page.`,
    rows: [],
    trend: [],
    buckets: [],
    prevLabel: 'Previous run',
    curLabel: 'Latest run',
    at: null,
    runs: 0,
    locations: [],
    unchecked: tracked.length,
  };
}

/* ── Aggregates ──────────────────────────────────────────────────────── */

export type RankSummary = {
  tracked: number;
  ranking: number;
  top3: number;
  top10: number;
  average: number | null;
  /** Previous-measurement equivalents; null when nothing was measured before. */
  prevAverage: number | null;
  prevTop3: number | null;
  prevTop10: number | null;
  improved: number;
  declined: number;
  unchanged: number;
  added: number;
  lost: number;
};

export function summarize(rows: RankRow[]): RankSummary {
  const ranking = rows.filter((row) => row.position != null);
  const measured = rows.filter((row) => row.previous != null);
  const count = (status: RankStatus) => rows.filter((row) => row.status === status).length;
  return {
    tracked: rows.length,
    ranking: ranking.length,
    top3: ranking.filter((row) => (row.position ?? 99) <= 3).length,
    top10: ranking.filter((row) => (row.position ?? 99) <= 10).length,
    average: mean(ranking.map((row) => row.position)),
    prevAverage: mean(measured.map((row) => row.previous)),
    prevTop3: measured.length ? measured.filter((row) => (row.previous ?? 99) <= 3).length : null,
    prevTop10: measured.length ? measured.filter((row) => (row.previous ?? 99) <= 10).length : null,
    improved: count('Improved'),
    declined: count('Declined'),
    unchanged: count('Unchanged'),
    added: count('New'),
    lost: count('Lost'),
  };
}

export type LocationSummary = RankSummary & { location: string };

/** One line per location, best average position first; unranked locations last. */
export function byLocation(rows: RankRow[]): LocationSummary[] {
  const groups = new Map<string, RankRow[]>();
  for (const row of rows) groups.set(row.location, [...(groups.get(row.location) ?? []), row]);
  return [...groups.entries()]
    .map(([location, group]) => ({ location, ...summarize(group) }))
    .sort((a, b) => (a.average ?? Infinity) - (b.average ?? Infinity) || a.location.localeCompare(b.location));
}

export type KeywordSummary = { keyword: string; locations: number; average: number | null; prevAverage: number | null };

/** One line per keyword across its locations, in first-seen order. */
export function byKeyword(rows: RankRow[]): KeywordSummary[] {
  const groups = new Map<string, RankRow[]>();
  for (const row of rows) {
    const key = row.keyword.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map((group) => ({
    keyword: group[0].keyword,
    locations: group.length,
    average: mean(group.map((row) => row.position)),
    prevAverage: mean(group.map((row) => row.previous)),
  }));
}
