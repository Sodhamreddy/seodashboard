/**
 * The email a client receives with their report, written the way an account
 * manager writes it: a short overview per channel — SEO / organic, Google
 * Ads, SERP, AI search, social media — then the PDF attached.
 *
 * Every sentence is built from the same OverviewData as the report, so the
 * email can never disagree with it. A channel with no data for this client is
 * left out of the email (and listed in `skipped` for the Reports screen),
 * never filled with a placeholder figure.
 */
import { channelSessions, isOrganic, NOT_CONNECTED, type OverviewData } from './data';
import { renderEmail, type EmailDraft, type EmailSection } from './email-render';
import { formatValue } from './metrics';
import type { Ga4Report } from '@/lib/providers/ga4';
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

/** GA4's default channel groups, as a sentence names them. */
const CHANNEL_WORDS: Record<string, string> = {
  'Organic Search': 'organic',
  Direct: 'direct',
  'Organic Social': 'social',
  Referral: 'referral',
  'Paid Search': 'paid search',
  'Paid Social': 'paid social',
  'Organic Maps': 'maps',
  'Organic Video': 'video',
  'Organic Shopping': 'shopping',
  Email: 'email',
};
const isSocial = (channel: string) => channel === 'Organic Social';

/* ── SEO / organic (GA4) ─────────────────────────────────────────────── */

function seoSection(data: OverviewData, prevName: string): EmailSection | null {
  const { traffic, period } = data;
  const cur = traffic.byKey[period.month.key];
  if (traffic.status !== 'live' || !cur) return null;
  const prev = traffic.byKey[period.compare.key] ?? null;
  const bullets: string[] = [];

  const channels = data.channels
    .filter((row) => row.cur > 0 && !/^unassigned$|^\(other\)$/i.test(row.channel))
    .slice(0, 3)
    .map((row) => CHANNEL_WORDS[row.channel] ?? row.channel.toLowerCase());
  let traffic1 = `Website traffic recorded ${plural(cur.totals.users, 'user')} and ${plural(cur.totals.sessions, 'session')}`;
  if (channels.length > 1) traffic1 += ` across ${list(channels)} channels`;
  else if (channels.length === 1) traffic1 += `, mostly ${channels[0]} traffic`;
  if (prev) traffic1 += `, ${versus(cur.totals.users, prev.totals.users, int)} users in ${prevName}`;
  bullets.push(`${traffic1}.`);

  // GA4 defines bounce rate as exactly 100% minus engagement rate.
  const engagement = (report: Ga4Report | null) =>
    report && report.totals.sessions > 0 ? Number((100 - report.totals.bounceRate).toFixed(2)) : null;
  const rate = engagement(cur);
  const prevRate = engagement(prev);
  if (rate != null) {
    let line =
      prevRate == null
        ? `Engagement rate was ${pct(rate)}`
        : rate > prevRate
          ? `Engagement rate improved to ${pct(rate)}, up from ${pct(prevRate)} in ${prevName}`
          : rate < prevRate
            ? `Engagement rate fell to ${pct(rate)}, from ${pct(prevRate)} in ${prevName}`
            : `Engagement rate held at ${pct(rate)}, as in ${prevName}`;
    const social = channelSessions(cur, isSocial);
    const prevSocial = prev ? channelSessions(prev, isSocial) : null;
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

  const organic = channelSessions(cur, isOrganic);
  const prevOrganic = prev ? channelSessions(prev, isOrganic) : null;
  if (organic > 0 || (prevOrganic ?? 0) > 0) {
    bullets.push(
      `Organic search brought ${plural(organic, 'session')}${prevOrganic == null ? '' : `, ${versus(organic, prevOrganic, int)} in ${prevName}`}.`,
    );
  }

  return { title: 'SEO / Organic Performance', bullets };
}

/* ── Google Ads ──────────────────────────────────────────────────────── */

function adsSection(data: OverviewData, prevName: string): EmailSection | null {
  const { ads, period } = data;
  const cur = ads.byKey[period.month.key];
  if (ads.status !== 'live' || !cur) return null;
  const prev = ads.byKey[period.compare.key]?.summary ?? null;
  const s = cur.summary;
  if (s.impressions === 0 && s.clicks === 0) {
    return { title: 'Google Ads', bullets: [`Google Ads campaigns had no impressions in ${period.month.label}.`] };
  }

  const bullets = [
    `Google Ads delivered ${plural(s.clicks, 'click')} from ${plural(s.impressions, 'impression')} (${pct(s.ctr)} click-through rate)${
      prev ? `, ${versus(s.clicks, prev.clicks, int)} clicks in ${prevName}` : ''
    }.`,
  ];
  if (s.spend > 0) bullets.push(`Spend was ${money(s.spend)}, at an average of ${money(s.cpc)} per click.`);
  const conversions = formatValue(s.conversions, 'dec');
  if (s.conversions > 0) {
    bullets.push(
      `The campaigns generated ${conversions} ${s.conversions === 1 ? 'conversion' : 'conversions'} at ${money(s.spend / s.conversions)} per conversion${
        prev ? ` (${prevName}: ${formatValue(prev.conversions, 'dec')})` : ''
      }.`,
    );
  } else if (prev && prev.conversions > 0) {
    bullets.push(`No conversions were recorded this month, against ${formatValue(prev.conversions, 'dec')} in ${prevName}.`);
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
  if (p.status !== 'live' || p.value == null) return null;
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
  return { title: 'SERP Performance', bullets };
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

function socialSection(data: OverviewData, prevName: string): EmailSection | null {
  const { social, period } = data;
  const cur = social.byKey[period.month.key];
  if (social.status !== 'live' || !cur) return null;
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
  const sameYear = period.compare.key.slice(0, 4) === period.month.key.slice(0, 4);
  // "September" within the year, "December 2025" across it.
  const prevName = sameYear ? period.compare.label.replace(/\s+\d{4}$/, '') : period.compare.label;

  const parts: [string, EmailSection | null][] = [
    ['Google Analytics', seoSection(data, prevName)],
    ['Google Ads', adsSection(data, prevName)],
    ['Rankings', serpSection(data)],
    ['AI visibility', aiSection(data)],
    ['Facebook / Instagram', socialSection(data, prevName)],
  ];
  const sections = parts.map(([, section]) => section).filter((section): section is EmailSection => Boolean(section?.bullets.length));
  const skipped = [
    ...parts.filter(([, section]) => !section?.bullets.length).map(([name]) => name),
    NOT_CONNECTED.gbp.source,
    NOT_CONNECTED.yelp.source,
  ];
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
