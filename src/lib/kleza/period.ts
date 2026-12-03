/**
 * The reporting period of the client screens: a calendar month compared with
 * another month, as the header's "October 2026 vs September 2026" reads.
 *
 * Only complete months are offered. A month in progress compared with a full
 * one reads as a decline on every metric, and that is the kind of plausible
 * wrong number a client report must never carry.
 *
 * The choice travels in the URL (`?month=2026-10&compare=2026-09`) so a shared
 * link or a generated report reproduces exactly the same numbers.
 */

export type Month = {
  /** `2026-10` */
  key: string;
  /** `October 2026` */
  label: string;
  /** `Oct` */
  short: string;
  /** First day, `2026-10-01`. */
  from: string;
  /** Last day, `2026-10-31`. */
  to: string;
};

export type Period = {
  month: Month;
  compare: Month;
  /** Three months ending at `month`, oldest first — the trend lines' points. */
  trail: Month[];
  /** Selectable months, most recent first. */
  options: Month[];
};

const KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function monthOf(key: string): Month {
  const match = KEY.exec(key);
  if (!match) throw new Error(`Not a month key: ${key}`);
  const year = Number(match[1]);
  const index = Number(match[2]) - 1;
  const first = new Date(Date.UTC(year, index, 1));
  const last = new Date(Date.UTC(year, index + 1, 0));
  return {
    key,
    label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    short: first.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
    from: `${year}-${pad(index + 1)}-01`,
    to: `${year}-${pad(index + 1)}-${pad(last.getUTCDate())}`,
  };
}

/** The month `offset` months before `key` (negative goes forward). */
export function shiftMonth(key: string, offset: number): string {
  const match = KEY.exec(key);
  if (!match) throw new Error(`Not a month key: ${key}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 - offset, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** The most recent month that has fully ended. */
export function lastFullMonth(now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** Twelve complete months, most recent first — what GA4 and Ads can report. */
export function monthOptions(now = new Date()): Month[] {
  const latest = lastFullMonth(now);
  return Array.from({ length: 12 }, (_, i) => monthOf(shiftMonth(latest, i)));
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * `fallback` is the month shown when the URL names none: the client's latest
 * shared report month (lib/kleza/data.ts `clientPeriod`), else the latest
 * complete month.
 */
export function resolvePeriod(
  params?: {
    month?: string | string[];
    compare?: string | string[];
  },
  fallback?: string | null,
): Period {
  const options = monthOptions();
  const allowed = new Set(options.map((option) => option.key));

  const askedMonth = first(params?.month);
  const monthKey =
    askedMonth && allowed.has(askedMonth) ? askedMonth : fallback && allowed.has(fallback) ? fallback : options[0].key;

  // Comparing a month with itself or with a later month is not a comparison.
  const askedCompare = first(params?.compare);
  const compareKey =
    askedCompare && allowed.has(askedCompare) && askedCompare < monthKey
      ? askedCompare
      : shiftMonth(monthKey, 1);

  return {
    month: monthOf(monthKey),
    compare: monthOf(compareKey),
    trail: [2, 1, 0].map((offset) => monthOf(shiftMonth(monthKey, offset))),
    options,
  };
}

/** The query string that reproduces a period, for links between screens. */
export function periodQuery(period: Pick<Period, 'month' | 'compare'>) {
  return `month=${period.month.key}&compare=${period.compare.key}`;
}
