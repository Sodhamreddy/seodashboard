/**
 * The reporting period of the client screens: a calendar month compared with
 * another month ("October 2026 vs September 2026"), or a range of whole months
 * compared with a range of the same length ("Aug – Oct 2026 vs May – Jul
 * 2026"): the last 3, 6 or 12 months, the year to date, or any From–To.
 *
 * A range travels as a `Month` too, keyed `2026-08..2026-10`, whose `from` and
 * `to` span every day of it. Sources that are asked by date (GA4, Google Ads,
 * Search Console) read the range in one go, so a visitor is counted once
 * across it; figures kept by month (workbooks, entered figures, Business
 * Profile) are added up per range (lib/kleza/ranges.ts).
 *
 * Only complete months are offered. A month in progress compared with a full
 * one reads as a decline on every metric, and that is the kind of plausible
 * wrong number a client report must never carry.
 *
 * The choice travels in the URL (`?month=2026-10&compare=2026-09`, or
 * `?month=2026-08..2026-10&compare=2026-05..2026-07`) so a shared link or a
 * generated report reproduces exactly the same numbers.
 */

export type Month = {
  /** `2026-10`, or `2026-08..2026-10` for a range. */
  key: string;
  /** `October 2026`, or `Aug – Oct 2026`. */
  label: string;
  /** `Oct`, or `Aug–Oct 2026` (`Dec ’24–Nov ’25` across a new year) for a range. */
  short: string;
  /** First day, `2026-10-01`. */
  from: string;
  /** Last day, `2026-10-31`. */
  to: string;
  /** The calendar months covered, oldest first: just `key` for a month. */
  months: string[];
};

export type Period = {
  month: Month;
  compare: Month;
  /**
   * The months the charts and month-by-month tables show, oldest first: the
   * comparison month and the month (what the filter says), or every month of
   * a range. A chart never shows a month the filter did not pick.
   */
  trail: Month[];
  /** Selectable months, most recent first. */
  options: Month[];
};

const KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;
const RANGE = /^(\d{4}-(?:0[1-9]|1[0-2]))\.\.(\d{4}-(?:0[1-9]|1[0-2]))$/;

/** Months the pickers offer, and the longest range. */
export const MONTHS_OFFERED = 24;
export const LONGEST_RANGE = 12;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function single(key: string): Month {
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
    months: [key],
  };
}

/** The whole months from `fromKey` to `toKey`; a one-month range is that month. */
export function rangeOf(fromKey: string, toKey: string): Month {
  if (fromKey === toKey) return single(fromKey);
  if (fromKey > toKey) return rangeOf(toKey, fromKey);
  const a = single(fromKey);
  const b = single(toKey);
  const months: string[] = [];
  for (let key = fromKey; key <= toKey; key = shiftMonth(key, -1)) months.push(key);
  const sameYear = fromKey.slice(0, 4) === toKey.slice(0, 4);
  return {
    key: `${fromKey}..${toKey}`,
    label: sameYear ? `${a.short} – ${b.short} ${toKey.slice(0, 4)}` : `${a.short} ${fromKey.slice(0, 4)} – ${b.short} ${toKey.slice(0, 4)}`,
    // With its year: a 12-month range and its comparison would otherwise both read "Dec–Nov".
    short: sameYear ? `${a.short}–${b.short} ${toKey.slice(0, 4)}` : `${a.short} ’${fromKey.slice(2, 4)}–${b.short} ’${toKey.slice(2, 4)}`,
    from: a.from,
    to: b.to,
    months,
  };
}

/** A month (`2026-10`) or a range (`2026-08..2026-10`) from its key. */
export function monthOf(key: string): Month {
  const range = RANGE.exec(key);
  return range ? rangeOf(range[1], range[2]) : single(key);
}

/** Whether `key` names a month or a range of months. */
export function isPeriodKey(key: string) {
  return KEY.test(key) || RANGE.test(key);
}

export function isRange(month: Pick<Month, 'months'>) {
  return month.months.length > 1;
}

/** The last calendar month of a month or range: where a link to one month's figures should land. */
export function lastMonthOf(month: Pick<Month, 'months'>) {
  return month.months[month.months.length - 1];
}

/** The month `offset` months before `key` (negative goes forward). Single months only. */
export function shiftMonth(key: string, offset: number): string {
  const match = KEY.exec(key);
  if (!match) throw new Error(`Not a month key: ${key}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 - offset, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** The same span moved `offset` months back: the month before, or the range before. */
export function shiftPeriod(month: Month, offset: number): Month {
  return rangeOf(shiftMonth(month.months[0], offset), shiftMonth(month.months[month.months.length - 1], offset));
}

/** The period of the same length just before `month`. */
export const previousPeriod = (month: Month) => shiftPeriod(month, month.months.length);

/** The most recent month that has fully ended. */
export function lastFullMonth(now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** The complete months the pickers offer, most recent first. */
export function monthOptions(now = new Date()): Month[] {
  const latest = lastFullMonth(now);
  return Array.from({ length: MONTHS_OFFERED }, (_, i) => single(shiftMonth(latest, i)));
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/** A period from its month (or range) and comparison, as the screens and the report use it. */
export function periodOf(month: Month, compare: Month, options: Month[] = monthOptions()): Period {
  return {
    month,
    compare,
    trail: isRange(month) ? month.months.map(single) : compare.key < month.key ? [single(compare.key), single(month.key)] : [single(month.key)],
    options,
  };
}

/**
 * The report's period: a single month set beside the two months before it
 * (Sep, Oct, Nov), where the screens show only the filter's two months. The
 * comparison month stays the picked one; an older comparison takes the
 * first column. A range keeps its own months.
 */
export function reportPeriod(period: Period): Period {
  if (isRange(period.month)) return period;
  const keys = [shiftMonth(period.month.key, 2), shiftMonth(period.month.key, 1), period.month.key];
  if (period.compare.key < keys[0]) keys[0] = period.compare.key;
  return { ...period, trail: keys.map(single) };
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
  const latest = options[0].key;
  const earliest = options[options.length - 1].key;
  const offered = (m: Month) => m.months[0] >= earliest && m.months[m.months.length - 1] <= latest;

  const read = (value: string | undefined) => (value && isPeriodKey(value) ? monthOf(value) : null);
  const asked = read(first(params?.month));
  const month =
    asked && offered(asked) && asked.months.length <= LONGEST_RANGE
      ? asked
      : fallback && KEY.test(fallback) && offered(single(fallback))
        ? single(fallback)
        : options[0];

  // A comparison is as long as the period and ends before it starts; anything else is not a comparison.
  const wanted = read(first(params?.compare));
  const compare =
    wanted && wanted.months.length === month.months.length && wanted.months[wanted.months.length - 1] < month.months[0] && wanted.months[0] >= shiftMonth(latest, 47)
      ? wanted
      : previousPeriod(month);

  return periodOf(month, compare, options);
}

/** "Aug – Oct 2026", "Nov 2025 – Jan 2026", or "October 2026": the span from the first to the last of `months`. */
export function spanLabel(months: Pick<Month, 'months'>[]) {
  if (!months.length) return '';
  return rangeOf(months[0].months[0], lastMonthOf(months[months.length - 1])).label;
}

/** What a chart covers, as the filter picked it: "Oct · Nov 2026" for a month against another, "Sep – Nov 2026" for a range. */
export function chartLabel(period: Pick<Period, 'month' | 'trail'>) {
  return isRange(period.month) ? spanLabel(period.trail) : listLabel(period.trail);
}

/** "Aug · Sep · Oct 2026", or "Nov 2025 · Dec 2025 · Jan 2026" across a new year. */
export function listLabel(months: Pick<Month, 'short' | 'months'>[]) {
  const years = new Set(months.map((m) => lastMonthOf(m).slice(0, 4)));
  if (years.size <= 1) return `${months.map((m) => m.short).join(' · ')} ${[...years][0] ?? ''}`.trim();
  return months.map((m) => `${m.short} ${lastMonthOf(m).slice(0, 4)}`).join(' · ');
}

/** The query string that reproduces a period, for links between screens. */
export function periodQuery(period: Pick<Period, 'month' | 'compare'>) {
  return `month=${period.month.key}&compare=${period.compare.key}`;
}

/** Days a month or range spans. */
export function daysOf(month: Pick<Month, 'from' | 'to'>) {
  return Math.round((Date.parse(`${month.to}T00:00:00Z`) - Date.parse(`${month.from}T00:00:00Z`)) / 86_400_000) + 1;
}
