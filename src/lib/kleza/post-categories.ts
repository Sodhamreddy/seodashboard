/**
 * Post categories for live Meta posts. Meta records none; the team's monthly
 * workbook does, one row per post ("Localized service", "Myth Vs Facts"),
 * but under its own dates, which can sit a few days off the day Meta
 * published the post. So a platform's posts and the workbook's rows are
 * paired in date order, each pair as close in date as the order allows (at
 * most MAX_DAYS apart), and a post or row with no partner is skipped.
 *
 * An Instagram post with the same caption as a Facebook post is the same
 * content cross-posted, so it takes that post's category: the two platforms
 * can publish a day's posts in a different order.
 *
 * No workbook for the month means no categories: the posts keep their text.
 */
import type { SocialPost } from '@/lib/providers/meta';
import { platformOf } from './imported-metrics';
import type { SocialMonthImport } from './workbook';

const MAX_DAYS = 4;
/** What leaving a post or a row unpaired costs: never cheaper than a pairing allowed. */
const SKIP = MAX_DAYS;

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/** Pairs two date-ordered lists of days, in order, at the least total difference: index pairs. */
function align(left: number[], right: number[]): [number, number][] {
  const n = left.length;
  const m = right.length;
  const gap = (i: number, j: number) => Math.abs(left[i] - right[j]);
  // best[i][j]: the least cost of pairing left[i..] with right[j..].
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n && j === m) continue;
      let cost = Infinity;
      if (i < n && j < m && gap(i, j) <= MAX_DAYS) cost = gap(i, j) + best[i + 1][j + 1];
      if (i < n) cost = Math.min(cost, SKIP + best[i + 1][j]);
      if (j < m) cost = Math.min(cost, SKIP + best[i][j + 1]);
      best[i][j] = cost;
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (gap(i, j) <= MAX_DAYS && best[i][j] === gap(i, j) + best[i + 1][j + 1]) pairs.push([i++, j++]);
    else if (best[i][j] === SKIP + best[i + 1][j]) i++;
    else j++;
  }
  return pairs;
}

/** A caption reduced to its words, for spotting the same text on both platforms. */
const captionKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);

/** Each post's category by post id, from the month's workbook; empty without one. */
export function postCategories(posts: SocialPost[], sheet: SocialMonthImport | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!sheet) return out;
  const byPlatform = (platform: SocialPost['platform']) => {
    const live = posts.filter((post) => post.platform === platform).sort((a, b) => (a.at || a.date).localeCompare(b.at || b.date));
    const rows = (platformOf(sheet, platform)?.posts ?? [])
      .map((row, index) => ({ ...row, index }))
      .filter((row): row is typeof row & { date: string } => row.date != null && row.category.trim() !== '')
      // The workbook's own order settles rows on the same day.
      .sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
    for (const [i, j] of align(live.map((post) => dayNumber(post.date)), rows.map((row) => dayNumber(row.date)))) {
      out[live[i].id] = rows[j].category.trim();
    }
  };
  byPlatform('Facebook');
  byPlatform('Instagram');
  const facebook = new Map<string, string>();
  for (const post of posts) {
    const key = captionKey(post.text);
    if (post.platform === 'Facebook' && out[post.id] && key.length >= 20) facebook.set(key, out[post.id]);
  }
  for (const post of posts) {
    const twin = post.platform === 'Instagram' ? facebook.get(captionKey(post.text)) : undefined;
    if (twin) out[post.id] = twin;
  }
  return out;
}
