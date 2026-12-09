/**
 * The monthly client workbook ("Assured DM Report October 2026.xlsx"): eight
 * standard tabs — GMB Report, Google Analysis, <Client> Google Ads, Yelp Ads,
 * SM Insights, SERP, AI Visibility, AI SERP — read into per-month records for
 * the client screens and the report.
 *
 * Tabs are found by name and columns by their header text, never by fixed
 * cell addresses, so a moved column or an extra month block still reads. Each
 * figure is kept as recorded; where a recorded total disagrees with its own
 * rows, the rows win and a warning says so. Warnings are for admins (the Data
 * Import screen); clients only ever see the corrected figures.
 *
 * Pure: no I/O. `readWorkbook` (xlsx.ts) turns the file into the sheets this
 * takes.
 */
import type { Cell, Sheet } from './xlsx';

/* ── Types ───────────────────────────────────────────────────────────── */

export type SectionKey = 'gbp' | 'analytics' | 'ads' | 'yelp' | 'social' | 'serp' | 'aiVisibility' | 'aiSerp';

export const SECTION_LABEL: Record<SectionKey, string> = {
  gbp: 'Google Business Profile',
  analytics: 'Google Analytics',
  ads: 'Google Ads',
  yelp: 'Yelp Ads',
  social: 'Social Media',
  serp: 'Local Rankings',
  aiVisibility: 'AI Visibility',
  aiSerp: 'AI SERP',
};

export type Severity = 'high' | 'medium' | 'low';
export type ImportWarning = { severity: Severity; sheet: string; issue: string; resolution: string };

export type ColumnMap = { excel: string; field: string; transform: string };

export type SheetMapping = {
  sheet: string;
  hidden: boolean;
  section: SectionKey | null;
  /** "Aug, Sep, Oct 2026" */
  periods: string;
  /** "5 channels × 3 months" */
  records: string;
  status: 'mapped' | 'not-importable' | 'stale' | 'unrecognised' | 'empty';
  warnings: number;
  columns: ColumnMap[];
};

export type GbpLocation = {
  store: string;
  name: string;
  address: string;
  calls: number | null;
  visits: number | null;
  /** Direction requests and profile views (search + Maps impressions): only Google's live figures have them. */
  directions?: number | null;
  views?: number | null;
};
export type GbpMonth = { locations: GbpLocation[] };

export type ChannelRow = {
  channel: string;
  users: number | null;
  sessions: number | null;
  /** 0–100 */
  bounceRate: number | null;
  /** 0–100 */
  engagementRate: number | null;
};

export type CampaignRow = {
  status: string;
  name: string;
  currency: string;
  budget: number | null;
  budgetType: string;
  bidStrategy: string;
  type: string;
  impressions: number | null;
  clicks: number | null;
  views: number | null;
  /** 0–100, as the sheet records it (clicks ÷ impressions when blank). */
  ctr: number | null;
  /** Google Ads' "Avg. cost" (per interaction: a view for video), as recorded. */
  avgCost: number | null;
  cost: number | null;
  conversions: number | null;
  phoneCalls: number | null;
};

export type YelpMonth = {
  impressions: number | null;
  clicks: number | null;
  cpc: number | null;
  spend: number | null;
  leads: number | null;
  calls: number | null;
  /** The sheet's "Avg Call"; the call log's average only when that is blank. */
  avgCallSeconds: number | null;
  recordedAvgCallSeconds: number | null;
};

/** One call from Yelp's log; numbers arrive already masked ("(912) xxx-5118"). */
export type YelpCall = { at: string; phone: string; seconds: number | null };

export type SocialPost = {
  platform: string;
  /** YYYY-MM-DD */
  date: string | null;
  category: string;
  /** Reach or impressions, whichever the platform's table records. */
  reach: number | null;
  reactions: number | null;
  engagements: number | null;
};

/** A platform's month as a summary box records it. */
export type SocialFigures = { reach: number | null; engagements: number | null; rate: number | null; followers: number | null };

export type SocialPlatform = {
  platform: string;
  /** What `reach` counts on this platform. */
  measure: 'reach' | 'impressions';
  followers: number | null;
  posts: SocialPost[];
  reach: number;
  /** Null when the platform's table has no engagement column (TikTok, YouTube). */
  engagements: number | null;
  /** Null when the platform's table has no reactions/likes column. */
  reactions: number | null;
  /** E.Rate, 0–100: the summary box's, else engagements ÷ reach. */
  rate: number | null;
  /**
   * The month before as this month's block records it (its summary box's
   * second row), for the block's own comparison. Absent without a box.
   */
  prev?: SocialFigures | null;
};

export type BoostedPost = { platform: string; post: string; reach: number | null; budget: number | null };

export type SocialMonthImport = {
  platforms: SocialPlatform[];
  boosted: BoostedPost[];
  /** Facebook ads spend as the sheet records it (INR in the template). */
  fbAds: { amount: number | null; currency: string; likes: number | null; costPerLike: number | null } | null;
};

export type SerpRowImport = { location: string; keyword: string; positions: (number | null)[] };
export type SerpImport = { scans: string[]; rows: SerpRowImport[] };

export type AiSerpRowImport = { location: string; question: string; chatgpt: number | null; perplexity: number | null; gemini: number | null };
export type AiSerpImport = { date: string | null; rows: AiSerpRowImport[] };

export type WorkbookData = {
  gbp: Record<string, GbpMonth>;
  analytics: Record<string, ChannelRow[]>;
  ads: Record<string, CampaignRow[]>;
  yelp: Record<string, YelpMonth>;
  yelpCalls: Record<string, YelpCall[]>;
  social: Record<string, SocialMonthImport>;
  serp: SerpImport | null;
  aiSerp: AiSerpImport | null;
};

/**
 * Bumped when parsing changes what a stored upload would hold; uploads read
 * by an older parser are read again from their saved file on next load.
 */
export const PARSER_VERSION = 2;

export type ParsedWorkbook = {
  data: WorkbookData;
  sheets: SheetMapping[];
  warnings: ImportWarning[];
  /** Every month any tab reports, oldest first. */
  months: string[];
  /** Business names the workbook mentions ("Assured Home Nursing"). */
  names: string[];
};

export const emptyWorkbookData = (): WorkbookData => ({
  gbp: {},
  analytics: {},
  ads: {},
  yelp: {},
  yelpCalls: {},
  social: {},
  serp: null,
  aiSerp: null,
});

/* ── Cell helpers ────────────────────────────────────────────────────── */

const text = (cell: Cell | undefined): string =>
  cell == null ? '' : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).replace(/\s+/g, ' ').trim();

const lower = (cell: Cell | undefined) => text(cell).toLowerCase();

/** A number, or null for blanks, "-", "NA" and words. "20$" → 20, "1,204" → 1204. */
function num(cell: Cell | undefined): number | null {
  if (cell == null) return null;
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  if (cell instanceof Date) return null;
  const cleaned = cell.replace(/[$,₹\s]|INR|USD/gi, '');
  if (!cleaned || cleaned === '-' || /^n\/?a$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A 0–1 fraction or a 0–100 figure, as 0–100. */
const pct = (cell: Cell | undefined) => {
  const n = num(cell);
  return n == null ? null : Math.abs(n) <= 1 ? Number((n * 100).toFixed(2)) : Number(n.toFixed(2));
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const pad = (n: number) => String(n).padStart(2, '0');

const keyOfDate = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;

/** "Oct 1, 2026 - Oct 31 2026" → "2026-10"; a Date → its month. */
export function monthKeyOf(cell: Cell | undefined, fallbackYear?: number): string | null {
  if (cell instanceof Date) return keyOfDate(cell);
  const s = text(cell);
  const match = MONTH_RE.exec(s);
  if (!match) return null;
  const year = /\b(20\d\d)\b/.exec(s)?.[1] ?? (fallbackYear ? String(fallbackYear) : null);
  if (!year) return null;
  return `${year}-${pad(MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) + 1)}`;
}

/** "1min 47sec", "3 min 50 sec", "1m 52s", "0:32" → seconds. */
export function seconds(cell: Cell | undefined): number | null {
  if (typeof cell === 'number') return cell;
  const s = lower(cell);
  if (!s) return null;
  const clock = /^(\d+):(\d{2})$/.exec(s);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const m = /(\d+)\s*m(?:in)?/.exec(s);
  const sec = /(\d+)\s*s(?:ec)?/.exec(s);
  if (!m && !sec) return null;
  return (m ? Number(m[1]) * 60 : 0) + (sec ? Number(sec[1]) : 0);
}

const dur = (value: number | null) =>
  value == null ? '—' : `${Math.floor(value / 60)}m ${pad(Math.round(value % 60))}s`;

const int = (n: number) => Math.round(n).toLocaleString('en-US');
const monthName = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
};
const monthLong = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
};

/** "Aug, Sep, Oct 2026" */
export function periodsText(keys: string[]) {
  const sorted = [...new Set(keys)].sort();
  if (!sorted.length) return '—';
  const years = [...new Set(sorted.map((k) => k.slice(0, 4)))];
  if (years.length === 1) return `${sorted.map(monthName).join(', ')} ${years[0]}`;
  return sorted.map((k) => `${monthName(k)} ${k.slice(0, 4)}`).join(', ');
}

/** Columns of a header row, by normalised name. */
function headerColumns(row: Cell[], from = 0, to = row.length) {
  const cols = new Map<string, number>();
  for (let c = from; c < Math.min(to, row.length); c++) {
    const name = lower(row[c]).replace(/[.:]/g, '').trim();
    if (name && !cols.has(name)) cols.set(name, c);
  }
  return cols;
}

const pick = (cols: Map<string, number>, ...names: string[]) => {
  for (const name of names) if (cols.has(name)) return cols.get(name)!;
  return -1;
};

/* ── GMB Report ──────────────────────────────────────────────────────── */

function parseGbp(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  const months: string[] = [];
  let stray = false;
  for (let r = 0; r < rows.length; r++) {
    rows[r].forEach((cell, c) => {
      if (lower(cell) !== 'store code') return;
      const label = rows[r - 1]?.slice(c, c + 5).find((v) => v != null);
      if (typeof label === 'string' && /\t/.test(label)) stray = true;
      const key = monthKeyOf(label);
      if (!key) return;
      const cols = headerColumns(rows[r], c, c + 6);
      const locations: GbpLocation[] = [];
      for (let d = r + 1; d < rows.length && text(rows[d][c]); d++) {
        const row = rows[d];
        locations.push({
          store: text(row[c]),
          name: text(row[pick(cols, 'business name')]),
          address: text(row[pick(cols, 'address')]),
          calls: num(row[pick(cols, 'phone calls', 'calls')]),
          visits: num(row[pick(cols, 'website visits', 'website clicks', 'visits')]),
        });
      }
      if (locations.length) {
        data.gbp[key] = { locations };
        months.push(key);
      }
    });
  }
  if (stray) warn({ severity: 'low', issue: 'Header dates contain stray tab characters.', resolution: 'Trimmed on import' });
  return {
    months,
    records: months.length ? `${data.gbp[months[0]].locations.length} location${data.gbp[months[0]].locations.length === 1 ? '' : 's'} × ${months.length} months` : '',
    columns: [
      { excel: 'Store code', field: 'location.store', transform: 'Text' },
      { excel: 'Business name', field: 'location.name', transform: 'Text' },
      { excel: 'Address', field: 'location.address', transform: 'Text' },
      { excel: 'Phone calls', field: 'calls', transform: 'Integer' },
      { excel: 'Website Visits', field: 'website_visits', transform: 'Integer' },
    ],
  };
}

/* ── Google Analysis ─────────────────────────────────────────────────── */

function parseAnalytics(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  const months: string[] = [];
  const headerRow = rows.findIndex((row) => row.some((c) => lower(c) === 'users') && row.some((c) => lower(c) === 'sessions'));
  if (headerRow < 0) return { months, records: '', columns: [] };
  const header = rows[headerRow];
  const channelCol = Math.max(0, header.findIndex((c) => /channel/i.test(text(c))));
  const recorded: Record<string, { users: number | null; sessions: number | null }> = {};

  header.forEach((cell, c) => {
    if (lower(cell) !== 'users') return;
    const label = rows[headerRow - 1]?.slice(Math.max(0, c - 1), c + 4).find((v) => v != null);
    const key = monthKeyOf(label);
    if (!key) return;
    const cols = headerColumns(header, c, c + 5);
    const list: ChannelRow[] = [];
    for (let r = headerRow + 1; r < rows.length && text(rows[r][channelCol]); r++) {
      const row = rows[r];
      const name = text(row[channelCol]);
      const entry = {
        users: num(row[c]),
        sessions: num(row[pick(cols, 'sessions')]),
        bounceRate: pct(row[pick(cols, 'bounce rate', 'bounce')]),
        engagementRate: pct(row[pick(cols, 'erate', 'e rate', 'engagement rate')]),
      };
      if (/^total$/i.test(name)) {
        recorded[key] = { users: entry.users, sessions: entry.sessions };
        continue;
      }
      list.push({ channel: name, ...entry });
    }
    if (list.length) {
      data.analytics[key] = list;
      months.push(key);
    }
  });

  months.sort();
  // Recorded totals against the channels' own sum.
  for (const key of months) {
    const sum = (f: 'users' | 'sessions') => data.analytics[key].reduce((s, row) => s + (row[f] ?? 0), 0);
    const total = recorded[key];
    if (!total || (total.users == null && total.sessions == null)) {
      warn({ severity: 'medium', issue: `${monthLong(key)} “Total” row is empty.`, resolution: 'Totals recomputed from the channels' });
      continue;
    }
    for (const f of ['users', 'sessions'] as const) {
      const value = total[f];
      if (value != null && Math.abs(value - sum(f)) > Math.max(5, sum(f) * 0.02)) {
        warn({
          severity: 'high',
          issue: `${monthLong(key)} “Total” ${f} = ${int(value)}; the channels add up to ${int(sum(f))}.`,
          resolution: 'Shown: the channels’ sum',
        });
      }
    }
  }

  // A channel far out of line with its other months (a figure in the wrong row).
  const channels = new Set(months.flatMap((key) => data.analytics[key].map((row) => row.channel)));
  for (const channel of channels) {
    const values = months.map((key) => ({ key, users: data.analytics[key].find((row) => row.channel === channel)?.users ?? null }));
    for (const v of values) {
      const others = values.filter((o) => o !== v && o.users != null).map((o) => o.users!);
      if (v.users == null || others.length === 0 || v.users < 100) continue;
      if (v.users > 20 * Math.max(1, Math.max(...others))) {
        warn({
          severity: 'high',
          issue: `${monthName(v.key)} ${channel} = ${int(v.users)} users (${values
            .filter((o) => o !== v)
            .map((o) => `${monthName(o.key)} ${o.users == null ? '—' : int(o.users)}`)
            .join(', ')}).`,
          resolution: 'Check the sheet; shown as recorded',
        });
      }
    }
  }

  const channelCount = months.length ? data.analytics[months[0]].length : 0;
  return {
    months,
    records: `${channelCount} channels × ${months.length} months`,
    columns: [
      { excel: 'Default Channel Grouping', field: 'channel', transform: 'Text' },
      { excel: 'Users', field: 'users', transform: 'Integer' },
      { excel: 'Sessions', field: 'sessions', transform: 'Integer' },
      { excel: 'Bounce Rate', field: 'bounce_rate', transform: '0.6271 → 62.71%' },
      { excel: 'E.Rate', field: 'engagement_rate', transform: '0.3729 → 37.29%' },
      { excel: 'Total (row)', field: '—', transform: 'Checked against the channels' },
    ],
  };
}

/* ── Google Ads ──────────────────────────────────────────────────────── */

function parseAds(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  const months: string[] = [];
  let campaignsTotal = 0;
  let eligibleAsBid = false;
  for (let r = 1; r < rows.length; r++) {
    const header = rows[r];
    if (!header.some((c) => lower(c) === 'campaign') || !header.some((c) => /^impr/.test(lower(c)))) continue;
    const label = rows[r - 1]?.find((c) => monthKeyOf(c));
    const key = monthKeyOf(label);
    if (!key) continue;
    const cols = headerColumns(header);
    const col = (...names: string[]) => pick(cols, ...names);
    const list: CampaignRow[] = [];
    let recordedCtr: number | null = null;
    for (let d = r + 1; d < rows.length; d++) {
      const row = rows[d];
      const status = text(row[col('campaign status', 'status')]);
      if (!status && !text(row[col('campaign')])) break;
      if (/^total/i.test(status)) {
        recordedCtr = pct(row[col('ctr')]);
        break;
      }
      const impressions = num(row[col('impr', 'impressions')]);
      const clicks = num(row[col('clicks')]);
      const cost = num(row[col('cost')]);
      const bid = text(row[col('bid strategy type', 'bid strategy')]);
      if (/^eligible$/i.test(bid)) eligibleAsBid = true;
      list.push({
        status,
        name: text(row[col('campaign')]),
        currency: text(row[col('currency code', 'currency')]) || 'USD',
        budget: num(row[col('budget')]),
        budgetType: text(row[col('budget type')]),
        bidStrategy: bid,
        type: text(row[col('campaign type', 'type')]),
        impressions,
        clicks,
        views: num(row[col('views', 'video views')]),
        ctr: pct(row[col('ctr')]) ?? (impressions && clicks != null ? Number(((clicks / impressions) * 100).toFixed(2)) : null),
        avgCost: num(row[col('avg cost', 'avg cpc')]) ?? (clicks && cost != null ? Number((cost / clicks).toFixed(2)) : null),
        cost,
        conversions: num(row[col('conversions', 'conv')]),
        phoneCalls: num(row[col('phone calls')]),
      });
    }
    if (!list.length) continue;
    data.ads[key] = list;
    months.push(key);
    campaignsTotal += list.length;
    const impr = list.reduce((s, c) => s + (c.impressions ?? 0), 0);
    const clicks = list.reduce((s, c) => s + (c.clicks ?? 0), 0);
    const ctr = impr ? (clicks / impr) * 100 : null;
    if (recordedCtr != null && ctr != null && Math.abs(recordedCtr - ctr) > 0.2) {
      warn({
        severity: 'medium',
        issue: `${monthLong(key)} total CTR ${recordedCtr.toFixed(2)}% averages the campaigns’ CTRs; impressions and clicks give ${ctr.toFixed(2)}%.`,
        resolution: 'Shown as the sheet works it out',
      });
    }
  }
  if (eligibleAsBid) {
    warn({ severity: 'low', issue: '“Bid strategy type” holds “Eligible”, a serving status, not a bid strategy.', resolution: 'Shown as recorded' });
  }
  return {
    months,
    records: `${campaignsTotal} campaign rows`,
    columns: [
      { excel: 'Campaign status', field: 'campaign.status', transform: 'Text' },
      { excel: 'Campaign', field: 'campaign.name', transform: 'Text · trimmed' },
      { excel: 'Currency code', field: 'currency', transform: 'USD' },
      { excel: 'Budget', field: 'budget.amount', transform: '"20$" → 20.00' },
      { excel: 'Budget type', field: 'budget.type', transform: 'Text' },
      { excel: 'Bid strategy type', field: 'bid_strategy', transform: 'Text' },
      { excel: 'Campaign type', field: 'campaign.type', transform: 'Text' },
      { excel: 'Impr.', field: 'impressions', transform: 'Integer' },
      { excel: 'Clicks', field: 'clicks', transform: 'Integer' },
      { excel: 'views', field: 'video_views', transform: '"-" → empty' },
      { excel: 'CTR', field: 'ctr', transform: '0.0391 → 3.91%' },
      { excel: 'Avg. cost', field: 'avg_cost', transform: 'Decimal' },
      { excel: 'Cost', field: 'cost', transform: 'Decimal' },
      { excel: 'Conversions', field: 'conversions', transform: 'Blank → not recorded' },
      { excel: 'Phone calls', field: 'phone_calls', transform: 'Blank → not recorded' },
    ],
  };
}

/* ── Yelp Ads ────────────────────────────────────────────────────────── */

const CALL_AT = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?/i;

function parseYelp(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  const months: string[] = [];
  const headerRow = rows.findIndex((row) => row.some((c) => lower(c) === 'period') && row.some((c) => /impression/.test(lower(c))));
  if (headerRow < 0) return { months, records: '', columns: [] };
  const cols = headerColumns(rows[headerRow]);
  const col = (...names: string[]) => pick(cols, ...names);
  const periodCol = col('period');

  const recorded: Record<string, number | null> = {};
  let r = headerRow + 1;
  for (; r < rows.length; r++) {
    const key = monthKeyOf(rows[r][periodCol]);
    if (!key || num(rows[r][col('ad impressions', 'impressions')]) == null) break;
    const row = rows[r];
    recorded[key] = seconds(row[col('avg call', 'avg call duration')]);
    data.yelp[key] = {
      impressions: num(row[col('ad impressions', 'impressions')]),
      clicks: num(row[col('ad clicks', 'clicks')]),
      cpc: num(row[col('avg cost-per-click', 'avg cpc', 'cpc')]),
      spend: num(row[col('ad spend', 'spend')]),
      leads: num(row[col('leads')]),
      calls: num(row[col('calls')]),
      avgCallSeconds: recorded[key],
      recordedAvgCallSeconds: recorded[key],
    };
    months.push(key);
  }

  // Call logs: a period label row, then one row per call.
  let logMonth: string | null = null;
  let calls = 0;
  for (; r < rows.length; r++) {
    const first = rows[r].find((c) => c != null);
    const s = text(first);
    if (!s) continue;
    const at = CALL_AT.exec(s);
    if (at) {
      const mon = MONTHS.indexOf(at[1].slice(0, 3).toLowerCase()) + 1;
      let hour = Number(at[4]) % 12;
      if ((at[6] ?? '').toUpperCase() === 'PM') hour += 12;
      if (!at[6]) hour = Number(at[4]);
      const key = `${at[3]}-${pad(mon)}`;
      const month = logMonth ?? key;
      const idx = rows[r].indexOf(first as Cell);
      (data.yelpCalls[month] ??= []).push({
        at: `${at[3]}-${pad(mon)}-${pad(Number(at[2]))} ${pad(hour)}:${at[5]}`,
        phone: text(rows[r][idx + 1]),
        seconds: seconds(rows[r][idx + 2]),
      });
      calls++;
      continue;
    }
    const key = monthKeyOf(s);
    if (key && !/calls received/i.test(s)) logMonth = key;
  }

  // The sheet's "Avg Call" is what the client was sent; say where its log disagrees.
  for (const [key, log] of Object.entries(data.yelpCalls)) {
    const timed = log.filter((call) => call.seconds != null);
    const avg = timed.length ? timed.reduce((s, call) => s + call.seconds!, 0) / timed.length : null;
    const summary = data.yelp[key];
    if (!summary) {
      warn({ severity: 'low', issue: `${monthLong(key)} call log has no summary row.`, resolution: 'Log shown on its own' });
      continue;
    }
    if (avg == null) continue;
    const rec = recorded[key];
    if (rec != null && Math.abs(rec - avg) > 15) {
      const longest = Math.max(...timed.map((call) => call.seconds!));
      warn({
        severity: 'high',
        issue:
          rec === longest
            ? `${monthLong(key)} “Avg Call” ${dur(rec)} is the longest call; the log’s average is ${dur(avg)}.`
            : `${monthLong(key)} “Avg Call” ${dur(rec)} doesn’t match its log (${dur(avg)}).`,
        resolution: 'Shown as recorded',
      });
    }
    if (rec == null) summary.avgCallSeconds = Math.round(avg);
    if (summary.calls != null && summary.calls !== log.length) {
      warn({ severity: 'medium', issue: `${monthLong(key)}: ${summary.calls} calls recorded, ${log.length} in the log.`, resolution: 'Shown as recorded' });
    }
  }
  for (const key of months) {
    if (!data.yelpCalls[key]) warn({ severity: 'low', issue: `No ${monthLong(key)} call log.`, resolution: 'Recorded average shown' });
  }

  return {
    months: [...new Set([...months, ...Object.keys(data.yelpCalls)])],
    records: `${months.length} summaries · ${calls} calls`,
    columns: [
      { excel: 'Period', field: 'month', transform: '"Oct 1 - Oct 31, 2026" → 2026-10' },
      { excel: 'Ad impressions', field: 'impressions', transform: 'Integer' },
      { excel: 'Ad clicks', field: 'clicks', transform: 'Integer' },
      { excel: 'Avg cost-per-click', field: 'cpc', transform: 'Decimal' },
      { excel: 'Ad spend', field: 'spend', transform: 'Decimal' },
      { excel: 'Leads', field: 'leads', transform: 'Integer' },
      { excel: 'Calls', field: 'calls', transform: 'Integer' },
      { excel: 'Avg Call', field: 'avg_call', transform: '"1min 47sec" → 107 s; the log’s average when blank' },
      { excel: 'Calls Received (log)', field: 'calls[]', transform: 'Date · masked number · duration' },
    ],
  };
}

/* ── SM Insights ─────────────────────────────────────────────────────── */

const PLATFORM_NAMES: [RegExp, string][] = [
  [/^face\s*book$|^fb$/i, 'Facebook'],
  [/^insta(gram)?$/i, 'Instagram'],
  [/^twitter$|^x$|^x \(twitter\)$/i, 'X (Twitter)'],
  [/^linked\s*in$/i, 'LinkedIn'],
  [/^tik\s*tok$/i, 'TikTok'],
  [/^you\s*tube$/i, 'YouTube'],
];
const platformOf = (value: string) => PLATFORM_NAMES.find(([re]) => re.test(value.trim()))?.[1] ?? null;
const platformKey = (name: string) => name.toLowerCase();

function parseSocial(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  const width = Math.max(...rows.map((row) => row.length));
  // Month blocks sit side by side; each starts where row 2 holds the block's month.
  const blocks: { start: number; month: string }[] = [];
  for (let c = 0; c < width; c++) {
    for (let r = 0; r < Math.min(4, rows.length); r++) {
      const cell = rows[r][c + 1];
      if (cell instanceof Date && (lower(rows[r][c]) === '' || /insights/i.test(text(rows[r - 1]?.[c])))) {
        blocks.push({ start: c, month: keyOfDate(cell) });
        break;
      }
    }
  }
  const starts = blocks.map((b) => b.start);
  const blockEnd = (start: number) => starts.find((s) => s > start) ?? width;

  type Bucket = { measure: 'reach' | 'impressions'; posts: SocialPost[] };
  const byMonth = new Map<string, Map<string, Bucket>>();
  const followers = new Map<string, Map<string, number>>(); // month → platform → followers
  const prevFollowers: { platform: string; month: string; value: number; block: string }[] = [];
  // month → platform → the block's summary box: its month, and the month before.
  const summaries = new Map<string, Map<string, { cur: SocialFigures; prev: SocialFigures | null }>>();
  let postCount = 0;
  let misplaced = 0;
  const misplacedPlatforms = new Set<string>();

  for (const block of blocks) {
    const s = block.start;
    const end = blockEnd(s);
    const month: SocialMonthImport = (data.social[block.month] ??= { platforms: [], boosted: [], fbAds: null });

    // Facebook ads box (top right of the block).
    for (let r = 0; r < Math.min(8, rows.length); r++) {
      for (let c = s; c < end; c++) {
        const label = lower(rows[r][c]);
        if (/^amount/.test(label)) {
          month.fbAds ??= { amount: null, currency: /\((\w+)\)/.exec(text(rows[r][c]))?.[1] ?? '', likes: null, costPerLike: null };
          month.fbAds.amount = num(rows[r][c + 1]);
        } else if (label === 'likes' && month.fbAds) month.fbAds.likes = num(rows[r][c + 1]);
        else if (/^cost per like/.test(label) && month.fbAds) month.fbAds.costPerLike = num(rows[r][c + 1]);
      }
    }

    // Platform tables: a header row reading "Social Media | Date of Post | …".
    for (let r = 0; r < rows.length; r++) {
      if (lower(rows[r][s + 1]) !== 'social media' || lower(rows[r][s + 2]) !== 'date of post') continue;
      const cols = headerColumns(rows[r], s, s + 9);
      const dateCol = pick(cols, 'date of post');
      const catCol = pick(cols, 'post category');
      const reachCol = pick(cols, 'reach', 'impressions');
      const measure = cols.has('reach') ? 'reach' : 'impressions';
      const reactCol = pick(cols, 'reactions', 'likes');
      const engCol = pick(cols, 'engagements', 'engagement');
      const platform = platformOf(text(rows[r + 1]?.[s + 1]));
      if (!platform) continue;

      // Followers: the "Page Followers" row just above this table.
      for (let up = r - 1; up >= Math.max(0, r - 6); up--) {
        if (lower(rows[up][s + 1]) !== 'page followers') continue;
        const cur = num(rows[up][s + 3]);
        const prev = num(rows[up][s + 2]);
        if (cur != null) {
          const map = followers.get(block.month) ?? new Map<string, number>();
          map.set(platform, cur);
          followers.set(block.month, map);
        }
        const prevMonth = monthKeyOf(rows[up - 1]?.[s + 2], Number(block.month.slice(0, 4)));
        if (prev != null && prevMonth) prevFollowers.push({ platform, month: prevMonth > block.month ? `${Number(prevMonth.slice(0, 4)) - 1}${prevMonth.slice(4)}` : prevMonth, value: prev, block: block.month });
        break;
      }

      let recordedTotal: number | null = null;
      for (let d = r + 1; d < rows.length; d++) {
        const row = rows[d];
        if (lower(row[catCol]) === 'total') {
          recordedTotal = num(row[engCol]);
          break;
        }
        const hasDate = row[dateCol] instanceof Date;
        if (!hasDate && !text(row[catCol])) break;
        if (lower(row[s + 1]) === 'social media') break;
        const date = hasDate ? (row[dateCol] as Date).toISOString().slice(0, 10) : null;
        const postMonth = date ? date.slice(0, 7) : block.month;
        if (postMonth !== block.month) {
          misplaced++;
          misplacedPlatforms.add(platform);
        }
        const post: SocialPost = {
          platform,
          date,
          category: text(row[catCol]),
          reach: num(row[reachCol]),
          reactions: reactCol >= 0 ? num(row[reactCol]) : null,
          engagements: engCol >= 0 ? num(row[engCol]) : null,
        };
        const monthMap = byMonth.get(postMonth) ?? new Map<string, Bucket>();
        const bucket = monthMap.get(platform) ?? { measure, posts: [] };
        bucket.posts.push(post);
        monthMap.set(platform, bucket);
        byMonth.set(postMonth, monthMap);
        postCount++;
      }

      // The block's summary box (right side): this month's row, then the month before.
      const posts = byMonth.get(block.month)?.get(platform)?.posts ?? [];
      const postEng = posts.reduce((sum, p) => sum + (p.engagements ?? 0), 0);
      for (let rr = 0; rr < rows.length; rr++) {
        if (platformOf(text(rows[rr][s + 9])) !== platform) continue;
        if (monthKeyOf(rows[rr][s + 10], Number(block.month.slice(0, 4))) !== block.month) continue;
        const summaryCols = headerColumns(rows[rr - 1] ?? [], s + 9, s + 16);
        const figures = (row: Cell[] | undefined): SocialFigures | null => {
          if (!row) return null;
          const f = {
            reach: num(row[pick(summaryCols, 'reach', 'impressions')]),
            engagements: num(row[pick(summaryCols, 'engagements', 'engagement')]),
            rate: pct(row[pick(summaryCols, 'erate', 'e rate', 'engagement rate')]),
            followers: num(row[pick(summaryCols, 'followers')]),
          };
          return Object.values(f).some((v) => v != null) ? f : null;
        };
        const cur = figures(rows[rr]);
        // "December" under a January block is the year before.
        const named = monthKeyOf(rows[rr + 1]?.[s + 10], Number(block.month.slice(0, 4)));
        const prevKey = named && named >= block.month ? `${Number(named.slice(0, 4)) - 1}${named.slice(4)}` : named;
        const prev = prevKey ? figures(rows[rr + 1]) : null;
        if (cur) {
          const map = summaries.get(block.month) ?? new Map();
          map.set(platform, { cur, prev });
          summaries.set(block.month, map);
        }
        if (cur?.engagements != null && posts.length && Math.abs(cur.engagements - postEng) > 2) {
          warn({
            severity: 'medium',
            issue: `${platform} ${monthLong(block.month)} engagements: summary ${int(cur.engagements)} vs posts ${int(postEng)}.`,
            resolution: 'Shown: the summary’s figure',
          });
        }
        break;
      }
      if (recordedTotal != null && posts.length && Math.abs(recordedTotal - postEng) > 2 && engCol >= 0) {
        warn({
          severity: 'low',
          issue: `${platform} ${monthLong(block.month)} TOTAL row says ${int(recordedTotal)} engagements; the posts add up to ${int(postEng)}.`,
          resolution: 'Post total used',
        });
      }
    }

    // Boosted posts: "Fb Boost Ad-October-2026", a header, then rows.
    for (let r = 0; r < rows.length; r++) {
      for (let c = s; c < end; c++) {
        const label = text(rows[r][c]);
        if (!/boost ad/i.test(label)) continue;
        const platform = /insta/i.test(label) ? 'Instagram' : /fb|face/i.test(label) ? 'Facebook' : (platformOf(label.split(/[\s-]/)[0]) ?? 'Facebook');
        const cols = headerColumns(rows[r + 1] ?? [], c, c + 6);
        for (let d = r + 2; d < rows.length; d++) {
          const post = text(rows[d][pick(cols, 'type of post', 'post')]);
          if (!post) break;
          month.boosted.push({ platform, post, reach: num(rows[d][pick(cols, 'reach')]), budget: num(rows[d][pick(cols, 'budget')]) });
        }
      }
    }
  }

  // Monthly totals per platform.
  for (const [key, platforms] of byMonth) {
    const month = (data.social[key] ??= { platforms: [], boosted: [], fbAds: null });
    for (const [platform, bucket] of platforms) {
      const reach = bucket.posts.reduce((s, p) => s + (p.reach ?? 0), 0);
      const total = (f: 'engagements' | 'reactions') =>
        bucket.posts.some((p) => p[f] != null) ? bucket.posts.reduce((s, p) => s + (p[f] ?? 0), 0) : null;
      const engagements = total('engagements');
      const reactions = total('reactions');
      // The month's summary box, where there is one, is what the client saw.
      const box = summaries.get(key)?.get(platform);
      const shownReach = box?.cur.reach ?? reach;
      const shownEng = box?.cur.engagements ?? engagements;
      month.platforms.push({
        platform,
        measure: bucket.measure,
        followers: box?.cur.followers ?? followers.get(key)?.get(platform) ?? null,
        posts: bucket.posts,
        reach: shownReach,
        engagements: shownEng,
        reactions,
        rate: box?.cur.rate ?? (shownReach && shownEng != null ? Number(((shownEng / shownReach) * 100).toFixed(2)) : null),
        prev: box?.prev ?? null,
      });
    }
  }
  // Platforms with followers but no posts that month still get a row.
  for (const [key, map] of followers) {
    const month = (data.social[key] ??= { platforms: [], boosted: [], fbAds: null });
    for (const [platform, value] of map) {
      if (!month.platforms.some((p) => p.platform === platform)) {
        month.platforms.push({ platform, measure: 'reach', followers: value, posts: [], reach: 0, engagements: null, reactions: null, rate: null });
      }
    }
  }
  const order = ['Facebook', 'Instagram', 'X (Twitter)', 'LinkedIn', 'TikTok', 'YouTube'];
  for (const month of Object.values(data.social)) {
    month.platforms.sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
  }

  // Follower counts that disagree between blocks.
  for (const entry of prevFollowers) {
    const own = followers.get(entry.month)?.get(entry.platform);
    if (own != null && own !== entry.value) {
      warn({
        severity: 'medium',
        issue: `${entry.platform} ${monthLong(entry.month)} followers differ between blocks (${int(own)} vs ${int(entry.value)}).`,
        resolution: 'Shown as each block records it',
      });
    }
  }
  // Fill a month's followers from the next block's "previous month" column.
  for (const entry of prevFollowers) {
    const month = data.social[entry.month];
    const row = month?.platforms.find((p) => platformKey(p.platform) === platformKey(entry.platform));
    if (row && row.followers == null) row.followers = entry.value;
  }

  // Facebook ads figures copied unchanged from one month to the next.
  const adMonths = Object.keys(data.social).sort();
  for (let i = 1; i < adMonths.length; i++) {
    const a = data.social[adMonths[i - 1]].fbAds;
    const b = data.social[adMonths[i]].fbAds;
    if (a && b && a.amount != null && a.amount === b.amount && a.likes === b.likes) {
      warn({
        severity: 'low',
        issue: `Facebook ads figures are identical for ${monthLong(adMonths[i - 1])} and ${monthLong(adMonths[i])}${b.currency ? `, and in ${b.currency}` : ''}.`,
        resolution: 'Check the sheet; shown as recorded',
      });
    }
  }
  if (misplaced) {
    warn({
      severity: 'low',
      issue: `${misplaced} ${[...misplacedPlatforms].join('/')} post${misplaced === 1 ? '' : 's'} sit in another month’s block.`,
      resolution: 'Counted in the month they were posted',
    });
  }

  const platformCount = new Set(Object.values(data.social).flatMap((m) => m.platforms.map((p) => p.platform))).size;
  return {
    months: Object.keys(data.social).filter((key) => data.social[key].platforms.length || data.social[key].boosted.length),
    records: `${postCount} posts · ${platformCount} platforms`,
    columns: [
      { excel: 'Social Media', field: 'platform', transform: '“FaceBook” → Facebook, “Twitter” → X' },
      { excel: 'Date of Post', field: 'post.date', transform: 'Date; month taken from the post' },
      { excel: 'Post Category', field: 'post.category', transform: 'Text' },
      { excel: 'Reach / Impressions', field: 'post.reach', transform: 'Integer' },
      { excel: 'Reactions / Likes', field: 'post.reactions', transform: 'Integer' },
      { excel: 'Engagements', field: 'post.engagements', transform: 'Integer' },
      { excel: 'Summary box', field: 'reach · engagements · E.Rate · followers', transform: 'The month’s figures, as recorded' },
      { excel: 'Page Followers', field: 'followers', transform: 'Integer' },
      { excel: 'Boost Ad tables', field: 'boosted[]', transform: 'Post · reach · budget' },
    ],
  };
}

/* ── SERP ────────────────────────────────────────────────────────────── */

/** "Birmingham,Mi" → "Birmingham, MI" */
function placeName(raw: string) {
  const s = raw.replace(/^keywords?\s*-\s*/i, '').replace(/\s+/g, ' ').trim();
  const match = /^(.*?)[,\s]+(mi|michigan)$/i.exec(s);
  return match ? `${match[1].trim()}, MI` : s;
}

/** Scan dates "12/8/2026", "9/9/2026"… read day-first unless only month-first runs in order. */
function scanDates(labels: string[]): string[] {
  const parts = labels.map((label) => /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(label));
  const build = (dayFirst: boolean) =>
    parts.map((p) => (p ? `${p[3]}-${pad(Number(dayFirst ? p[2] : p[1]))}-${pad(Number(dayFirst ? p[1] : p[2]))}` : ''));
  const valid = (list: string[]) => list.every((d) => !d || Number(d.slice(5, 7)) <= 12);
  const ordered = (list: string[]) => list.filter(Boolean).every((d, i, all) => i === 0 || d >= all[i - 1]);
  const dm = build(true);
  const md = build(false);
  if (valid(dm) && ordered(dm)) return dm;
  if (valid(md) && ordered(md)) return md;
  return valid(dm) ? dm : md;
}

function parseSerp(sheet: Sheet, data: WorkbookData, warn: (w: Omit<ImportWarning, 'sheet'>) => void) {
  const rows = sheet.rows;
  let scans: string[] = [];
  let scanCols: number[] = [];
  const out: SerpRowImport[] = [];
  let fixed = 0;
  let group = '';
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (lower(row[0]) === 's.no' && /keyword/i.test(text(row[1]))) {
      group = placeName(text(row[1]));
      const labelled = row.map((c, i) => ({ i, t: text(c) })).filter((x) => x.i >= 2 && /\d{1,2}\/\d{1,2}\/\d{4}/.test(x.t));
      if (labelled.length && !scans.length) {
        scanCols = labelled.map((x) => x.i);
        scans = scanDates(labelled.map((x) => x.t));
      }
      continue;
    }
    if (typeof row[0] !== 'number' || !text(row[1]) || !scanCols.length) continue;
    const full = text(row[1]);
    const at = full.toLowerCase().lastIndexOf(' in ');
    const keyword = at > 0 ? full.slice(0, at).trim() : full;
    const location = at > 0 ? placeName(full.slice(at + 4)) : group;
    const positions = scanCols.map((c) => {
      const cell = row[c];
      if (typeof cell === 'string') {
        const odd = /^(\d+)\.{2,}(\d+)$/.exec(cell.trim());
        if (odd) {
          fixed++;
          return Number(`${odd[1]}.${odd[2]}`);
        }
      }
      return num(cell);
    });
    out.push({ location, keyword: keyword.charAt(0).toUpperCase() + keyword.slice(1), positions });
  }
  if (!out.length) return { months: [], records: '', columns: [] };
  data.serp = { scans, rows: out };
  warn({ severity: 'low', issue: 'Position notation (1.3, 2.5…) is unconfirmed.', resolution: 'Shown as recorded; “Top 3/10” not used' });
  if (scans.length) warn({ severity: 'low', issue: 'Scan dates are written day/month.', resolution: `Read as ${scans.map(shortScan).join(', ')}` });
  if (fixed) warn({ severity: 'low', issue: `${fixed} position${fixed === 1 ? '' : 's'} written like “1..3”.`, resolution: 'Read as 1.3' });
  const locations = new Set(out.map((row) => row.location)).size;
  return {
    months: [...new Set(scans.map((d) => d.slice(0, 7)))],
    records: `${out.length} keywords · ${locations} locations`,
    periodsLabel: scans.length ? `${scans.length} scans: ${scans.map(shortScan).join(' → ')}` : '',
    columns: [
      { excel: 'Keywords - <City>', field: 'location', transform: 'Group heading; the keyword’s own “in <City>” wins' },
      { excel: 'Keyword', field: 'keyword', transform: '“… in Birmingham,Mi” → keyword + location' },
      { excel: '<date> Position', field: 'positions[scan]', transform: 'Decimal as recorded; “1..3” → 1.3' },
    ],
  };
}

const shortScan = (iso: string) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '?';

/* ── AI SERP ─────────────────────────────────────────────────────────── */

function parseAiSerp(sheet: Sheet, data: WorkbookData) {
  const rows = sheet.rows;
  const out: AiSerpRowImport[] = [];
  let date: string | null = null;
  let group = '';
  let platformCols: Record<'chatgpt' | 'perplexity' | 'gemini', number> = { chatgpt: 2, perplexity: 3, gemini: 4 };
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (lower(row[0]) === 's.no' && /keyword/i.test(text(row[1]))) {
      group = placeName(text(row[1]));
      if (!date && row[2] instanceof Date) date = row[2].toISOString().slice(0, 10);
      const names = rows[r + 1] ?? [];
      const found = { chatgpt: -1, perplexity: -1, gemini: -1 };
      names.forEach((c, i) => {
        const t = lower(c);
        if (t.startsWith('chatgpt')) found.chatgpt = i;
        else if (t.startsWith('perplex')) found.perplexity = i;
        else if (t.startsWith('gemini')) found.gemini = i;
      });
      if (found.chatgpt >= 0) platformCols = found;
      continue;
    }
    if (typeof row[0] !== 'number' || !text(row[1])) continue;
    out.push({
      location: group,
      question: text(row[1]),
      chatgpt: num(row[platformCols.chatgpt]),
      perplexity: num(row[platformCols.perplexity]),
      gemini: num(row[platformCols.gemini]),
    });
  }
  if (!out.length) return null;
  data.aiSerp = { date, rows: out };
  return { questions: out.length };
}

/* ── Workbook ────────────────────────────────────────────────────────── */

function sectionOf(name: string): SectionKey | null {
  const n = name.toLowerCase();
  if (/ai\s*serp/.test(n)) return 'aiSerp';
  if (/ai\s*visib/.test(n)) return 'aiVisibility';
  if (/yelp/.test(n)) return 'yelp';
  if (/gmb|business profile|my business/.test(n)) return 'gbp';
  if (/analy|\bga4?\b/.test(n)) return 'analytics';
  if (/google ads|adwords|\bppc\b/.test(n)) return 'ads';
  if (/\bsm\b|social/.test(n)) return 'social';
  if (/serp|rank/.test(n)) return 'serp';
  return null;
}

/** Days between an ISO date and the first day of a month key. */
const ageDays = (iso: string, monthKey: string) =>
  (Date.parse(`${monthKey}-01T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000;

export function parseWorkbook(sheets: Sheet[]): ParsedWorkbook {
  const data = emptyWorkbookData();
  const warnings: ImportWarning[] = [];
  const mappings: SheetMapping[] = [];
  const names = new Set<string>();

  for (const sheet of sheets) {
    const section = sectionOf(sheet.name);
    const before = warnings.length;
    const warn = (w: Omit<ImportWarning, 'sheet'>) => warnings.push({ ...w, sheet: sheet.name });
    const base = { sheet: sheet.name, hidden: sheet.hidden, section, columns: [] as ColumnMap[] };
    const hasCells = sheet.rows.some((row) => row.some((c) => c != null));

    if (!section) {
      mappings.push({ ...base, periods: '—', records: '', status: 'unrecognised', warnings: 0 });
      continue;
    }
    if (section === 'aiVisibility') {
      const cells = sheet.rows.some((row) => row.some((c) => c != null));
      mappings.push({
        ...base,
        periods: sheet.images ? `${sheet.images} screenshot${sheet.images === 1 ? '' : 's'}` : '—',
        records: cells ? 'Cells present' : 'No cell data',
        status: 'not-importable',
        warnings: 0,
      });
      continue;
    }
    if (section === 'aiSerp') {
      const result = parseAiSerp(sheet, data);
      mappings.push({
        ...base,
        periods: data.aiSerp?.date ? `${shortScan(data.aiSerp.date)}, ${data.aiSerp.date.slice(0, 4)}` : '—',
        records: result ? `${result.questions} questions × 3 platforms` : '',
        status: result ? 'mapped' : hasCells ? 'unrecognised' : 'empty',
        warnings: 0,
        columns: [
          { excel: 'Keywords - <City>', field: 'location', transform: 'Group heading' },
          { excel: 'Question', field: 'question', transform: 'Text' },
          { excel: 'ChatGPT · Perplexity · Gemini', field: 'position[platform]', transform: '“NA” → not listed' },
        ],
      });
      continue;
    }

    const parsers = { gbp: parseGbp, analytics: parseAnalytics, ads: parseAds, yelp: parseYelp, social: parseSocial, serp: parseSerp };
    const result = parsers[section](sheet, data, warn) as { months: string[]; records: string; columns: ColumnMap[]; periodsLabel?: string };
    mappings.push({
      ...base,
      columns: result.columns,
      periods: result.periodsLabel || periodsText(result.months),
      records: result.records,
      status: result.months.length || (section === 'serp' && data.serp) ? 'mapped' : hasCells ? 'unrecognised' : 'empty',
      warnings: warnings.length - before,
    });

    if (section === 'gbp') for (const m of Object.values(data.gbp)) for (const l of m.locations) if (l.name) names.add(l.name);
    if (section === 'social') {
      const title = text(sheet.rows[0]?.find((c) => c != null));
      const named = /insights\s*-\s*(.+)$/i.exec(title)?.[1];
      if (named) names.add(named.trim());
    }
  }

  const months = [
    ...new Set([
      ...Object.keys(data.gbp),
      ...Object.keys(data.analytics),
      ...Object.keys(data.ads),
      ...Object.keys(data.yelp),
      ...Object.keys(data.social).filter((k) => data.social[k].platforms.length),
    ]),
  ].sort();

  // AI SERP answers far older than the workbook's own months are stale.
  if (data.aiSerp?.date && months.length) {
    const age = ageDays(data.aiSerp.date, months[months.length - 1]);
    if (age > 180) {
      const sheet = mappings.find((m) => m.section === 'aiSerp');
      warnings.push({
        severity: 'high',
        sheet: sheet?.sheet ?? 'AI SERP',
        issue: `Data dated ${shortScan(data.aiSerp.date)}, ${data.aiSerp.date.slice(0, 4)} (${Math.round(age / 30.4)} months old).`,
        resolution: 'Excluded from the report',
      });
      if (sheet) {
        sheet.status = 'stale';
        sheet.warnings += 1;
      }
    }
  }

  const order: Severity[] = ['high', 'medium', 'low'];
  warnings.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return { data, sheets: mappings, warnings, months, names: [...names] };
}

/** Whether an AI SERP import is too old to report. */
export function aiSerpStale(aiSerp: AiSerpImport | null, monthKey: string) {
  return !aiSerp?.date || ageDays(aiSerp.date, monthKey) > 180;
}

/* ── Yelp Ads and Business Profile figures as a plain table ──────────── */

/**
 * The sections no API feeds. Their figures can also be typed in or imported
 * as a plain table (CSV or Excel) on Data Import, one row per month (Yelp)
 * or per location and month (Business Profile).
 */
export type FigureSection = 'yelp' | 'gbp';

export type FigureTable<T> = {
  months: Record<string, T>;
  /** Rows that could not be read or were left out, in plain words. */
  notes: string[];
};

const YELP_FIELDS = {
  impressions: ['ad impressions', 'impressions'],
  clicks: ['ad clicks', 'clicks'],
  cpc: ['avg cost-per-click', 'avg cost per click', 'avg cpc', 'cost per click', 'cpc'],
  spend: ['ad spend', 'spend', 'cost'],
  leads: ['leads'],
  calls: ['calls', 'phone calls'],
  avgCall: ['avg call', 'avg call length', 'avg call duration', 'average call length', 'average call duration'],
};

const GBP_FIELDS = {
  store: ['store code', 'store'],
  name: ['business name', 'location name', 'name', 'location'],
  address: ['address'],
  calls: ['phone calls', 'calls'],
  visits: ['website visits', 'website clicks', 'visits'],
};

/** A header cell as a field name: "Avg. CPC ($)" → "avg cpc". */
const headerName = (cell: Cell | undefined) =>
  lower(cell)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.:$*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const monthKey = (year: string | number, month: number) => (month >= 1 && month <= 12 ? `${year}-${pad(month)}` : null);

/**
 * A Month cell → "2026-10". Reads "Oct 2026", "October 2026", "2026-10",
 * "2026-10-01", "10/2026" and real dates, plus what Excel writes back when it
 * has turned a month into a date and the file is saved as CSV again: "Oct-26",
 * "10/1/2026" or "1/10/2026" (the day is the 1st, so the other number is the
 * month).
 */
export function tableMonth(cell: Cell | undefined): string | null {
  const s = text(cell);
  const iso = /^(20\d\d)-(\d{1,2})(?:-\d{1,2})?$/.exec(s);
  if (iso) return monthKey(iso[1], Number(iso[2]));
  const slash = /^(\d{1,2})\/(20\d\d)$/.exec(s);
  if (slash) return monthKey(slash[2], Number(slash[1]));
  const dated = /^(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)$/.exec(s);
  if (dated) {
    const [a, b] = [Number(dated[1]), Number(dated[2])];
    return monthKey(dated[3], a > 12 ? b : b > 12 ? a : b === 1 ? a : a === 1 ? b : a);
  }
  const short = /^([a-z]{3,9})[-\s](\d{2})$/i.exec(s);
  if (short) return monthKeyOf(`${short[1]} 20${short[2]}`);
  return monthKeyOf(cell);
}

/** A call length as seconds: "1:47", "1m 47s", "107", or an Excel time. */
function callSeconds(cell: Cell | undefined): number | null {
  if (cell instanceof Date) return cell.getUTCHours() * 3600 + cell.getUTCMinutes() * 60 + cell.getUTCSeconds();
  if (typeof cell === 'number') return cell > 0 && cell < 1 ? Math.round(cell * 86_400) : cell;
  const s = text(cell);
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  return seconds(cell);
}

/** The header row: a Month (or Period) column and at least one of `fields`. */
function findHeader<F extends string>(rows: Cell[][], fields: Record<F, string[]>) {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const names = rows[r].map(headerName);
    const monthCol = names.findIndex((n) => n === 'month' || n === 'period' || n === 'date');
    if (monthCol < 0) continue;
    const cols: Partial<Record<F, number>> = {};
    const used = new Set([monthCol]);
    for (const field of Object.keys(fields) as F[]) {
      const c = fields[field].map((alias) => names.indexOf(alias)).find((i) => i >= 0 && !used.has(i));
      if (c != null) {
        cols[field] = c;
        used.add(c);
      }
    }
    if (Object.keys(cols).length) return { row: r, monthCol, cols };
  }
  return null;
}

/**
 * Walks a table's data rows: stops at the first blank row after data (what
 * follows is something else, such as a call log), skips "Total" rows, and
 * notes rows whose month cannot be read.
 */
function eachRow(rows: Cell[][], head: { row: number; monthCol: number }, notes: string[], visit: (row: Cell[], key: string, line: number) => void) {
  let started = false;
  for (let r = head.row + 1; r < rows.length; r++) {
    const row = rows[r];
    const label = text(row[head.monthCol]);
    if (!row.some((c) => text(c))) {
      if (started) break;
      continue;
    }
    if (!label || /^total/i.test(label)) continue;
    const key = tableMonth(row[head.monthCol]);
    if (!key) {
      notes.push(`Row ${r + 1}: “${label}” is not a month. Write it as Oct 2026 or 2026-10.`);
      continue;
    }
    started = true;
    visit(row, key, r + 1);
  }
}

function figure(cell: Cell | undefined, what: string, line: number, notes: string[]): number | null {
  const value = num(cell);
  if (value == null) {
    if (text(cell) && !/^(-|n\/?a)$/i.test(text(cell))) notes.push(`Row ${line}: ${what} “${text(cell)}” is not a number and was left blank.`);
    return null;
  }
  if (value < 0) {
    notes.push(`Row ${line}: ${what} is below zero and was left blank.`);
    return null;
  }
  return value;
}

function readYelpTable(rows: Cell[][]): FigureTable<YelpMonth> | null {
  const head = findHeader(rows, YELP_FIELDS);
  if (!head) return null;
  const months: Record<string, YelpMonth> = {};
  const notes: string[] = [];
  let blank = 0;
  eachRow(rows, head, notes, (row, key, line) => {
    const at = (field: keyof typeof YELP_FIELDS) => (head.cols[field] == null ? null : row[head.cols[field]!]);
    const call = at('avgCall') == null ? null : callSeconds(at('avgCall'));
    if (text(at('avgCall')) && call == null) notes.push(`Row ${line}: average call “${text(at('avgCall'))}” is not a length; write it as 1:47.`);
    const value: YelpMonth = {
      impressions: figure(at('impressions'), 'impressions', line, notes),
      clicks: figure(at('clicks'), 'clicks', line, notes),
      cpc: figure(at('cpc'), 'cost per click', line, notes),
      spend: figure(at('spend'), 'spend', line, notes),
      leads: figure(at('leads'), 'leads', line, notes),
      calls: figure(at('calls'), 'calls', line, notes),
      avgCallSeconds: call,
      recordedAvgCallSeconds: call,
    };
    if (Object.values(value).every((v) => v == null)) {
      blank++;
      return;
    }
    if (months[key]) notes.push(`${monthLong(key)} ${key.slice(0, 4)} appears twice; row ${line} was used.`);
    months[key] = value;
  });
  if (blank) notes.push(`${blank} month${blank === 1 ? '' : 's'} had no figures and ${blank === 1 ? 'was' : 'were'} left out.`);
  return { months, notes };
}

function readGbpTable(rows: Cell[][], listing: string): FigureTable<GbpMonth> | null {
  const head = findHeader(rows, GBP_FIELDS);
  if (!head || (head.cols.calls == null && head.cols.visits == null)) return null;
  const months: Record<string, GbpMonth> = {};
  const notes: string[] = [];
  let blank = 0;
  eachRow(rows, head, notes, (row, key, line) => {
    const at = (field: keyof typeof GBP_FIELDS) => (head.cols[field] == null ? null : row[head.cols[field]!]);
    const calls = figure(at('calls'), 'phone calls', line, notes);
    const visits = figure(at('visits'), 'website visits', line, notes);
    if (calls == null && visits == null) {
      blank++;
      return;
    }
    const store = text(at('store'));
    const name = text(at('name')) || (store ? '' : listing);
    const locations = (months[key] ??= { locations: [] }).locations;
    const same = locations.findIndex((l) => l.store === store && l.name === name);
    const location: GbpLocation = { store, name, address: text(at('address')), calls, visits };
    if (same >= 0) {
      notes.push(`${name || store} appears twice in ${monthLong(key)} ${key.slice(0, 4)}; row ${line} was used.`);
      locations[same] = location;
    } else locations.push(location);
  });
  if (blank) notes.push(`${blank} row${blank === 1 ? '' : 's'} had no calls or visits and ${blank === 1 ? 'was' : 'were'} left out.`);
  return { months, notes };
}

/**
 * Yelp Ads or Business Profile figures from an uploaded file's sheets: a
 * plain table with a Month column, read from the first sheet that has one.
 * The monthly workbook itself is read by its own tab parser instead.
 * `listing` names a Business Profile row that has no store code or name.
 */
export function readFigureTable(section: 'yelp', sheets: Sheet[], listing: string): FigureTable<YelpMonth> | null;
export function readFigureTable(section: 'gbp', sheets: Sheet[], listing: string): FigureTable<GbpMonth> | null;
export function readFigureTable(section: FigureSection, sheets: Sheet[], listing: string): FigureTable<YelpMonth> | FigureTable<GbpMonth> | null {
  const fromWorkbook = parseWorkbook(sheets).data[section];
  if (Object.keys(fromWorkbook).length) {
    const tab = sheets.find((sheet) => sectionOf(sheet.name) === section)?.name;
    return { months: fromWorkbook, notes: [`Read from the workbook’s “${tab ?? SECTION_LABEL[section]}” tab.`] } as FigureTable<YelpMonth> | FigureTable<GbpMonth>;
  }
  for (const sheet of sheets.filter((s) => !s.hidden)) {
    const table = section === 'yelp' ? readYelpTable(sheet.rows) : readGbpTable(sheet.rows, listing);
    if (table && Object.keys(table.months).length) return table;
  }
  // Nothing read: the first table found (its notes say why), else nothing.
  for (const sheet of sheets.filter((s) => !s.hidden)) {
    const table = section === 'yelp' ? readYelpTable(sheet.rows) : readGbpTable(sheet.rows, listing);
    if (table) return table;
  }
  return null;
}
