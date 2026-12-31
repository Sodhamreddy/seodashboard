/**
 * Facebook Page and Instagram Business insights through the Meta Graph API.
 *
 *   META_ACCESS_TOKEN    a user (or system-user) token with pages_show_list,
 *                        pages_read_engagement, read_insights, instagram_basic
 *                        and instagram_manage_insights. A token pasted in
 *                        Settings (.data/settings/keys.json) is used instead.
 *   META_GRAPH_VERSION   optional, default v27.0 (newest served on 2026-12-01)
 *
 * The token lists the Pages it can read; a client's Page is the one whose id
 * is saved on the client (Facebook Page in Settings),
 * else the one whose website names the client's domain. A saved Page that is
 * not in that list — one the token's user reaches through a Business Manager
 * rather than a Page role — is asked for directly. Each Page's own access
 * token is fetched with the user token, and its linked Instagram Business
 * account comes with it.
 *
 * Metrics are the ones Meta still serves (checked 2026-12-01 against a live
 * Page): page_impressions*, page_fans and Instagram impressions are retired,
 * so reach on Facebook is not available — views are. A post's own reach is,
 * as viewers (post_total_media_view_unique, checked 2026-12-11).
 *
 * Boosted posts come from Meta Ads, which needs ads_read on the same token.
 *
 * Server-only.
 */
import { loadClients } from '../clients';
import { savedKey } from '../service-keys';

const VERSION = process.env.META_GRAPH_VERSION?.trim() || 'v27.0';
const ROOT = `https://graph.facebook.com/${VERSION}`;

/**
 * The token in use: the one pasted in Settings, else the server's env value.
 * A change of token drops the Pages and Page tokens the old one listed.
 */
let lastToken = '';
export function metaToken(): string {
  const token = savedKey('meta') || process.env.META_ACCESS_TOKEN?.trim() || '';
  if (token !== lastToken) {
    lastToken = token;
    pagesCache = null;
    pageTokens.clear();
    directPages.clear();
  }
  return token;
}

export type MetaTokenCheck =
  | { ok: true; name: string; expires: string | null; missing: string[] }
  | { ok: false; error: string };

/** What Social Media needs the token to allow. */
const NEEDED_SCOPES = ['pages_show_list', 'pages_read_engagement', 'read_insights', 'instagram_basic', 'instagram_manage_insights'];

/** Asks Facebook whose token this is, whether it still works and when it runs out. */
export async function checkMetaToken(token: string): Promise<MetaTokenCheck> {
  if (!token) return { ok: false, error: 'No token.' };
  try {
    const me = await graph<{ id?: string; name?: string }>('/me?fields=id,name', token);
    const debug = await graph<{ data?: { expires_at?: number; data_access_expires_at?: number; scopes?: string[] } }>(
      `/debug_token?input_token=${encodeURIComponent(token)}`,
      token,
    ).catch(() => ({ data: undefined }));
    // The token's own end (0 = never) and the end of its data access, which a
    // never-ending user token still has: whichever comes first stops the figures.
    const ends = [debug.data?.expires_at, debug.data?.data_access_expires_at].filter((at): at is number => !!at && at > 0);
    const at = ends.length ? Math.min(...ends) : 0;
    const scopes = debug.data?.scopes;
    return {
      ok: true,
      name: me.name ?? me.id ?? 'Facebook account',
      expires: at > 0 ? new Date(at * 1000).toISOString() : null,
      missing: scopes ? NEEDED_SCOPES.filter((scope) => !scopes.includes(scope)) : [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const expired = /session has been invalidated|session has expired|expired/i.test(message);
    return {
      ok: false,
      error: expired
        ? 'Facebook says this token has expired (its password changed or the session ended). Generate a new one.'
        : `Facebook did not accept this token: ${message || 'unknown error'}`,
    };
  }
}

export type MetaPage = {
  id: string;
  name: string;
  website: string;
  instagram?: { id: string; username: string; followers: number };
};

export type SocialPost = {
  platform: 'Facebook' | 'Instagram';
  /** The Facebook post id (`<page id>_<post id>`) or Instagram media id; boosts name it. */
  id: string;
  date: string;
  /** When it was published, ISO: orders a day's posts. */
  at: string;
  text: string;
  url: string;
  type: string;
  reactions: number;
  comments: number;
  shares: number;
  /** Clicks on a Facebook post; Instagram counts none. */
  clicks: number;
  /**
   * Facebook: reactions, comments, shares and clicks, as Meta counts a post's
   * engagements. Instagram: total interactions (likes, comments, shares, saves).
   */
  engagement: number;
  /** Unique people who saw it: Facebook "viewers", Meta's replacement for reach. Null when Meta gave none. */
  reach: number | null;
  /** Times it was seen: Meta's views, which replaced impressions. Null when Meta gave none. */
  views: number | null;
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
    /** Followers today: Instagram gives only the current count. */
    followers: number;
    /** Followers on the window's last day, worked back from today's count; null when Instagram cannot say. */
    followersEnd: number | null;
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
  // Never kept by Next's fetch cache: old figures would be served for a year.
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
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
    return { ok: false, note: 'Facebook and Instagram are not set up yet. Paste a Facebook access token in Settings.', pages: [] };
  }
  let pages: MetaPage[];
  try {
    pages = await listMetaPages();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Graph's "Error validating access token" (password changed, session ended
    // or the token ran out) is said plainly, with what fixes it.
    const expired = /access token|session has been invalidated|session has expired|code 190|OAuthException/i.test(message);
    return {
      ok: false,
      note: expired
        ? 'The Facebook connection has expired (its password changed or the session ended). Paste a new Facebook access token in Settings to bring social figures back.'
        : `Facebook refused the connection: ${message || 'unknown error'}`,
      pages: [],
    };
  }
  const bare = domain.replace(/^www\./, '').toLowerCase();
  const client = (await loadClients()).find((entry) => entry.domain === bare);
  if (client?.facebookPageId) {
    const page = pages.find((entry) => entry.id === client.facebookPageId) ?? (await getMetaPage(client.facebookPageId));
    if (page) return { ok: true, page, matchedBy: 'client' };
    return {
      ok: false,
      note: `Facebook Page ${client.facebookPageId} is saved for this client, but Kleza Reports cannot read it. Give the Facebook account behind Kleza Reports access to the Page, or pick one below.`,
      pages,
    };
  }
  const byWebsite = pages.find((entry) => entry.website.toLowerCase().includes(bare));
  if (byWebsite) return { ok: true, page: byWebsite, matchedBy: 'website' };
  return {
    ok: false,
    note: `No Facebook Page is set for this client. Pick its Page below (${pages.length} available), or add the Page link for this client in Settings.`,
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

/** A post's lifetime insights by metric name. */
function postInsights(series: Series | undefined): Record<string, number> {
  return Object.fromEntries((series?.data ?? []).map((entry) => [entry.name, asNumber(entry.values?.[0]?.value)]));
}

/**
 * Instagram followers at `until` (a Unix time): today's count less the
 * follows and plus the unfollows since. Instagram keeps no follower history,
 * only these daily counts, asked for in windows of at most 30 days. Null when
 * any window fails (Instagram gives them only to accounts with 100 followers
 * or more): an unknown count rather than a wrong one.
 */
async function igFollowersAt(ig: NonNullable<MetaPage['instagram']>, until: number, token: string): Promise<number | null> {
  const now = Math.floor(Date.now() / 1000);
  if (until >= now) return ig.followers;
  let net = 0;
  for (let start = until; start < now; start += 30 * 86_400) {
    const end = Math.min(now, start + 30 * 86_400);
    try {
      type Breakdown = { data?: { total_value?: { breakdowns?: { results?: { dimension_values?: string[]; value?: number }[] }[] } }[] };
      const body = await graph<Breakdown>(
        `/${ig.id}/insights?metric=follows_and_unfollows&period=day&metric_type=total_value&breakdown=follow_type&since=${start}&until=${end}`,
        token,
      );
      if (!body.data?.length) return null;
      for (const row of body.data[0].total_value?.breakdowns?.[0]?.results ?? []) {
        // FOLLOWER counts the accounts that followed, NON_FOLLOWER those that unfollowed.
        if (row.dimension_values?.[0] === 'FOLLOWER') net += row.value ?? 0;
        else if (row.dimension_values?.[0] === 'NON_FOLLOWER') net -= row.value ?? 0;
      }
    } catch {
      return null;
    }
  }
  return ig.followers - net;
}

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
      // Meta nets some counts (saves less unsaves), which can dip below zero; a month's count cannot.
      return Math.max(0, sumValue);
    };
    const [values, followersEnd] = await Promise.all([
      Promise.all(['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'profile_views'].map(total)),
      igFollowersAt(ig, until, token),
    ]);
    // All unknown means Instagram answered nothing for this month: no data, not zeros.
    if (values.some((value) => value != null)) {
      const [reach, igViews, engaged, interactions, likes, comments, shares, saves, profileViews] = values.map((value) => value ?? 0);
      instagram = {
        followers: ig.followers,
        followersEnd,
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
  /*
   * Each post's own figures come with the list: a nested insights field is one
   * call for the month, not one per post. Should Meta refuse it (a post type
   * without these metrics), the list is asked for again without them.
   */
  const withInsights = async <T,>(path: string, metrics: string): Promise<T[]> => {
    try {
      return (await graph<{ data?: T[] }>(path.replace('__INSIGHTS__', `,insights.metric(${metrics}).period(lifetime){name,values}`), token)).data ?? [];
    } catch {
      return (await graph<{ data?: T[] }>(path.replace('__INSIGHTS__', ''), token)).data ?? [];
    }
  };
  try {
    type FbPost = {
      id: string;
      created_time: string;
      message?: string;
      permalink_url?: string;
      status_type?: string;
      reactions?: { summary?: { total_count?: number } };
      comments?: { summary?: { total_count?: number } };
      shares?: { count?: number };
      insights?: Series;
    };
    const list = await withInsights<FbPost>(
      `/${page.id}/posts?fields=id,created_time,message,permalink_url,status_type,reactions.summary(total_count),comments.summary(total_count),shares__INSIGHTS__&since=${since}&until=${until}&limit=100`,
      'post_total_media_view_unique,post_media_view,post_clicks',
    );
    for (const post of list) {
      const own = postInsights(post.insights);
      const r = post.reactions?.summary?.total_count ?? 0;
      const c = post.comments?.summary?.total_count ?? 0;
      const s = post.shares?.count ?? 0;
      const clicks = own.post_clicks ?? 0;
      posts.push({
        platform: 'Facebook',
        id: post.id,
        date: post.created_time.slice(0, 10),
        at: post.created_time,
        text: (post.message ?? '').slice(0, 160),
        url: post.permalink_url ?? '',
        type: (post.status_type ?? 'post').replace(/_/g, ' '),
        reactions: r,
        comments: c,
        shares: s,
        clicks,
        engagement: r + c + s + clicks,
        reach: own.post_total_media_view_unique ?? null,
        views: own.post_media_view ?? null,
      });
    }
  } catch {
    /* posts are optional; the insights stand on their own */
  }
  if (ig) {
    try {
      type IgMedia = {
        id: string;
        timestamp: string;
        caption?: string;
        permalink?: string;
        media_type?: string;
        like_count?: number;
        comments_count?: number;
        insights?: Series;
      };
      const list = await withInsights<IgMedia>(
        `/${ig.id}/media?fields=id,timestamp,caption,permalink,media_type,like_count,comments_count__INSIGHTS__&limit=100`,
        'reach,views,total_interactions',
      );
      for (const media of list) {
        const day = media.timestamp.slice(0, 10);
        if (day < from || day > to) continue;
        const own = postInsights(media.insights);
        const likes = media.like_count ?? 0;
        const comments = media.comments_count ?? 0;
        posts.push({
          platform: 'Instagram',
          id: media.id,
          date: day,
          at: media.timestamp,
          text: (media.caption ?? '').slice(0, 160),
          url: media.permalink ?? '',
          type: (media.media_type ?? 'post').toLowerCase().replace(/_/g, ' '),
          reactions: likes,
          comments,
          shares: 0,
          clicks: 0,
          engagement: own.total_interactions ?? likes + comments,
          reach: own.reach ?? null,
          views: own.views ?? null,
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

/* ── Boosted posts (Meta Ads) ────────────────────────────────────────── */

/** One ad that ran in a window: a boosted post, or a Page promotion. */
export type BoostedAd = {
  adId: string;
  name: string;
  account: string;
  currency: string;
  /** People the ad reached in the window. */
  reach: number;
  /** What it spent in the window, in the account's currency. */
  spend: number;
  /** The Page post it runs, `<page id>_<post id>`. */
  storyId: string;
  /** The Instagram media it runs as, when it runs on Instagram. */
  igMediaId: string;
  /** The Instagram account it runs from. */
  igUserId: string;
};

export type BoostScan = {
  ads: BoostedAd[];
  /** Ad accounts the token reads. */
  accounts: number;
  /** Ad accounts that did not answer: the list may miss their ads. */
  failed: number;
  error?: string;
};

const scans = new Map<string, Promise<BoostScan>>();

/**
 * Every ad that ran between `from` and `to` (inclusive days) in the ad
 * accounts the token can read (it needs ads_read). Each account is asked for
 * the ads that delivered, then for those ads' posts; the caller keeps the
 * ones on its client's Page. One scan serves every client, and a scan already
 * running is shared rather than repeated.
 */
export function getBoostedAds(from: string, to: string): Promise<BoostScan> {
  const key = `${from}..${to}`;
  const running = scans.get(key);
  if (running) return running;
  const job = scanAds(from, to).finally(() => scans.delete(key));
  scans.set(key, job);
  return job;
}

async function scanAds(from: string, to: string): Promise<BoostScan> {
  const token = metaToken();
  if (!token) return { ads: [], accounts: 0, failed: 0, error: 'Facebook and Instagram are not set up yet. Paste a Facebook access token in Settings.' };
  type Account = { account_id: string; name: string; currency: string };
  const accounts: Account[] = [];
  try {
    let next: string | null = '/me/adaccounts?fields=account_id,name,currency&limit=100';
    while (next) {
      const body: { data?: Account[]; paging?: { next?: string } } = await graph(next, token);
      accounts.push(...(body.data ?? []));
      next = body.paging?.next ? body.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '').replace(/[?&]access_token=[^&]*/, '') : null;
    }
  } catch (error) {
    return { ads: [], accounts: 0, failed: 0, error: `Meta Ads refused: ${error instanceof Error ? error.message : 'unknown error'}` };
  }

  const range = encodeURIComponent(JSON.stringify({ since: from, until: to }));
  let failed = 0;
  const found = await Promise.all(
    accounts.map(async (account): Promise<BoostedAd[]> => {
      try {
        type Row = { ad_id: string; ad_name: string; reach?: string; spend?: string };
        const rows =
          (await graph<{ data?: Row[] }>(`/act_${account.account_id}/insights?level=ad&fields=ad_id,ad_name,reach,spend&time_range=${range}&limit=500`, token))
            .data ?? [];
        if (!rows.length) return [];
        type Ad = { id: string; creative?: { effective_object_story_id?: string; effective_instagram_media_id?: string; instagram_user_id?: string } };
        const filter = encodeURIComponent(JSON.stringify([{ field: 'id', operator: 'IN', value: rows.map((row) => row.ad_id) }]));
        const ads =
          (
            await graph<{ data?: Ad[] }>(
              `/act_${account.account_id}/ads?fields=id,creative{effective_object_story_id,effective_instagram_media_id,instagram_user_id}&filtering=${filter}&limit=500`,
              token,
            )
          ).data ?? [];
        const byId = new Map(ads.map((ad) => [ad.id, ad.creative ?? {}]));
        return rows.map((row) => {
          const creative = byId.get(row.ad_id) ?? {};
          return {
            adId: row.ad_id,
            name: row.ad_name,
            account: account.name,
            currency: account.currency,
            reach: Number(row.reach ?? 0),
            spend: Number(row.spend ?? 0),
            storyId: creative.effective_object_story_id ?? '',
            igMediaId: creative.effective_instagram_media_id ?? '',
            igUserId: creative.instagram_user_id ?? '',
          };
        });
      } catch {
        failed += 1;
        return [];
      }
    }),
  );
  return { ads: found.flat(), accounts: accounts.length, failed };
}

/** The ads of a scan that run a post of this Page or its Instagram account. */
export function pageBoosts(scan: BoostScan, page: MetaPage): BoostedAd[] {
  return scan.ads.filter((ad) => ad.storyId.startsWith(`${page.id}_`) || (page.instagram != null && ad.igUserId === page.instagram.id));
}
