/**
 * The email a client receives with their report, written the way an account
 * manager writes it: a short overview per channel — SEO / organic, Google My
 * Business, Google Ads, Yelp Ads, SERP, AI search, social media — then the PDF
 * attached. Yelp, Business Profile, X / LinkedIn and the city rankings come
 * from the client's imported monthly workbook.
 *
 * Every sentence is built from the same OverviewData as the report, so the
 * email can never disagree with it. A channel with no data for this client is
 * left out of the email (and listed in `skipped` for the Reports screen),
 * never filled with a placeholder figure.
 */
import type { OverviewData } from './data';
import { renderEmail, type EmailDraft, type EmailSection } from './email-render';
import { cityRankingGroups, cityRankingSummary, costPerLead, gbpSum, OFF_META, platformBefore } from './imported-metrics';
import { formatValue } from './metrics';
import { campaignMonth, channelMonth, OTHER_CHANNELS, type ChannelMonth } from './sheets';
import type { SocialFigures, SocialPlatform } from './workbook';
import type { SocialPost } from '@/lib/providers/meta';

export type { EmailDraft } from './email-render';

const int = (value: number) => formatValue(value, 'int');
const money = (value: number) => formatValue(value, 'money2');
const pos = (value: number) => formatValue(value, 'pos');
/** 54.5%, 47.74%: up to two decimals, no trailing zeros. */
const pct = (value: number) => `${Number(value.toFixed(2))}%`;
const plural = (count: number, one: string, many = `${one}s`) => `${int(count)} ${count === 1 ? one : many}`;

/** "a", "a and b", "a, b, and c" */
function list(items: string[]) {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** "up from 410", "down from 560", "level with 410" */
function versus(now: number, before: number, show: (value: number) => string) {
  if (now > before) return `up from ${show(before)}`;
  if (now < before) return `down from ${show(before)}`;
  return `level with ${show(before)}`;
}

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The channel table's rows, as a sentence names them. */
const CHANNEL_WORDS: Record<string, string> = {
  'Organic Search': 'organic',
  Direct: 'direct',
  Social: 'social',
  'Paid Traffic': 'paid',
  'AI Assistant': 'AI assistant',
};

/* ── SEO / organic (the workbook's Google Analysis tab, or GA4) ──────── */

function seoSection(data: OverviewData, prevName: string): EmailSection | null {
  const { period, gaSource } = data;
  if (!gaSource) return null;
  // The same table as the report's channel section: a month the workbook
  // covers reads as the workbook has it, other months as GA4 has them.
  const cur = channelMonth(data.traffic, data.imported, period.month, gaSource);
  if (!cur || cur.total.users == null || cur.total.sessions == null) return null;
  const prev = channelMonth(data.traffic, data.imported, period.compare, gaSource);
  const row = (table: ChannelMonth | null, name: string) => table?.rows.find((r) => r.channel === name) ?? null;
  const bullets: string[] = [];

  const channels = cur.rows
    .filter((r) => (r.sessions ?? 0) > 0 && r.channel !== OTHER_CHANNELS)
    .sort((x, y) => (y.sessions ?? 0) - (x.sessions ?? 0))
    .slice(0, 3)
    .map((r) => CHANNEL_WORDS[r.channel] ?? r.channel.toLowerCase());
  let traffic1 = `Website traffic recorded ${plural(cur.total.users, 'user')} and ${plural(cur.total.sessions, 'session')}`;
  if (channels.length > 1) traffic1 += ` across ${list(channels)} channels`;
  else if (channels.length === 1) traffic1 += `, mostly ${channels[0]} traffic`;
  if (prev?.total.users != null) traffic1 += `, ${versus(cur.total.users, prev.total.users, int)} users in ${prevName}`;
  bullets.push(`${traffic1}.`);

  const rate = cur.total.engagementRate;
  const prevRate = prev?.total.engagementRate ?? null;
  if (rate != null) {
    let line =
      prevRate == null
        ? `Engagement rate was ${pct(rate)}`
        : rate > prevRate
          ? `Engagement rate improved to ${pct(rate)}, up from ${pct(prevRate)} in ${prevName}`
          : rate < prevRate
            ? `Engagement rate fell to ${pct(rate)}, from ${pct(prevRate)} in ${prevName}`
            : `Engagement rate held at ${pct(rate)}, as in ${prevName}`;
    const social = row(cur, 'Social')?.sessions ?? 0;
    const prevSocial = prev ? (row(prev, 'Social')?.sessions ?? 0) : null;
    if (social > 0 || (prevSocial ?? 0) > 0) {
      line +=
        prevSocial == null
          ? `, with social traffic at ${plural(social, 'session')}`
          : social > prevSocial
            ? `, with social traffic rising to ${plural(social, 'session')} (from ${int(prevSocial)})`
            : social < prevSocial
              ? `, with social traffic at ${plural(social, 'session')} (from ${int(prevSocial)})`
              : `, with social traffic steady at ${plural(social, 'session')}`;
    }
    bullets.push(`${line}.`);
  }

  const organic = row(cur, 'Organic Search')?.sessions ?? 0;
  const prevOrganic = prev ? (row(prev, 'Organic Search')?.sessions ?? 0) : null;
  if (organic > 0 || (prevOrganic ?? 0) > 0) {
    bullets.push(
      `Organic search brought ${plural(organic, 'session')}${prevOrganic == null ? '' : `, ${versus(organic, prevOrganic, int)} in ${prevName}`}.`,
    );
  }

  return { title: 'SEO / Organic Performance', bullets };
}

/* ── Google Ads ──────────────────────────────────────────────────────── */

function adsSection(data: OverviewData, prevName: string): EmailSection | null {
  const { ads, imported, period } = data;
  // One source for both months: the workbook's tab when it covers the month, else Google Ads live.
  const source = data.adsSource;
  if (!source) return null;
  const cur = campaignMonth(ads, imported, period.month, source);
  if (!cur) return null;
  const prev = campaignMonth(ads, imported, period.compare, source)?.total ?? null;
  const t = cur.total;
  const clicks = t.clicks ?? 0;
  const impressions = t.impressions ?? 0;
  if (impressions === 0 && clicks === 0) {
    return { title: 'Google Ads', bullets: [`Google Ads campaigns had no impressions in ${period.month.label}.`] };
  }
  // The workbook's total CTR and avg. cost average the campaigns' own; say so.
  const workbook = source === 'workbook';
  const ctr = t.ctr == null ? '' : workbook ? ` (an average click-through rate of ${pct(t.ctr)} across campaigns)` : ` (${pct(t.ctr)} click-through rate)`;
  const bullets = [
    `Google Ads delivered ${plural(clicks, 'click')} from ${plural(impressions, 'impression')}${ctr}${
      prev?.clicks != null ? `, ${versus(clicks, prev.clicks, int)} clicks in ${prevName}` : ''
    }.`,
  ];
  if ((t.cost ?? 0) > 0) {
    const avg = t.avgCost == null ? '' : workbook ? `, at an average cost of ${money(t.avgCost)} across campaigns` : `, at an average of ${money(t.avgCost)} per click`;
    bullets.push(`Spend was ${money(t.cost!)}${avg}.`);
  }
  const conv = t.conversions ?? 0;
  const conversions = formatValue(conv, 'dec');
  if (conv > 0) {
    bullets.push(
      `The campaigns generated ${conversions} ${conv === 1 ? 'conversion' : 'conversions'}${t.cost ? ` at ${money(t.cost / conv)} per conversion` : ''}${
        prev?.conversions != null ? ` (${prevName}: ${formatValue(prev.conversions, 'dec')})` : ''
      }.`,
    );
  } else if (prev?.conversions) {
    bullets.push(`No conversions were recorded this month, against ${formatValue(prev.conversions, 'dec')} in ${prevName}.`);
  }
  if (t.calls) {
    bullets.push(`The ads brought ${plural(t.calls, 'phone call')}${prev?.calls != null ? ` (${prevName}: ${int(prev.calls)})` : ''}.`);
  }
  return { title: 'Google Ads', bullets };
}

/* ── SERP (SERP Agent or Search Console) ─────────────────────────────── */

/** "3 of 12 tracked keywords rank in the top 3, and 7 in the top 10." */
function topLine(top3: number, top10: number, of: string) {
  if (top10 === 0) return 'No keyword ranks in the top 10 yet.';
  if (top3 === 0) return `${int(top10)}${of} ${top10 === 1 ? 'keyword ranks' : 'keywords rank'} in the top 10.`;
  return `${int(top3)}${of} ${top3 === 1 ? 'keyword ranks' : 'keywords rank'} in the top 3, and ${int(top10)} in the top 10.`;
}

function serpSection(data: OverviewData): EmailSection | null {
  const p = data.positions;
  if (p.status !== 'live' || p.value == null) {
    const city = cityBullets(data);
    return city.length ? { title: 'SERP Performance', bullets: city } : null;
  }
  const bullets: string[] = [];

  if (p.source === 'SERP Agent' && p.summary) {
    const s = p.summary;
    const average =
      p.prev == null
        ? `was ${pos(p.value)}`
        : p.value < p.prev
          ? `improved to ${pos(p.value)} (previous check: ${pos(p.prev)})`
          : p.value > p.prev
            ? `moved to ${pos(p.value)} (previous check: ${pos(p.prev)})`
            : `held at ${pos(p.value)}`;
    bullets.push(
      `Across ${plural(s.ranking, 'ranking keyword')}, the average Google position ${average}${p.at ? `, as of ${shortDay(p.at)}` : ''}.`,
    );
    bullets.push(topLine(s.top3, s.top10, ` of ${int(s.tracked)} tracked`));
    if (s.declined === 0 && s.lost === 0) {
      bullets.push(
        s.improved > 0
          ? `${plural(s.improved, 'keyword')} moved up, with no keyword dropping.`
          : 'Rankings held steady, with no keyword dropping.',
      );
    } else {
      bullets.push(
        `${plural(s.improved, 'keyword')} moved up and ${int(s.declined)} moved down${s.lost ? `; ${int(s.lost)} no longer ${s.lost === 1 ? 'ranks' : 'rank'}` : ''}.`,
      );
    }
    const best = p.rows
      .filter((row) => row.position != null)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .slice(0, 3)
      .map((row) => `“${row.keyword}” (#${row.position})`);
    if (best.length) bullets.push(`Strongest keywords: ${list(best)}.`);
  } else {
    bullets.push(
      `Search Console shows an average Google position of ${pos(p.value)}${
        p.prev == null
          ? ''
          : p.value < p.prev
            ? `, improved from ${pos(p.prev)} in the previous period`
            : p.value > p.prev
              ? `, compared with ${pos(p.prev)} in the previous period`
              : `, level with the previous period`
      }.`,
    );
    if (p.top3 != null && p.top10 != null) bullets.push(topLine(p.top3, p.top10, ''));
  }
  bullets.push(...cityBullets(data));
  return { title: 'SERP Performance', bullets };
}

/** The imported city keyword scans: movement, average, strongest cities. */
function cityBullets(data: OverviewData): string[] {
  const serp = data.imported.serp;
  const s = serp ? cityRankingSummary(serp, data.period) : null;
  if (!serp || !s) return [];
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const p1 = (v: number) => `${v.toFixed(1)} (page ${Math.ceil(Math.round(v) / 10) || 1})`;
  const page1 = serp.rows.filter((r) => r.positions[s.latest] != null && r.positions[s.latest]! <= 10).length;
  const out: string[] = [];
  const moved = s.prev >= 0 ? `: ${plural(s.improved, 'keyword')} improved, ${int(s.declined)} declined and ${int(s.unchanged)} held` : '';
  out.push(`Local rankings were checked for ${plural(s.tracked, 'keyword')} across ${int(s.locations)} cities on ${day(serp.scans[s.latest])}${moved}.`);
  if (s.average != null) {
    out.push(
      s.prevAverage != null
        ? `The average Google position ${s.average < s.prevAverage ? 'improved' : s.average > s.prevAverage ? 'slipped' : 'held'} ${
            s.average === s.prevAverage ? `at ${p1(s.average)}` : `from ${p1(s.prevAverage)} to ${p1(s.average)}`
          } (1 is the first result, 10 results a page), with ${plural(page1, 'keyword')} on page 1.`
        : `The average Google position is ${p1(s.average)} (1 is the first result, 10 results a page), with ${plural(page1, 'keyword')} on page 1.`,
    );
  }
  const { cities } = cityRankingGroups(serp, s.latest, s.prev);
  const best = cities.filter((c) => c.now != null).slice(0, 3);
  if (best.length) out.push(`Strongest cities: ${list(best.map((c) => `${c.name.replace(/, MI$/, '')} (${p1(c.now!)})`))}.`);
  return out;
}

/* ── Google My Business (imported) ───────────────────────────────────── */

function gbpSection(data: OverviewData, prevName: string): EmailSection | null {
  const { gbp } = data.imported;
  const cur = gbp[data.period.month.key];
  if (!cur) return null;
  const prev = gbp[data.period.compare.key];
  const calls = gbpSum(cur, 'calls');
  const visits = gbpSum(cur, 'visits');
  if (calls == null && visits == null) return null;
  const where = cur.locations.length > 1 ? ` across ${int(cur.locations.length)} locations` : '';
  const parts = [calls != null && plural(calls, 'phone call'), visits != null && plural(visits, 'website visit')].filter(Boolean) as string[];
  const bullets = [`The Google Business Profile listing received ${list(parts)}${where} in ${data.period.month.label.replace(/\s+\d{4}$/, '')}.`];
  if (prev) {
    const pc = gbpSum(prev, 'calls');
    const pv = gbpSum(prev, 'visits');
    const was = [pc != null && plural(pc, 'call'), pv != null && plural(pv, 'visit')].filter(Boolean) as string[];
    if (was.length) bullets.push(`That compares with ${list(was)} in ${prevName}.`);
  }
  return { title: 'Google My Business (GMB)', bullets };
}

/* ── Yelp Ads (imported) ─────────────────────────────────────────────── */

function yelpSection(data: OverviewData, prevName: string): EmailSection | null {
  const cur = data.imported.yelp[data.period.month.key];
  if (!cur) return null;
  const prev = data.imported.yelp[data.period.compare.key] ?? null;
  const bullets: string[] = [];
  if (cur.impressions != null && cur.clicks != null) {
    bullets.push(
      `Yelp ads delivered ${plural(cur.clicks, 'click')} from ${plural(cur.impressions, 'impression')}${cur.cpc != null ? ` at an average of ${money(cur.cpc)} per click` : ''}${
        cur.spend != null ? ` on ${money(cur.spend)} of spend` : ''
      }${prev?.clicks != null ? `, ${versus(cur.clicks, prev.clicks, int)} clicks in ${prevName}` : ''}.`,
    );
  }
  if (cur.leads != null || cur.calls != null) {
    const got = [cur.leads != null && plural(cur.leads, 'lead'), cur.calls != null && plural(cur.calls, 'call')].filter(Boolean) as string[];
    const cpl = costPerLead(cur);
    bullets.push(
      `The ads generated ${list(got)}${prev?.leads != null && cur.leads != null ? ` (${versus(cur.leads, prev.leads, int)} leads in ${prevName})` : ''}${
        cpl != null ? `, at ${money(cpl)} per lead` : ''
      }${cur.avgCallSeconds != null ? `; calls averaged ${formatValue(cur.avgCallSeconds, 'dur')}` : ''}.`,
    );
  }
  return bullets.length ? { title: 'Yelp Ads', bullets } : null;
}

/* ── AI search ───────────────────────────────────────────────────────── */

function aiSection(data: OverviewData): EmailSection | null {
  const { ai } = data;
  if (ai.status !== 'live' || ai.checked === 0) return null;
  return {
    title: 'AI Search Visibility',
    bullets: [
      `In the latest check${ai.at ? ` (${shortDay(ai.at)})` : ''}, Google Gemini cited ${data.ctx.domain} as a source in ${int(ai.cited)} of ${plural(
        ai.checked,
        'answer',
      )}${ai.mentioned > 0 ? ` and mentioned the business by name in ${int(ai.mentioned)}` : ''}.`,
    ],
  };
}

/* ── Social media (Facebook Page + Instagram) ────────────────────────── */

function postName(post: SocialPost) {
  const firstLine = post.text.split('\n').map((line) => line.trim()).find(Boolean) ?? '';
  if (!firstLine) return `a ${post.type} from ${shortDay(`${post.date}T00:00:00Z`)}`;
  return `“${firstLine.length > 60 ? `${firstLine.slice(0, 57).trimEnd()}…` : firstLine}”`;
}

/**
 * One sentence per platform from the imported SM Insights tab, against the
 * month before as the month's block records it (its summary box).
 */
function platformBullet(p: SocialPlatform, before: SocialFigures | null, prevName: string) {
  const who =
    p.followers == null
      ? p.platform
      : before?.followers == null || before.followers === p.followers
        ? `${p.platform} has ${plural(p.followers, 'follower')}`
        : before.followers < p.followers
          ? `${p.platform} grew from ${int(before.followers)} to ${plural(p.followers, 'follower')}`
          : `${p.platform} has ${plural(p.followers, 'follower')} (${int(before.followers)} in ${prevName})`;
  const reach = p.measure === 'reach' ? `a reach of ${int(p.reach)}` : `${int(p.reach)} impressions`;
  if (p.engagements == null) {
    const reachText = p.measure === 'reach' ? `a reach of ${int(p.reach)}` : `${int(p.reach)} impressions`;
    return p.followers == null
      ? `${p.platform} had ${plural(p.posts.length, 'post')} with ${reachText}.`
      : `${who}, with ${plural(p.posts.length, 'post')} and ${reachText}.`;
  }
  const rate = p.rate != null ? ` (${pct(p.rate)} engagement rate)` : '';
  const vs = before?.engagements != null ? `, ${versus(p.engagements, before.engagements, int)} in ${prevName}` : '';
  return `${who}, with ${reach} and ${plural(p.engagements, 'engagement')}${rate}${vs}.`;
}

function socialSection(data: OverviewData, prevName: string): EmailSection | null {
  const { social, period } = data;
  const cur = social.byKey[period.month.key];
  const imp = data.imported.social[period.month.key];
  const boxBefore = (platform: string) => platformBefore(data.imported, platform, period.month, period.compare);
  const live = social.status === 'live' && cur;
  // Live first, as the report: Meta's figures, else the workbook's platforms for a month it covers.
  if (imp?.platforms.length && !live) {
    const bullets = imp.platforms.map((p) => platformBullet(p, boxBefore(p.platform), prevName));
    const top = imp.platforms
      .flatMap((p) => p.posts)
      .filter((post) => (post.engagements ?? 0) > 0)
      .sort((a, b) => (b.engagements ?? 0) - (a.engagements ?? 0))
      .slice(0, 3);
    if (top.length) {
      bullets.push(`Top-performing posts included ${list(top.map((post) => `“${post.category}” on ${post.platform} (${plural(post.engagements ?? 0, 'engagement')})`))}.`);
    }
    if (imp.boosted.length) bullets.push(`${plural(imp.boosted.length, 'post was', 'posts were')} boosted, reaching ${int(imp.boosted.reduce((s, b) => s + (b.reach ?? 0), 0))} people.`);
    return { title: 'Social Media', bullets };
  }
  if (!live) return null;
  const prev = social.byKey[period.compare.key] ?? null;
  const bullets: string[] = [];

  const fb = cur.facebook;
  const before = prev?.facebook.followers ?? null;
  // page_follows is read on the month's last day, so months compare.
  const followers =
    fb.followers == null
      ? `Facebook gained ${plural(fb.newFollows, 'new follower')}`
      : before == null
        ? `Facebook has ${plural(fb.followers, 'follower')}`
        : fb.followers > before
          ? `Facebook grew from ${int(before)} to ${plural(fb.followers, 'follower')}`
          : fb.followers < before
            ? `Facebook has ${plural(fb.followers, 'follower')} (${int(before)} at the end of ${prevName})`
            : `Facebook held at ${plural(fb.followers, 'follower')}`;
  bullets.push(
    `${followers}, with ${plural(fb.views, 'view')} and ${plural(fb.engagements, 'post engagement')}${
      prev ? `, ${versus(fb.engagements, prev.facebook.engagements, int)} in ${prevName}` : ''
    }.`,
  );

  const ig = cur.instagram;
  if (ig) {
    // Meta reports only today's Instagram follower count, not a month's.
    const rate = ig.reach > 0 ? `, an engagement rate of ${pct((ig.interactions / ig.reach) * 100)}` : '';
    bullets.push(
      `Instagram now has ${plural(ig.followers, 'follower')}, with ${plural(ig.views, 'view')}, a reach of ${int(ig.reach)} and ${plural(
        ig.interactions,
        'interaction',
      )}${rate}.`,
    );
  }

  // Platforms Meta does not cover, from the imported workbook.
  for (const p of imp?.platforms ?? []) {
    if (OFF_META.includes(p.platform) && (p.engagements != null || p.followers != null)) bullets.push(platformBullet(p, boxBefore(p.platform), prevName));
  }

  const top = cur.posts.filter((post) => post.engagement > 0).slice(0, 3);
  if (top.length) {
    bullets.push(
      `Top-performing posts included ${list(top.map((post) => `${postName(post)} on ${post.platform} (${plural(post.engagement, 'engagement')})`))}.`,
    );
  }
  return { title: 'Social Media', bullets };
}

/* ── The email ───────────────────────────────────────────────────────── */

export function emailDraft(data: OverviewData): EmailDraft {
  const { period } = data;
  const client = data.ctx.name;
  const month = period.month.label;
  const sameYear = period.compare.to.slice(0, 4) === period.month.to.slice(0, 4);
  // "September" within the year, "December 2025" across it.
  const prevName = sameYear ? period.compare.label.replace(/\s+\d{4}$/, '') : period.compare.label;

  // In the order of the agency's own emails: organic, GMB, ads, Yelp, SERP, AI, social.
  const parts: [string, EmailSection | null][] = [
    ['Google Analytics', seoSection(data, prevName)],
    ['Business Profile', gbpSection(data, prevName)],
    ['Google Ads', adsSection(data, prevName)],
    ['Yelp Ads', yelpSection(data, prevName)],
    ['Rankings', serpSection(data)],
    ['AI visibility', aiSection(data)],
    ['Social media', socialSection(data, prevName)],
  ];
  const sections = parts.map(([, section]) => section).filter((section): section is EmailSection => Boolean(section?.bullets.length));
  const skipped = parts.filter(([, section]) => !section?.bullets.length).map(([name]) => name);
  const hasSocial = sections.some((section) => section.title === 'Social Media');

  return {
    // As the agency titles it: "Right At Home East Bay – Digital Marketing & Social Media Report | October 2026".
    subject: `${client} – Digital Marketing${hasSocial ? ' & Social Media' : ''} Report | ${month}`,
    month,
    kind: `Digital Marketing${hasSocial ? ' and Social Media' : ''} Report`,
    sections,
    skipped,
    // "Rah Eastbay_October_2026.pdf"
    filename: `${client.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Report'}_${month.replace(/\s+/g, '_')}.pdf`,
  };
}

export function reportEmail(data: OverviewData, options: { greeting: string; sender: string }) {
  const draft = emailDraft(data);
  return { ...draft, ...renderEmail(draft, options) };
}
