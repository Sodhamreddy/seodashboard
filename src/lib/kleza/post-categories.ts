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
 * No workbook for the month means no workbook categories: those posts get
 * one picked by AI from their text (post-category-ai.ts), and anyone can set
 * a post's category by hand. A hand-set category wins over the workbook's,
 * and the workbook's over an AI pick.
 */
import type { SocialPost } from '@/lib/providers/meta';
import { platformOf } from './imported-metrics';
import type { ImportedView } from './imports';
import type { SocialMonthImport } from './workbook';

/** Where a post's category came from. */
export type CategorySource = 'you' | 'workbook' | 'ai';
export type PostCategory = { name: string; by: CategorySource };
/** A category saved on the dashboard: picked by AI (`by: 'ai'`) or set by a user (their username). */
export type SavedCategory = { name: string; by: string; at: string };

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
export const captionKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);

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

/** Each post's category: one set by hand first, then the workbook's, then an AI pick. */
export function mergeCategories(
  posts: SocialPost[],
  workbook: Record<string, string>,
  saved: Record<string, SavedCategory>,
): Record<string, PostCategory> {
  const out: Record<string, PostCategory> = {};
  for (const post of posts) {
    const own = saved[post.id];
    if (own && own.by !== 'ai') out[post.id] = { name: own.name, by: 'you' };
    else if (workbook[post.id]) out[post.id] = { name: workbook[post.id], by: 'workbook' };
    else if (own) out[post.id] = { name: own.name, by: 'ai' };
  }
  return out;
}

/**
 * The categories a client's posts already carry, most used first: every
 * imported workbook's, then the ones saved on the dashboard. AI picks from
 * these, and the editor offers them.
 */
export function knownCategories(view: ImportedView, saved: Record<string, SavedCategory>): string[] {
  const seen = new Map<string, { name: string; uses: number }>();
  const add = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key) return;
    const entry = seen.get(key) ?? { name: name.trim(), uses: 0 };
    entry.uses += 1;
    seen.set(key, entry);
  };
  for (const month of Object.values(view.social)) for (const platform of month.platforms) for (const post of platform.posts) add(post.category);
  for (const entry of Object.values(saved)) add(entry.name);
  return [...seen.values()]
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
    .slice(0, 80)
    .map((entry) => entry.name);
}
