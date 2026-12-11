/**
 * Figures kept by month, added up over a range of months (lib/kleza/period.ts).
 *
 * Counts are added; rates are worked out again from what was added (CTR from
 * clicks and impressions, cost per click from spend and clicks, bounce and
 * engagement rate weighted by sessions); follower counts are the last
 * month's, since they are a level, not a flow. A range is only given figures
 * when every month in it has them: a range missing a month would read as a
 * fall, so it stays empty and the screen names the missing months.
 *
 * Users and reach are people, not events: added up by month, a person who
 * came in two months counts twice. Sources asked by date (GA4) count them
 * once over the range; for workbook figures the screens say they were added
 * up.
 */
import type { ImportedView, ImportRef } from './imports';
import { isRange, listLabel, monthOf, rangeOf, shiftMonth, type Period } from './period';
import type { CampaignRow, ChannelRow, GbpLocation, GbpMonth, SocialMonthImport, SocialPlatform, YelpCall, YelpMonth } from './workbook';
import type { SocialMonth } from '../providers/meta';

/** Null only when every value is null; otherwise the nulls count as nothing. */
function add(values: (number | null | undefined)[]): number | null {
  const known = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

/** `top ÷ bottom`, or null when either is unknown or the bottom is 0. */
const ratio = (top: number | null, bottom: number | null, scale = 1) => (top != null && bottom ? (top / bottom) * scale : null);

/** The values' average weighted by `weights`, falling back to the plain average when no weight is known. */
function weighted(values: (number | null)[], weights: (number | null)[]): number | null {
  let sum = 0;
  let total = 0;
  values.forEach((v, i) => {
    const w = weights[i];
    if (v != null && w) {
      sum += v * w;
      total += w;
    }
  });
  if (total) return sum / total;
  const known = values.filter((v): v is number => v != null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

/* ── Business Profile ────────────────────────────────────────────────── */

export function gbpRange(parts: GbpMonth[]): GbpMonth {
  const byListing = new Map<string, GbpLocation>();
  const optional = (a: number | null | undefined, b: number | null | undefined) => (a === undefined && b === undefined ? undefined : add([a, b]));
  for (const part of parts) {
    for (const l of part.locations) {
      const id = (l.store || l.name || l.address).trim().toLowerCase();
      const seen = byListing.get(id);
      if (!seen) {
        byListing.set(id, { ...l });
        continue;
      }
      byListing.set(id, {
        // The latest month's name and address.
        ...l,
        calls: add([seen.calls, l.calls]),
        visits: add([seen.visits, l.visits]),
        directions: optional(seen.directions, l.directions),
        views: optional(seen.views, l.views),
      });
    }
  }
  return { locations: [...byListing.values()] };
}

/* ── Yelp Ads ────────────────────────────────────────────────────────── */

export function yelpRange(parts: YelpMonth[]): YelpMonth {
  const sum = (field: keyof YelpMonth) => add(parts.map((p) => p[field]));
  const spend = sum('spend');
  const clicks = sum('clicks');
  const calls = parts.map((p) => p.calls);
  return {
    impressions: sum('impressions'),
    clicks,
    cpc: ratio(spend, clicks) ?? weighted(parts.map((p) => p.cpc), parts.map((p) => p.clicks)),
    spend,
    leads: sum('leads'),
    calls: add(calls),
    avgCallSeconds: weighted(parts.map((p) => p.avgCallSeconds), calls),
    recordedAvgCallSeconds: weighted(parts.map((p) => p.recordedAvgCallSeconds), calls),
  };
}

/* ── Google Analytics (workbook channel rows) ────────────────────────── */

export function channelRange(parts: ChannelRow[][]): ChannelRow[] {
  const order: string[] = [];
  const rows = new Map<string, ChannelRow[]>();
  for (const part of parts) {
    for (const row of part) {
      if (!rows.has(row.channel)) {
        rows.set(row.channel, []);
        order.push(row.channel);
      }
      rows.get(row.channel)!.push(row);
    }
  }
  return order.map((channel) => {
    const list = rows.get(channel)!;
    const sessions = list.map((r) => r.sessions);
    return {
      channel,
      users: add(list.map((r) => r.users)),
      sessions: add(sessions),
      bounceRate: weighted(list.map((r) => r.bounceRate), sessions),
      engagementRate: weighted(list.map((r) => r.engagementRate), sessions),
    };
  });
}

/* ── Google Ads (workbook campaign rows) ─────────────────────────────── */

export function campaignRange(parts: CampaignRow[][]): CampaignRow[] {
  const order: string[] = [];
  const rows = new Map<string, CampaignRow[]>();
  for (const part of parts) {
    for (const row of part) {
      if (!rows.has(row.name)) {
        rows.set(row.name, []);
        order.push(row.name);
      }
      rows.get(row.name)!.push(row);
    }
  }
  return order.map((name) => {
    const list = rows.get(name)!;
    const last = list[list.length - 1];
    const impressions = add(list.map((r) => r.impressions));
    const clicks = add(list.map((r) => r.clicks));
    const cost = add(list.map((r) => r.cost));
    return {
      // Status, budget and strategy as the latest month has them.
      ...last,
      impressions,
      clicks,
      views: add(list.map((r) => r.views)),
      ctr: ratio(clicks, impressions, 100) ?? weighted(list.map((r) => r.ctr), list.map((r) => r.impressions)),
      // "Avg. cost" is per interaction, which the sheet does not count; weighted by clicks as the nearest measure.
      avgCost: weighted(list.map((r) => r.avgCost), list.map((r) => r.clicks)),
      cost,
      conversions: add(list.map((r) => r.conversions)),
      phoneCalls: add(list.map((r) => r.phoneCalls)),
    };
  });
}

/* ── Social media (workbook) ─────────────────────────────────────────── */

export function socialImportRange(parts: SocialMonthImport[]): SocialMonthImport {
  const order: string[] = [];
  const byPlatform = new Map<string, SocialPlatform[]>();
  for (const part of parts) {
    for (const p of part.platforms) {
      if (!byPlatform.has(p.platform)) {
        byPlatform.set(p.platform, []);
        order.push(p.platform);
      }
      byPlatform.get(p.platform)!.push(p);
    }
  }
  const platforms = order.map((platform): SocialPlatform => {
    const list = byPlatform.get(platform)!;
    const last = list[list.length - 1];
    const reach = add(list.map((p) => p.reach)) ?? 0;
    const engagements = add(list.map((p) => p.engagements));
    return {
      platform,
      measure: last.measure,
      // A level, not a flow: where the range ends.
      followers: last.followers,
      posts: list.flatMap((p) => p.posts),
      reach,
      engagements,
      reactions: add(list.map((p) => p.reactions)),
      rate: ratio(engagements, reach, 100) ?? weighted(list.map((p) => p.rate), list.map((p) => p.reach)),
      prev: null,
    };
  });
  const ads = parts.map((p) => p.fbAds).filter((a): a is NonNullable<SocialMonthImport['fbAds']> => a != null);
  const amount = add(ads.map((a) => a.amount));
  const likes = add(ads.map((a) => a.likes));
  return {
    platforms,
    boosted: parts.flatMap((p) => p.boosted),
    fbAds: ads.length ? { amount, currency: ads[ads.length - 1].currency, likes, costPerLike: ratio(amount, likes) } : null,
  };
}

/* ── Social media (Meta, live) ───────────────────────────────────────── */

/** Monthly Meta figures over a range too long to ask Meta for in one go. */
export function socialRange(parts: SocialMonth[]): SocialMonth {
  const last = parts[parts.length - 1];
  const fbSum = (field: keyof SocialMonth['facebook']) => add(parts.map((p) => p.facebook[field])) ?? 0;
  const ig = parts.map((p) => p.instagram).filter((i): i is NonNullable<SocialMonth['instagram']> => i != null);
  const igSum = (field: keyof NonNullable<SocialMonth['instagram']>) => add(ig.map((i) => i[field])) ?? 0;
  return {
    facebook: {
      followers: last.facebook.followers,
      newFollows: fbSum('newFollows'),
      engagements: fbSum('engagements'),
      views: fbSum('views'),
      pageVisits: fbSum('pageVisits'),
      reactions: fbSum('reactions'),
      videoViews: fbSum('videoViews'),
    },
    instagram: ig.length
      ? {
          followers: ig[ig.length - 1].followers,
          followersEnd: ig[ig.length - 1].followersEnd,
          reach: igSum('reach'),
          views: igSum('views'),
          accountsEngaged: igSum('accountsEngaged'),
          interactions: igSum('interactions'),
          likes: igSum('likes'),
          comments: igSum('comments'),
          shares: igSum('shares'),
          saves: igSum('saves'),
          profileViews: igSum('profileViews'),
        }
      : null,
    posts: parts.flatMap((p) => p.posts),
  };
}

/* ── The imported view ───────────────────────────────────────────────── */

/** Where a range's figures came from: one upload or entry, or several. */
function rangeRef(refs: (ImportRef | undefined)[]): ImportRef {
  const known = refs.filter((r): r is ImportRef => r != null);
  const lastSaved = known.reduce((a, b) => (b.uploadedAt > a.uploadedAt ? b : a), known[0]);
  if (known.every((r) => r.id === known[0].id)) return known[0];
  const kinds = new Set(known.map((r) => (r.live ? 'Google' : r.entered ? 'entered' : 'workbook')));
  return { id: 'range', file: '', uploadedAt: lastSaved?.uploadedAt ?? '', range: [...kinds].join(', ') };
}

const COMBINE = {
  gbp: gbpRange,
  yelp: yelpRange,
  analytics: channelRange,
  ads: campaignRange,
  social: socialImportRange,
  yelpCalls: (parts: YelpCall[][]) => parts.flat(),
} as const;

/** "Aug – Oct 2026" for months in a row, else "Feb 2026 · May 2026". */
function monthsLabel(keys: string[]) {
  const inARow = keys.every((key, i) => i === 0 || key === shiftMonth(keys[i - 1], -1));
  return inARow ? rangeOf(keys[0], keys[keys.length - 1]).label : listLabel(keys.map(monthOf));
}

export type RangeSection = keyof typeof COMBINE;

/**
 * The view with each range of the period added up, under the range's key,
 * where every month of it has figures. Months stay as they are, and the list
 * of imported months (`months`) is left alone.
 *
 * `partial` names sections a screen may show from only the months on record
 * (Business Profile and Yelp, which no live source fills): the period's range
 * then adds up those months, and its source says how many of how many. Such a
 * range is not compared with anything, since a part against a whole would
 * read as a fall. Reports leave `partial` out and stay strict.
 */
export function withRanges(view: ImportedView, period: Pick<Period, 'month' | 'compare'>, options: { partial?: RangeSection[] } = {}): ImportedView {
  const ranges = [period.month, period.compare].filter(isRange);
  if (!ranges.length) return view;
  const partly = new Set<RangeSection>();
  for (const range of ranges) {
    for (const section of Object.keys(COMBINE) as RangeSection[]) {
      const byKey = view[section] as Record<string, unknown>;
      const have = range.months.filter((key) => byKey[key] != null);
      const whole = have.length === range.months.length;
      const isMonth = range.key === period.month.key;
      // The comparison stays empty when the period itself is shown in part.
      if (!isMonth && partly.has(section)) continue;
      if (!whole && !(isMonth && have.length && options.partial?.includes(section))) continue;
      byKey[range.key] = (COMBINE[section] as (p: unknown[]) => unknown)(have.map((key) => byKey[key]));
      const ref = rangeRef(have.map((key) => view.from[section]?.[key]));
      (view.from[section] ??= {})[range.key] = whole ? ref : { ...ref, partial: { have: have.length, of: range.months.length, months: monthsLabel(have) } };
      if (!whole) partly.add(section);
    }
  }
  return view;
}

/** "3 of 12 months on record (Aug – Oct 2026)" for a range shown in part, else ''. */
export function partialNote(ref: ImportRef | undefined) {
  return ref?.partial ? `${ref.partial.have} of ${ref.partial.of} months on record (${ref.partial.months})` : '';
}
