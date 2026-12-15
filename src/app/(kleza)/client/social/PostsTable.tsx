'use client';

/**
 * The month's posts, one platform at a time, laid out as the monthly workbook
 * lays them out: Page followers month against month, the month's totals with
 * a change row, then every post with its reach, engagements and E.Rate
 * (engagements ÷ reach) and a TOTAL row.
 *
 * Facebook's reach is a post's viewers; Instagram's measure is impressions,
 * which Meta now calls views, so its E.Rate is engagements ÷ impressions, as
 * the workbook divides it.
 *
 * A post shows its category (lib/kleza/post-categories): one set by hand,
 * else the imported workbook's, else one AI picks from the post's text, which
 * the table asks for when it opens on posts without one. ✎ sets a category.
 */
import { useEffect, useMemo, useState } from 'react';
import type { PostCategory } from '@/lib/kleza/post-categories';
import type { SocialPost } from '@/lib/providers/meta';

type Platform = SocialPost['platform'];
type Sort = 'date' | 'engagement' | 'rate' | 'newest';

export type PostsMonth = {
  /** `2026-10` */
  key: string;
  /** `October 2026` */
  label: string;
  /** `Oct 2026`, for column heads. */
  short: string;
  posts: SocialPost[] | null;
  followers: Record<Platform, number | null>;
  /** Post category by post id, and where it came from. */
  categories: Record<string, PostCategory>;
};

const int = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString('en-US'));
const pct = (value: number | null) => (value == null ? '—' : `${value.toFixed(2)}%`);
/** The figure E.Rate divides by: reach on Facebook, impressions on Instagram. */
const base = (post: SocialPost) => (post.platform === 'Facebook' ? post.reach : post.views);
const rate = (eng: number | null, of: number | null) => (eng != null && of ? (eng / of) * 100 : null);
/** Two lines of a post's text, the rest on hover: rows stay compact. */
const clamp = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const;

function totals(posts: SocialPost[]) {
  const known = posts.filter((post) => base(post) != null);
  const reach = known.length ? known.reduce((sum, post) => sum + (base(post) ?? 0), 0) : null;
  const engagement = posts.reduce((sum, post) => sum + post.engagement, 0);
  return {
    reach,
    engagement,
    reactions: posts.reduce((sum, post) => sum + post.reactions, 0),
    comments: posts.reduce((sum, post) => sum + post.comments, 0),
    shares: posts.reduce((sum, post) => sum + post.shares, 0),
    clicks: posts.reduce((sum, post) => sum + post.clicks, 0),
    // Engagements of the posts with a reach, over that reach: a post Meta gave no reach for does not inflate the rate.
    rate: rate(known.reduce((sum, post) => sum + post.engagement, 0), reach),
  };
}

const iconButton = { background: 'none', border: 0, padding: '0 4px', cursor: 'pointer', color: '#64748B', fontSize: 14, lineHeight: 1 } as const;

/** A post's category, with ✎ to set it by hand. */
function CategoryCell({
  post,
  category,
  categorised,
  onSave,
}: {
  post: SocialPost;
  category: PostCategory | undefined;
  categorised: boolean;
  onSave: (name: string) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(category?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const label = category?.name ?? (post.text || `(${post.type})`);
  const quiet = !category && categorised ? 'muted' : undefined;

  const save = async () => {
    const name = value.trim();
    if (!name || name === category?.name) return setEditing(false);
    setBusy(true);
    const failure = await onSave(name);
    setBusy(false);
    setProblem(failure);
    if (!failure) setEditing(false);
  };

  if (editing) {
    return (
      <td style={{ maxWidth: 380 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            autoFocus
            list="post-category-options"
            aria-label="Post category"
            value={value}
            maxLength={60}
            disabled={busy}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save();
              if (event.key === 'Escape') setEditing(false);
            }}
            style={{ flex: 1, minWidth: 140, font: 'inherit', padding: '4px 8px', border: '1px solid #CBD5E1', borderRadius: 6 }}
          />
          <button type="button" className="btn sm" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" style={iconButton} aria-label="Cancel" title="Cancel" onClick={() => setEditing(false)}>
            ✕
          </button>
        </div>
        {problem && <div className="bad" style={{ fontSize: 13, marginTop: 4 }}>{problem}</div>}
      </td>
    );
  }
  return (
    <td style={{ maxWidth: 380 }} title={post.text || undefined}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {post.url ? (
          <a href={post.url} target="_blank" rel="noopener" style={clamp} className={quiet}>
            {label}
          </a>
        ) : (
          <span style={clamp} className={quiet}>
            {label}
          </span>
        )}
        {category?.by === 'ai' && (
          <span className="pill amber" title="Picked by AI from the post’s text. Click ✎ to change it." style={{ fontSize: 11, padding: '0 6px' }}>
            AI
          </span>
        )}
        <button
          type="button"
          style={iconButton}
          aria-label="Change category"
          className="admin-only"
          title="Change category"
          onClick={() => {
            setValue(category?.name ?? '');
            setProblem(null);
            setEditing(true);
          }}
        >
          ✎
        </button>
      </div>
    </td>
  );
}

/** "+238.73%", the workbook's change row. */
function Change({ now, before, points }: { now: number | null; before: number | null; points?: boolean }) {
  if (now == null || before == null || (!points && before === 0)) return <td className="num muted">—</td>;
  const value = points ? now - before : ((now - before) / before) * 100;
  const text = `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}${points ? ' pts' : '%'}`;
  return <td className={`num ${value > 0 ? 'good' : value < 0 ? 'bad' : 'muted'}`}>{text}</td>;
}

export function PostsTable({
  month,
  compare,
  hasInstagram,
  domain,
  known: knownAtFirst,
  aiReady,
}: {
  month: PostsMonth;
  compare: PostsMonth;
  hasInstagram: boolean;
  domain: string;
  /** Categories the client's posts already use, for the editor's suggestions. */
  known: string[];
  /** Whether the server can ask AI for the categories missing. */
  aiReady: boolean;
}) {
  const [platform, setPlatform] = useState<Platform>('Facebook');
  const [sort, setSort] = useState<Sort>('date');
  const [categories, setCategories] = useState(month.categories);
  const [known, setKnown] = useState(knownAtFirst);
  const [naming, setNaming] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  // Posts with no category yet get one picked by AI, once: the picks are saved.
  useEffect(() => {
    setCategories(month.categories);
    const missing = (month.posts ?? []).filter((post) => !month.categories[post.id]).length;
    if (!missing || !aiReady) return;
    let live = true;
    setNaming({ busy: true, error: null });
    fetch('/api/kleza/post-categories', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: domain, month: month.key }),
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as { categories?: Record<string, PostCategory>; known?: string[]; error?: string };
        if (!live) return;
        if (data.categories) setCategories(data.categories);
        if (data.known) setKnown(data.known);
        setNaming({ busy: false, error: data.error ?? (response.ok ? null : `The categories could not be named (${response.status}).`) });
      })
      .catch(() => live && setNaming({ busy: false, error: 'The categories could not be named; reload to try again.' }));
    return () => {
      live = false;
    };
  }, [month.key, month.categories, month.posts, domain, aiReady]);

  const saveCategory = async (post: SocialPost, name: string): Promise<string | null> => {
    const response = await fetch('/api/kleza/post-categories', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: domain, month: month.key, postId: post.id, category: name }),
    }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { categories?: Record<string, PostCategory>; error?: string } | undefined;
    // The post, and its copy on the other platform.
    const changed = data?.categories;
    if (!response?.ok || !changed?.[post.id]) return data?.error ?? 'The category could not be saved.';
    setCategories((current) => ({ ...current, ...changed }));
    setKnown((current) => (current.some((entry) => entry.toLowerCase() === name.toLowerCase()) ? current : [...current, name]));
    return null;
  };
  const isFb = platform === 'Facebook';
  const measure = isFb ? 'Reach' : 'Impressions';

  const mine = (posts: SocialPost[] | null) => (posts ?? []).filter((post) => post.platform === platform);
  const shown = useMemo(
    () =>
      (month.posts ?? [])
        .filter((post) => post.platform === platform)
        .slice()
        .sort((a, b) =>
          sort === 'date'
            ? (a.at || a.date).localeCompare(b.at || b.date)
            : sort === 'newest'
              ? (b.at || b.date).localeCompare(a.at || a.date)
              : sort === 'rate'
                ? (rate(b.engagement, base(b)) ?? -1) - (rate(a.engagement, base(a)) ?? -1)
                : b.engagement - a.engagement,
        ),
    [month.posts, platform, sort],
  );
  const now = totals(mine(month.posts));
  const before = compare.posts ? totals(mine(compare.posts)) : null;
  const followersNow = month.followers[platform];
  const followersBefore = compare.followers[platform];
  const cols = isFb ? 10 : 8;
  const categorised = naming.busy || shown.some((post) => categories[post.id]);

  return (
    <>
      <div className="ct-bar">
        <div className="chip-row" role="tablist" aria-label="Platform">
          {(hasInstagram ? (['Facebook', 'Instagram'] as const) : (['Facebook'] as const)).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={platform === option}
              className={platform === option ? 'chip-b on' : 'chip-b'}
              onClick={() => setPlatform(option)}
            >
              {option} <span style={{ opacity: 0.7 }}>{(month.posts ?? []).filter((p) => p.platform === option).length}</span>
            </button>
          ))}
        </div>
        <div className="ct-tools">
          {naming.busy && (
            <span className="muted" role="status" style={{ fontSize: 13 }}>
              AI is naming the post categories…
            </span>
          )}
          {naming.error && (
            <span className="bad" role="status" style={{ fontSize: 13 }}>
              {naming.error}
            </span>
          )}
          <select aria-label="Sort posts" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="date">Sort: Date of post</option>
            <option value="newest">Sort: Newest</option>
            <option value="engagement">Sort: Engagements</option>
            <option value="rate">Sort: engagement rate</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <div className="sh-panel" style={{ flex: '1 1 240px' }}>
          <div className="sh-panel-h">
            <span>{isFb ? 'Page followers' : 'Followers'}</span>
            <span className="muted">at month end</span>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="num">{compare.short}</th>
                  <th className="num">{month.short}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{isFb ? 'Page followers' : 'Followers'}</td>
                  <td className="num">{int(followersBefore)}</td>
                  <td className="num">
                    <b>{int(followersNow)}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="sh-panel" style={{ flex: '3 1 440px' }}>
          <div className="sh-panel-h">
            <span>{platform}</span>
            <span className="muted">
              {month.short} against {compare.short} · totals of the month’s posts
            </span>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">{measure}</th>
                  <th className="num">Engagements</th>
                  <th className="num">Eng. rate</th>
                  <th className="num">Followers</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{month.label}</td>
                  <td className="num">{int(now.reach)}</td>
                  <td className="num">{int(now.engagement)}</td>
                  <td className="num">{pct(now.rate)}</td>
                  <td className="num">{int(followersNow)}</td>
                </tr>
                <tr>
                  <td>{compare.label}</td>
                  <td className="num">{int(before?.reach)}</td>
                  <td className="num">{int(before?.engagement)}</td>
                  <td className="num">{pct(before?.rate ?? null)}</td>
                  <td className="num">{int(followersBefore)}</td>
                </tr>
                <tr className="total">
                  <td>Change</td>
                  <Change now={now.reach} before={before?.reach ?? null} />
                  <Change now={now.engagement} before={before?.engagement ?? null} />
                  <Change now={now.rate} before={before?.rate ?? null} points />
                  <Change now={followersNow} before={followersBefore} />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: isFb ? 900 : 760 }}>
          <thead>
            <tr>
              <th className="num">S.No</th>
              <th>Date of post</th>
              <th>{categorised ? 'Post category' : 'Post'}</th>
              <th className="num">{measure}</th>
              <th className="num">{isFb ? 'Reactions' : 'Likes'}</th>
              <th className="num">Comments</th>
              {isFb && <th className="num">Shares</th>}
              {isFb && <th className="num">Clicks</th>}
              <th className="num">Engagements</th>
              <th className="num">Eng. rate</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={cols} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No {platform} posts this month.
                </td>
              </tr>
            )}
            {shown.map((post, i) => {
              return (
                <tr key={`${post.id || post.url}-${i}`}>
                  <td className="num muted">{i + 1}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{post.date.split('-').reverse().join('-')}</td>
                  <CategoryCell post={post} category={categories[post.id]} categorised={categorised} onSave={(name) => saveCategory(post, name)} />
                  <td className="num">{int(base(post))}</td>
                  <td className="num">{int(post.reactions)}</td>
                  <td className="num">{int(post.comments)}</td>
                  {isFb && <td className="num">{int(post.shares)}</td>}
                  {isFb && <td className="num">{int(post.clicks)}</td>}
                  <td className="num">
                    <b>{int(post.engagement)}</b>
                  </td>
                  <td className="num">{pct(rate(post.engagement, base(post)))}</td>
                </tr>
              );
            })}
            {shown.length > 0 && (
              <tr className="total">
                <td />
                <td />
                <td>TOTAL</td>
                <td className="num">{int(now.reach)}</td>
                <td className="num">{int(now.reactions)}</td>
                <td className="num">{int(now.comments)}</td>
                {isFb && <td className="num">{int(now.shares)}</td>}
                {isFb && <td className="num">{int(now.clicks)}</td>}
                <td className="num">{int(now.engagement)}</td>
                <td className="num">{pct(now.rate)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '8px 0 0' }}>
        {isFb
          ? 'Reach is each post’s viewers (Meta’s measure for reach since it retired the old one). Engagements are reactions, comments, shares and clicks. Eng. rate = engagements ÷ reach.'
          : 'Impressions are each post’s views (Meta’s name for impressions now). Engagements are likes, comments, shares and saves. Eng. rate = engagements ÷ impressions.'}{' '}
        <span className="admin-only">
          Post categories are the imported workbook’s where it has the month, else picked by AI from the post’s text (marked AI); ✎ changes one.
        </span>{' '}
        Hover a post for its text.
      </p>
      <datalist id="post-category-options">
        {known.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}
