/**
 * The agency's monthly workbook layouts, computed from the app's data so the
 * dashboard and the report can show them the same way: GA4 channels for the
 * last three months side by side, Google Ads campaign tables per month,
 * Yelp's period table, one block per social platform, and the city keyword
 * grid. Pure: no I/O, no React.
 */
import type { AdsByMonth, SocialByMonth, TrafficByMonth } from './data';
import { OFF_META, platformOf } from './imported-metrics';
import type { ImportedView } from './imports';
import type { Month, Period } from './period';
import type { BoostedPost, SerpImport, SocialMonthImport } from './workbook';
import type { Campaign } from '@/lib/providers/ads';

/** Up or down against the month before; null when there is nothing to compare. */
export type Tone = 'up' | 'down' | null;
const toneOf = (now: number | null | undefined, before: number | null | undefined): Tone =>
  now == null || before == null || now === before ? null : now > before ? 'up' : 'down';

/** The three months of the trail, newest first (the workbook's column order). */
export const newestFirst = (period: Period): Month[] => [...period.trail].reverse();

/* ── GA4: channels × last three months ───────────────────────────────── */

export type ChannelCell = {
  users: number | null;
  sessions: number | null;
  /** 0–100 */
  bounceRate: number | null;
  /** 0–100; GA4 defines it as 100 − bounce rate. */
  engagementRate: number | null;
  /** Users against the same channel the month before. */
  usersTone: Tone;
};

export type ChannelGrid = {
  months: Month[];
  channels: string[];
  cells: Record<string, Record<string, ChannelCell>>;
  /** Site totals (unique users, not the channels added up). */
  totals: Record<string, ChannelCell>;
};

export function channelGrid(traffic: TrafficByMonth, period: Period): ChannelGrid | null {
  if (traffic.status !== 'live') return null;
  const months = newestFirst(period).filter((m) => traffic.byKey[m.key]);
  if (!months.length) return null;
  const newest = traffic.byKey[months[0].key]!;
  const seen = new Set<string>();
  const channels: string[] = [];
  for (const row of [...newest.channels].sort((a, b) => b.sessions - a.sessions)) {
    if (!seen.has(row.channel)) channels.push(row.channel), seen.add(row.channel);
  }
  for (const m of months.slice(1)) {
    for (const row of traffic.byKey[m.key]!.channels) if (!seen.has(row.channel) && row.sessions > 0) channels.push(row.channel), seen.add(row.channel);
  }

  const cells: ChannelGrid['cells'] = {};
  const totals: ChannelGrid['totals'] = {};
  months.forEach((m, i) => {
    const report = traffic.byKey[m.key]!;
    const older = months[i + 1] ? traffic.byKey[months[i + 1].key] : null;
    cells[m.key] = {};
    for (const channel of channels) {
      const row = report.channels.find((r) => r.channel === channel);
      const before = older?.channels.find((r) => r.channel === channel);
      const bounce = row?.bounceRate ?? null;
      cells[m.key][channel] = {
        users: row?.users ?? (row ? null : 0),
        sessions: row?.sessions ?? 0,
        bounceRate: row ? bounce : null,
        engagementRate: row && bounce != null ? Number((100 - bounce).toFixed(1)) : null,
        usersTone: older ? toneOf(row?.users ?? 0, before?.users ?? (before ? null : 0)) : null,
      };
    }
    totals[m.key] = {
      users: report.totals.users,
      sessions: report.totals.sessions,
      bounceRate: report.totals.bounceRate,
      engagementRate: Number((100 - report.totals.bounceRate).toFixed(1)),
      usersTone: older ? toneOf(report.totals.users, older.totals.users) : null,
    };
  });
  return { months, channels, cells, totals };
}

/* ── Google Ads: campaign tables per month ───────────────────────────── */

export type CampaignMonthTable = {
  month: Month;
  campaigns: Campaign[];
  total: { impressions: number; clicks: number; views: number; cost: number; conversions: number; calls: number; ctr: number | null; avgCost: number | null };
};

export function campaignMonths(ads: AdsByMonth, period: Period): CampaignMonthTable[] {
  if (ads.status !== 'live') return [];
  return newestFirst(period).flatMap((month) => {
    const report = ads.byKey[month.key];
    if (!report) return [];
    // Only campaigns that ran: a paused campaign with no impressions adds nothing.
    const campaigns = report.campaigns
      .filter((c) => c.impressions > 0 || c.clicks > 0 || c.spend > 0)
      .sort((a, b) => b.spend - a.spend);
    const sum = (pick: (c: Campaign) => number) => campaigns.reduce((s, c) => s + pick(c), 0);
    const impressions = sum((c) => c.impressions);
    const clicks = sum((c) => c.clicks);
    const cost = sum((c) => c.spend);
    return [
      {
        month,
        campaigns,
        total: {
          impressions,
          clicks,
          views: sum((c) => c.videoViews ?? 0),
          cost,
          conversions: sum((c) => c.conversions),
          calls: sum((c) => c.phoneCalls ?? 0),
          ctr: impressions ? (clicks / impressions) * 100 : null,
          avgCost: clicks ? cost / clicks : null,
        },
      },
    ];
  });
}

/* ── Social: one block per platform ──────────────────────────────────── */

export type PlatformFigures = { reach: number | null; engagements: number | null; rate: number | null; followers: number | null; posts: number };

export type PlatformPost = {
  date: string | null;
  /** The post category (workbook) or the post's first line (Meta). */
  label: string;
  reach: number | null;
  reactions: number | null;
  engagements: number | null;
  /** 0–100 */
  rate: number | null;
  url?: string;
};

export type PlatformSheet = {
  platform: string;
  source: 'Meta (live)' | 'Workbook';
  /** What `reach` counts. */
  measure: 'Reach' | 'Impressions' | 'Views';
  cur: PlatformFigures;
  prev: PlatformFigures | null;
  posts: PlatformPost[];
  boosted: BoostedPost[];
  fbAds: SocialMonthImport['fbAds'];
};

const rateOf = (eng: number | null, reach: number | null) => (eng != null && reach ? Number(((eng / reach) * 100).toFixed(2)) : null);

function workbookSheet(view: ImportedView, platform: string, month: Month, prevMonth: Month): PlatformSheet | null {
  const cur = platformOf(view.social[month.key], platform);
  if (!cur) return null;
  const prev = platformOf(view.social[prevMonth.key], platform);
  const figures = (p: typeof cur): PlatformFigures => ({ reach: p.reach, engagements: p.engagements, rate: p.rate, followers: p.followers, posts: p.posts.length });
  const monthData = view.social[month.key];
  return {
    platform,
    source: 'Workbook',
    measure: cur.measure === 'reach' ? 'Reach' : 'Impressions',
    cur: figures(cur),
    prev: prev ? figures(prev) : null,
    posts: [...cur.posts]
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
      .map((p) => ({ date: p.date, label: p.category, reach: p.reach, reactions: p.reactions, engagements: p.engagements, rate: rateOf(p.engagements, p.reach) })),
    boosted: monthData?.boosted.filter((b) => b.platform === platform) ?? [],
    fbAds: platform === 'Facebook' ? (monthData?.fbAds ?? null) : null,
  };
}

function metaSheets(social: SocialByMonth, month: Month, prevMonth: Month): PlatformSheet[] {
  const cur = social.byKey[month.key];
  if (social.status !== 'live' || !cur) return [];
  const prev = social.byKey[prevMonth.key] ?? null;
  const posts = (platform: 'Facebook' | 'Instagram') =>
    cur.posts
      .filter((p) => p.platform === platform)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => ({
        date: p.date,
        label: p.text.split('\n').map((l) => l.trim()).find(Boolean)?.slice(0, 70) || p.type,
        reach: null,
        reactions: p.reactions,
        engagements: p.engagement,
        rate: null,
        url: p.url,
      }));
  const out: PlatformSheet[] = [];
  const fb = (m: NonNullable<typeof cur>): PlatformFigures => ({
    reach: m.facebook.views,
    engagements: m.facebook.engagements,
    rate: rateOf(m.facebook.engagements, m.facebook.views),
    followers: m.facebook.followers,
    posts: m.posts.filter((p) => p.platform === 'Facebook').length,
  });
  out.push({ platform: 'Facebook', source: 'Meta (live)', measure: 'Views', cur: fb(cur), prev: prev ? fb(prev) : null, posts: posts('Facebook'), boosted: [], fbAds: null });
  if (cur.instagram) {
    const ig = (m: NonNullable<typeof cur>, withFollowers: boolean): PlatformFigures => ({
      reach: m.instagram?.reach ?? null,
      engagements: m.instagram?.interactions ?? null,
      rate: rateOf(m.instagram?.interactions ?? null, m.instagram?.reach ?? null),
      // Meta gives Instagram's follower count for today only, not per month.
      followers: withFollowers ? (m.instagram?.followers ?? null) : null,
      posts: m.posts.filter((p) => p.platform === 'Instagram').length,
    });
    out.push({ platform: 'Instagram', source: 'Meta (live)', measure: 'Reach', cur: ig(cur, true), prev: prev?.instagram ? ig(prev, false) : null, posts: posts('Instagram'), boosted: [], fbAds: null });
  }
  return out;
}

/**
 * The month's platforms: Facebook and Instagram from Meta when it is
 * connected, every other platform (and Facebook/Instagram without Meta) from
 * the imported workbook. `workbookOnly` lists the workbook's own figures for
 * every platform, as its SM Insights tab does.
 */
export function platformSheets(
  social: SocialByMonth,
  view: ImportedView,
  period: Period,
  options: { workbookOnly?: boolean } = {},
): PlatformSheet[] {
  const { month, compare } = period;
  const live = options.workbookOnly ? [] : metaSheets(social, month, compare);
  const covered = new Set(live.map((s) => s.platform));
  const order = ['Facebook', 'Instagram', ...OFF_META];
  const fromWorkbook = (view.social[month.key]?.platforms ?? [])
    .map((p) => p.platform)
    .filter((platform) => !covered.has(platform))
    .map((platform) => workbookSheet(view, platform, month, compare))
    .filter((s): s is PlatformSheet => s != null);
  // Boosted posts and Facebook ads come only from the workbook; keep them on the live block.
  for (const sheet of live) {
    const wb = workbookSheet(view, sheet.platform, month, compare);
    if (wb) {
      sheet.boosted = wb.boosted;
      sheet.fbAds = wb.fbAds;
    } else if (sheet.platform === 'Facebook' || sheet.platform === 'Instagram') {
      const monthData = view.social[month.key];
      sheet.boosted = monthData?.boosted.filter((b) => b.platform === sheet.platform) ?? [];
      if (sheet.platform === 'Facebook') sheet.fbAds = monthData?.fbAds ?? null;
    }
  }
  return [...live, ...fromWorkbook].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
}

/** Percentage change, or null. */
export const pctChange = (now: number | null, before: number | null) =>
  now == null || before == null || before === 0 ? null : ((now - before) / before) * 100;

/* ── SERP: the city grid ─────────────────────────────────────────────── */

export type CityCellTone = 'good' | 'mid' | 'bad' | null;

/**
 * A position's colour, as the workbook shades them: worse than the scan
 * before → red; otherwise below 2 → green, 2 and up → amber.
 */
export function cityTone(now: number | null, before: number | null): CityCellTone {
  if (now == null) return null;
  if (before != null && now > before) return 'bad';
  return now < 2 ? 'good' : 'mid';
}

/** Cities in the workbook's order, each with its keywords. */
export function cityGroups(serp: SerpImport) {
  const groups: { location: string; rows: SerpImport['rows'] }[] = [];
  for (const row of serp.rows) {
    const group = groups.find((g) => g.location === row.location);
    if (group) group.rows.push(row);
    else groups.push({ location: row.location, rows: [row] });
  }
  return groups;
}

/** Every platform in the month's workbook, as its SM Insights tab lists them. */
export function workbookSheets(view: ImportedView, period: Period): PlatformSheet[] {
  const order = ['Facebook', 'Instagram', ...OFF_META];
  return (view.social[period.month.key]?.platforms ?? [])
    .map((p) => workbookSheet(view, p.platform, period.month, period.compare))
    .filter((s): s is PlatformSheet => s != null)
    .sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
}
