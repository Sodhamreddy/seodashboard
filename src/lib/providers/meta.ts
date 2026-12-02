/**
 * Facebook Page and Instagram Business insights through the Meta Graph API.
 *
 *   META_ACCESS_TOKEN    a user (or system-user) token with pages_show_list,
 *                        pages_read_engagement, read_insights, instagram_basic
 *                        and instagram_manage_insights
 *   META_GRAPH_VERSION   optional, default v27.0 (newest served on 2026-12-01)
 *
 * The token lists the Pages it can read; a client's Page is the one whose id
 * is saved on the client (Settings → Client integrations → Facebook Page ID),
 * else the one whose website names the client's domain. A saved Page that is
 * not in that list — one the token's user reaches through a Business Manager
 * rather than a Page role — is asked for directly. Each Page's own access
 * token is fetched with the user token, and its linked Instagram Business
 * account comes with it.
 *
 * Metrics are the ones Meta still serves (checked 2026-12-01 against a live
 * Page): page_impressions*, page_fans and Instagram impressions are retired,
 * so reach on Facebook is not available — views are.
 *
 * Server-only.
 */
import { loadClients } from '../clients';

const VERSION = process.env.META_GRAPH_VERSION?.trim() || 'v27.0';
const ROOT = `https://graph.facebook.com/${VERSION}`;

export const metaToken = () => process.env.META_ACCESS_TOKEN?.trim() ?? '';

export type MetaPage = {
  id: string;
  name: string;
  website: string;
  instagram?: { id: string; username: string; followers: number };
};

export type SocialPost = {
  platform: 'Facebook' | 'Instagram';
  date: string;
  text: string;
  url: string;
  type: string;
  reactions: number;
  comments: number;
  shares: number;
  engagement: number;
};

export type SocialMonth = {
  facebook: {
    followers: number | null;
    newFollows: number;
    engagements: number;
    views: number;
    pageVisits: number;
    reactions: number;
    videoViews: number;
  };
  instagram: {
    followers: number;
    reach: number;
    views: number;
    accountsEngaged: number;
    interactions: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    profileViews: number;
  } | null;
  posts: SocialPost[];
};

class MetaError extends Error {}

async function graph<T>(path: string, token: string): Promise<T> {
  const url = `${ROOT}${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!response.ok || body.error) throw new MetaError(body.error?.message ?? `Meta API ${response.status}`);
  return body;
}

/* ── Pages ───────────────────────────────────────────────────────────── */

let pagesCache: { at: number; pages: MetaPage[] } | null = null;
const pageTokens = new Map<string, { at: number; token: string }>();
const TEN_MIN = 10 * 60_000;

const PAGE_FIELDS = 'id,name,website,access_token,instagram_business_account{id,username,followers_count}';

/** A Page as /me/accounts and a direct Page lookup both return it. */
type RawPage = {
  id: string;
  name: string;
  website?: string;
  access_token?: string;
  instagram_business_account?: { id: string; username?: string; followers_count?: number };
};

/** The Page, keeping its own access token for the insight calls. */
function toPage(raw: RawPage): MetaPage {
  if (raw.access_token) pageTokens.set(raw.id, { at: Date.now(), token: raw.access_token });
  return {
    id: raw.id,
    name: raw.name,
    website: raw.website ?? '',
    instagram: raw.instagram_business_account
      ? {
          id: raw.instagram_business_account.id,
          username: raw.instagram_business_account.username ?? '',
          followers: raw.instagram_business_account.followers_count ?? 0,
        }
      : undefined,
  };
}

/** Every Page the token can read, with its Instagram account. */
export async function listMetaPages(): Promise<MetaPage[]> {
  const token = metaToken();
  if (!token) return [];
  if (pagesCache && Date.now() - pagesCache.at < TEN_MIN) return pagesCache.pages;
  const pages: MetaPage[] = [];
  let next: string | null = `/me/accounts?fields=${PAGE_FIELDS}&limit=100`;
  while (next) {
    const body: { data?: RawPage[]; paging?: { next?: string } } = await graph(next, token);
    for (const raw of body.data ?? []) pages.push(toPage(raw));
    // Graph returns absolute "next" URLs; keep only the path and query.
    next = body.paging?.next ? body.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '').replace(/[?&]access_token=[^&]*/, '') : null;
  }
  pagesCache = { at: Date.now(), pages };
  return pages;
}

const directPages = new Map<string, { at: number; page: MetaPage }>();

/**
 * One Page by id or username, asked for directly. /me/accounts lists only the
 * Pages the token's user holds a role on; a Page shared through a Business
 * Manager is missing there but still answers here, with its own token. Null
 * when the token cannot act for it (no Page token means no insights).
 */
export async function getMetaPage(idOrUsername: string): Promise<MetaPage | null> {
  const token = metaToken();
  if (!token || !/^[\w.-]+$/.test(idOrUsername)) return null;
  const key = idOrUsername.toLowerCase();
  const hit = directPages.get(key);
  if (hit && Date.now() - hit.at < TEN_MIN) return hit.page;
  try {
    const raw = await graph<RawPage>(`/${idOrUsername}?fields=${PAGE_FIELDS}`, token);
    if (!raw.id || !raw.access_token) return null;
    const page = toPage(raw);
    directPages.set(key, { at: Date.now(), page });
    return page;
  } catch {
    return null;
  }
}

export type PageResolution =
  | { ok: true; page: MetaPage; matchedBy: 'client' | 'website' }
  | { ok: false; note: string; pages: MetaPage[] };

/** The client's Page: the saved id, else a Page whose website names the domain. */
export async function resolveMetaPage(domain: string): Promise<PageResolution> {
  if (!metaToken()) {
    return { ok: false, note: 'Social media is not connected: add META_ACCESS_TOKEN to .env.local and restart.', pages: [] };
  }
  let pages: MetaPage[];
  try {
    pages = await listMetaPages();
  } catch (error) {
    return { ok: false, note: `Meta rejected the token: ${error instanceof Error ? error.message : 'unknown error'}`, pages: [] };
  }
  const bare = domain.replace(/^www\./, '').toLowerCase();
  const client = (await loadClients()).find((entry) => entry.domain === bare);
  if (client?.facebookPageId) {
    const page = pages.find((entry) => entry.id === client.facebookPageId) ?? (await getMetaPage(client.facebookPageId));
    if (page) return { ok: true, page, matchedBy: 'client' };
    return {
      ok: false,
      note: `Facebook Page ${client.facebookPageId} is saved for this client, but the Meta token cannot read it. Share the Page with the token's Facebook user, or pick one below.`,
      pages,
    };
  }
  const byWebsite = pages.find((entry) => entry.website.toLowerCase().includes(bare));
  if (byWebsite) return { ok: true, page: byWebsite, matchedBy: 'website' };
  return {
    ok: false,
    note: `No Facebook Page is set for this client. Pick its Page below (the token can read ${pages.length}), or add the Page ID under Settings → Client integrations.`,
    pages,
  };
}

async function pageToken(pageId: string): Promise<string> {
  const hit = pageTokens.get(pageId);
  if (hit && Date.now() - hit.at < TEN_MIN) return hit.token;
  const body = await graph<{ access_token?: string }>(`/${pageId}?fields=access_token`, metaToken());
  if (!body.access_token) throw new MetaError('The token cannot act for this Page.');
  pageTokens.set(pageId, { at: Date.now(), token: body.access_token });
  return body.access_token;
}

/* ── One month ───────────────────────────────────────────────────────── */

type Series = { data?: { name: string; values?: { value: number | Record<string, number> }[] }[] };
const asNumber = (value: number | Record<string, number> | undefined) =>
  typeof value === 'number' ? value : value ? Object.values(value).reduce((a, b) => a + b, 0) : 0;

/** Insights and posts of one Page (and its Instagram) for a date window. */
export async function getSocialMonth(page: MetaPage, from: string, to: string): Promise<SocialMonth> {
  const token = await pageToken(page.id);
  const since = Math.floor(Date.parse(`${from}T00:00:00Z`) / 1000);
  // `until` is exclusive in Graph: the day after the window's last day.
  const until = Math.floor(Date.parse(`${to}T00:00:00Z`) / 1000) + 86_400;

  const daily = async (metric: string) => {
    try {
      const body = await graph<Series>(`/${page.id}/insights?metric=${metric}&period=day&since=${since}&until=${until}`, token);
      return (body.data?.[0]?.values ?? []).map((entry) => asNumber(entry.value));
    } catch {
      return [] as number[];
    }
  };
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  const [engagements, views, visits, follows, newFollows, reactions, videoViews] = await Promise.all([
    daily('page_post_engagements'),
    daily('page_media_view'),
    daily('page_views_total'),
    daily('page_follows'),
    daily('page_daily_follows_unique'),
    daily('page_actions_post_reactions_total'),
    daily('page_video_views'),
  ]);

  let instagram: SocialMonth['instagram'] = null;
  const ig = page.instagram;
  if (ig) {
    /*
     * Instagram refuses a window longer than 30 days, so a 31-day month read
     * as one window failed — and a failure used to read as 0. Windows of at
     * most 30 days are summed instead (exact for counts; reach, a count of
     * unique accounts, can count an account once per window), and any failed
     * window makes the whole metric unknown rather than low.
     */
    const windows: [number, number][] = [];
    for (let start = since; start < until; start += 30 * 86_400) windows.push([start, Math.min(until, start + 30 * 86_400)]);
    const total = async (metric: string): Promise<number | null> => {
      let sumValue = 0;
      for (const [a, b] of windows) {
        try {
          const body = await graph<{ data?: { total_value?: { value?: number } }[] }>(
            `/${ig.id}/insights?metric=${metric}&period=day&metric_type=total_value&since=${a}&until=${b}`,
            token,
          );
          sumValue += body.data?.[0]?.total_value?.value ?? 0;
        } catch {
          return null;
        }
      }
      return sumValue;
    };
    const values = await Promise.all(
      ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'profile_views'].map(total),
    );
    // All unknown means Instagram answered nothing for this month: no data, not zeros.
    if (values.some((value) => value != null)) {
      const [reach, igViews, engaged, interactions, likes, comments, shares, saves, profileViews] = values.map((value) => value ?? 0);
      instagram = {
        followers: ig.followers,
        reach,
        views: igViews,
        accountsEngaged: engaged,
        interactions,
        likes,
        comments,
        shares,
        saves,
        profileViews,
      };
    }
  }

  const posts: SocialPost[] = [];
  try {
    type FbPost = {
      created_time: string;
      message?: string;
      permalink_url?: string;
      status_type?: string;
      reactions?: { summary?: { total_count?: number } };
      comments?: { summary?: { total_count?: number } };
      shares?: { count?: number };
    };
    const body = await graph<{ data?: FbPost[] }>(
      `/${page.id}/posts?fields=created_time,message,permalink_url,status_type,reactions.summary(total_count),comments.summary(total_count),shares&since=${since}&until=${until}&limit=100`,
      token,
    );
    for (const post of body.data ?? []) {
      const r = post.reactions?.summary?.total_count ?? 0;
      const c = post.comments?.summary?.total_count ?? 0;
      const s = post.shares?.count ?? 0;
      posts.push({
        platform: 'Facebook',
        date: post.created_time.slice(0, 10),
        text: (post.message ?? '').slice(0, 160),
        url: post.permalink_url ?? '',
        type: (post.status_type ?? 'post').replace(/_/g, ' '),
        reactions: r,
        comments: c,
        shares: s,
        engagement: r + c + s,
      });
    }
  } catch {
    /* posts are optional; the insights stand on their own */
  }
  if (ig) {
    try {
      type IgMedia = { timestamp: string; caption?: string; permalink?: string; media_type?: string; like_count?: number; comments_count?: number };
      const body = await graph<{ data?: IgMedia[] }>(
        `/${ig.id}/media?fields=timestamp,caption,permalink,media_type,like_count,comments_count&limit=100`,
        token,
      );
      for (const media of body.data ?? []) {
        const day = media.timestamp.slice(0, 10);
        if (day < from || day > to) continue;
        const likes = media.like_count ?? 0;
        const comments = media.comments_count ?? 0;
        posts.push({
          platform: 'Instagram',
          date: day,
          text: (media.caption ?? '').slice(0, 160),
          url: media.permalink ?? '',
          type: (media.media_type ?? 'post').toLowerCase().replace(/_/g, ' '),
          reactions: likes,
          comments,
          shares: 0,
          engagement: likes + comments,
        });
      }
    } catch {
      /* as above */
    }
  }

  return {
    facebook: {
      followers: follows.length ? follows[follows.length - 1] : null,
      newFollows: sum(newFollows),
      engagements: sum(engagements),
      views: sum(views),
      pageVisits: sum(visits),
      reactions: sum(reactions),
      videoViews: sum(videoViews),
    },
    instagram,
    posts: posts.sort((a, b) => b.engagement - a.engagement),
  };
}
