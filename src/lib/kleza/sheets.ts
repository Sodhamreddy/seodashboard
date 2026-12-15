/**
 * The agency's monthly workbook layouts, computed from the app's data so the
 * dashboard and the report can show them the same way: website channels for
 * the last three months side by side (the workbook's own figures for the
 * months it covers, GA4 grouped the same way for the rest), Google Ads
 * campaign tables per month, Yelp's period table, one block per social
 * platform, and the city keyword grid. Pure: no I/O, no React.
 */
import type { AdsByMonth, SocialByMonth, TrafficByMonth } from './data';
import { OFF_META, platformBefore, platformOf, workbookCampaignTotal, workbookChannelTotal, type CampaignTotals } from './imported-metrics';
import type { ImportedView } from './imports';
import { isRange, monthOf, previousPeriod, shiftMonth, type Month, type Period } from './period';
import type { BoostedPost, ChannelRow, SerpImport, SocialMonthImport } from './workbook';
import type { Campaign } from '@/lib/providers/ads';
import type { Ga4Report } from '@/lib/providers/ga4';

/** Up or down against the month before; null when there is nothing to compare. */
export type Tone = 'up' | 'down' | null;
const toneOf = (now: number | null | undefined, before: number | null | undefined): Tone =>
  now == null || before == null || now === before ? null : now > before ? 'up' : 'down';

/** The three months of the trail, newest first (the workbook's column order). */
export const newestFirst = (period: Period): Month[] => [...period.trail].reverse();

/* ── Google Analytics: channels × last three months ─────────────────── */

/** The workbook's channel rows, in its order. */
export const SHEET_CHANNELS = ['Direct', 'Social', 'Paid Traffic', 'Organic Search', 'AI Assistant'];
/** GA4 channels the workbook has no row for (Referral, Email, Unassigned…). */
export const OTHER_CHANNELS = 'Referral & Other';

/** The workbook row a GA4 default channel belongs to. */
export function sheetChannelOf(channel: string): string {
  if (channel === 'Direct') return 'Direct';
  if (/^(organic|paid) social$/i.test(channel)) return 'Social';
  if (/^organic (search|video|shopping|maps)$/i.test(channel)) return 'Organic Search';
  if (/^ai assistant$/i.test(channel)) return 'AI Assistant';
  if (/^paid|^cross-network$|^display$|^audio$/i.test(channel)) return 'Paid Traffic';
  return OTHER_CHANNELS;
}

/** Where a month's channel figures come from. */
export type ChannelSource = 'workbook' | 'ga4';

export type ChannelFigures = {
  users: number | null;
  sessions: number | null;
  /** 0–100 */
  bounceRate: number | null;
  /** 0–100 */
  engagementRate: number | null;
};

/** One month in the workbook's layout: its channel rows and its Total row. */
export type ChannelMonth = { rows: (ChannelFigures & { channel: string })[]; total: ChannelFigures };

const round2 = (value: number) => Number(value.toFixed(2));

/**
 * GA4's channels folded into the workbook's rows. Bounce rate is a share of
 * sessions, so a row's is its channels' sessions-weighted mean. Total: GA4's
 * own site figures (unique users).
 */
function ga4Month(report: Ga4Report): ChannelMonth {
  const groups = new Map<string, { users: number; sessions: number; bounced: number; rated: number }>();
  for (const row of report.channels) {
    const name = sheetChannelOf(row.channel);
    const group = groups.get(name) ?? { users: 0, sessions: 0, bounced: 0, rated: 0 };
    group.users += row.users ?? 0;
    group.sessions += row.sessions;
    if (row.bounceRate != null) {
      group.bounced += row.bounceRate * row.sessions;
      group.rated += row.sessions;
    }
    groups.set(name, group);
  }
  const names = [...SHEET_CHANNELS, ...(groups.get(OTHER_CHANNELS)?.sessions ? [OTHER_CHANNELS] : [])];
  return {
    rows: names.map((channel) => {
      const group = groups.get(channel);
      const bounce = group && group.rated > 0 ? round2(group.bounced / group.rated) : null;
      return { channel, users: group?.users ?? 0, sessions: group?.sessions ?? 0, bounceRate: bounce, engagementRate: bounce == null ? null : round2(100 - bounce) };
    }),
    total: {
      users: report.totals.users,
      sessions: report.totals.sessions,
      bounceRate: report.totals.bounceRate,
      engagementRate: report.totals.sessions > 0 ? round2(100 - report.totals.bounceRate) : null,
    },
  };
}

function workbookMonth(rows: ChannelRow[]): ChannelMonth {
  return {
    rows: rows.map((row) => ({
      channel: row.channel,
      users: row.users,
      sessions: row.sessions,
      bounceRate: row.bounceRate,
      engagementRate: row.engagementRate ?? (row.bounceRate == null ? null : round2(100 - row.bounceRate)),
    })),
    total: workbookChannelTotal(rows),
  };
}

/**
 * The source of a month's website figures: the imported workbook when it
 * covers the month — the figures the client was sent — else GA4 live.
 */
/** Live first: GA4 when it has the month, the imported workbook only when it does not. */
export function channelSource(traffic: TrafficByMonth, view: ImportedView, month: Month): ChannelSource | null {
  if (traffic.status === 'live' && traffic.byKey[month.key]) return 'ga4';
  if (view.analytics[month.key]?.length) return 'workbook';
  return null;
}

/** A month's channel table from one source, or null when that source has no figures for it. */
export function channelMonth(traffic: TrafficByMonth, view: ImportedView, month: Month, source: ChannelSource): ChannelMonth | null {
  if (source === 'workbook') {
    const rows = view.analytics[month.key];
    return rows?.length ? workbookMonth(rows) : null;
  }
  const report = traffic.status === 'live' ? traffic.byKey[month.key] : null;
  return report ? ga4Month(report) : null;
}

export type ChannelCell = ChannelFigures & {
  /** Users against the same row the month before. */
  usersTone: Tone;
};

export type ChannelGrid = {
  /** The selected month's source; every month of the grid comes from it. */
  source: ChannelSource;
  /** Newest first, as the workbook's columns. */
  months: Month[];
  channels: string[];
  cells: Record<string, Record<string, ChannelCell>>;
  totals: Record<string, ChannelCell>;
};

/**
 * The workbook's "Google Analysis" layout for the period's three months. One
 * source for every column: the workbook and GA4 group traffic differently, so
 * mixing them would show changes that never happened.
 */
/** `only`: the months (or range) to lay out instead of the trend's months, newest first. */
export function channelGrid(traffic: TrafficByMonth, view: ImportedView, period: Period, only?: Month[]): ChannelGrid | null {
  const source = channelSource(traffic, view, period.month);
  if (!source) return null;
  const tables = new Map<string, ChannelMonth | null>();
  const tableOf = (month: Month) => {
    if (!tables.has(month.key)) tables.set(month.key, channelMonth(traffic, view, month, source));
    return tables.get(month.key) ?? null;
  };
  const months = (only ?? newestFirst(period)).filter((m) => tableOf(m));
  if (!months.length) return null;

  const channels: string[] = [];
  for (const m of months) for (const row of tableOf(m)!.rows) if (!channels.includes(row.channel)) channels.push(row.channel);

  const cells: ChannelGrid['cells'] = {};
  const totals: ChannelGrid['totals'] = {};
  for (const m of months) {
    const table = tableOf(m)!;
    // Coloured against the calendar month before, as the workbook does; a range against the range before it.
    const before = tableOf(isRange(m) ? previousPeriod(m) : monthOf(shiftMonth(m.key, 1)));
    cells[m.key] = {};
    for (const channel of channels) {
      const row = table.rows.find((r) => r.channel === channel);
      const prev = before?.rows.find((r) => r.channel === channel);
      cells[m.key][channel] = {
        users: row?.users ?? null,
        sessions: row?.sessions ?? null,
        bounceRate: row?.bounceRate ?? null,
        engagementRate: row?.engagementRate ?? null,
        usersTone: before ? toneOf(row?.users, prev?.users) : null,
      };
    }
    totals[m.key] = { ...table.total, usersTone: before ? toneOf(table.total.users, before.total.users) : null };
  }
  return { source, months, channels, cells, totals };
}

/* ── Google Ads: campaign tables per month ───────────────────────────── */

/** Where a month's campaigns come from: the workbook's Google Ads tab, or Google Ads live. */
export type AdsSource = 'workbook' | 'live';

/** One campaign row, as the workbook lays it out. */
export type CampaignLine = {
  name: string;
  /** "Enabled", "Paused"… */
  status: string;
  /** "Search", "Video", "Performance Max"… */
  type: string;
  budget: number | null;
  budgetType: string | null;
  bidStrategy: string | null;
  impressions: number | null;
  clicks: number | null;
  views: number | null;
  /** 0–100 */
  ctr: number | null;
  avgCost: number | null;
  cost: number | null;
  conversions: number | null;
  phoneCalls: number | null;
};

export type CampaignMonthTable = { month: Month; source: AdsSource; campaigns: CampaignLine[]; total: CampaignTotals };

/** The workbook when it covers the month (what the client was sent), else Google Ads live. */
/** Live first: the Google Ads account when it has the month, the imported workbook only when it does not. */
export function adsSource(ads: AdsByMonth, view: ImportedView, month: Month): AdsSource | null {
  if (ads.status === 'live' && ads.byKey[month.key]) return 'live';
  if (view.ads[month.key]?.length) return 'workbook';
  return null;
}

/** A month's campaign table from one source, or null when that source lacks the month. */
export function campaignMonth(ads: AdsByMonth, view: ImportedView, month: Month, source: AdsSource): CampaignMonthTable | null {
  if (source === 'workbook') {
    const rows = view.ads[month.key];
    if (!rows?.length) return null;
    return {
      month,
      source,
      campaigns: rows.map((row) => ({
        name: row.name.trim(),
        status: row.status.trim(),
        type: row.type.trim(),
        budget: row.budget,
        budgetType: row.budgetType.trim() || null,
        bidStrategy: row.bidStrategy.trim() || null,
        impressions: row.impressions,
        clicks: row.clicks,
        views: row.views,
        ctr: row.ctr,
        avgCost: row.avgCost,
        cost: row.cost,
        conversions: row.conversions,
        phoneCalls: row.phoneCalls,
      })),
      total: workbookCampaignTotal(rows),
    };
  }
  const report = ads.status === 'live' ? ads.byKey[month.key] : null;
  if (!report) return null;
  // Only campaigns that ran: a paused campaign with no impressions adds nothing.
  const ran = report.campaigns.filter((c) => c.impressions > 0 || c.clicks > 0 || c.spend > 0).sort((a, b) => b.spend - a.spend);
  const sum = (pick: (c: Campaign) => number) => ran.reduce((s, c) => s + pick(c), 0);
  const impressions = sum((c) => c.impressions);
  const clicks = sum((c) => c.clicks);
  const cost = sum((c) => c.spend);
  return {
    month,
    source,
    campaigns: ran.map((c) => ({
      name: c.name,
      status: c.status === 'paused' ? 'Paused' : 'Enabled',
      type: c.channel,
      budget: c.dailyBudget > 0 ? c.dailyBudget : null,
      budgetType: c.budgetPeriod ?? 'Daily',
      bidStrategy: c.bidStrategy ?? null,
      impressions: c.impressions,
      clicks: c.clicks,
      views: c.videoViews || null,
      ctr: c.impressions ? c.ctr : null,
      avgCost: c.clicks ? c.spend / c.clicks : null,
      cost: c.spend,
      conversions: c.conversions,
      phoneCalls: c.phoneCalls ?? null,
    })),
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
  };
}

/** The trail's campaign tables, newest first, all from the reporting month's source. */
export function campaignMonths(ads: AdsByMonth, view: ImportedView, period: Period): CampaignMonthTable[] {
  const source = adsSource(ads, view, period.month);
  if (!source) return [];
  return newestFirst(period)
    .map((month) => campaignMonth(ads, view, month, source))
    .filter((table): table is CampaignMonthTable => table != null);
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
  const own = platformOf(view.social[prevMonth.key], platform);
  // The month before as this month's block records it (its summary box).
  const before = platformBefore(view, platform, month, prevMonth);
  const figures = (p: typeof cur): PlatformFigures => ({ reach: p.reach, engagements: p.engagements, rate: p.rate, followers: p.followers, posts: p.posts.length });
  const monthData = view.social[month.key];
  return {
    platform,
    source: 'Workbook',
    measure: cur.measure === 'reach' ? 'Reach' : 'Impressions',
    cur: figures(cur),
    prev: before ? { ...before, posts: own?.posts.length ?? 0 } : null,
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

/** One platform's figures for each of several months, for a table that sets them side by side. */
export type PlatformMonths = {
  platform: string;
  /** What `reach` counts, as the newest month's source has it. */
  measure: PlatformSheet['measure'];
  byKey: Record<string, PlatformFigures>;
};

/**
 * Every platform's figures for each of `months` (newest first), live first as
 * the screens are: Facebook and Instagram from Meta for a month it has, every
 * other platform (and Facebook/Instagram for a month Meta lacks) from the
 * imported workbook.
 */
export function platformMonths(social: SocialByMonth, view: ImportedView, months: Month[]): PlatformMonths[] {
  const rows = new Map<string, PlatformMonths>();
  const put = (platform: string, measure: PlatformSheet['measure'], key: string, figures: PlatformFigures) => {
    const row = rows.get(platform) ?? { platform, measure, byKey: {} };
    row.byKey[key] = figures;
    rows.set(platform, row);
  };
  months.forEach((month, i) => {
    const live = metaSheets(social, month, month);
    const covered = new Set(live.map((sheet) => sheet.platform));
    for (const sheet of live) {
      // Meta gives Instagram's follower count for today only, so it is shown for the newest month alone.
      put(sheet.platform, sheet.measure, month.key, sheet.platform === 'Instagram' && i > 0 ? { ...sheet.cur, followers: null } : sheet.cur);
    }
    for (const p of view.social[month.key]?.platforms ?? []) {
      if (covered.has(p.platform)) continue;
      put(p.platform, p.measure === 'reach' ? 'Reach' : 'Impressions', month.key, { reach: p.reach, engagements: p.engagements, rate: p.rate, followers: p.followers, posts: p.posts.length });
    }
  });
  const order = ['Facebook', 'Instagram', ...OFF_META];
  return [...rows.values()].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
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
  // Positions are plain (the workbook's 1.3 is loaded as 3): green on page 1, amber past it.
  return now <= 10 ? 'good' : 'mid';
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
