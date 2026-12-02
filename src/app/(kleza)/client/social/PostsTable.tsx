'use client';

/** The month's Facebook and Instagram posts: platform filter and sort. */
import { useMemo, useState } from 'react';
import type { SocialPost } from '@/lib/providers/meta';

type Sort = 'engagement' | 'date' | 'comments';

export function PostsTable({ posts }: { posts: SocialPost[] }) {
  const [platform, setPlatform] = useState<'All' | SocialPost['platform']>('All');
  const [sort, setSort] = useState<Sort>('engagement');

  const shown = useMemo(
    () =>
      posts
        .filter((post) => platform === 'All' || post.platform === platform)
        .slice()
        .sort((a, b) => (sort === 'date' ? b.date.localeCompare(a.date) : sort === 'comments' ? b.comments - a.comments : b.engagement - a.engagement)),
    [posts, platform, sort],
  );

  return (
    <>
      <div className="ct-bar">
        <div className="chip-row" role="tablist" aria-label="Platform">
          {(['All', 'Facebook', 'Instagram'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={platform === option}
              className={platform === option ? 'chip-b on' : 'chip-b'}
              onClick={() => setPlatform(option)}
            >
              {option} <span style={{ opacity: 0.7 }}>{option === 'All' ? posts.length : posts.filter((p) => p.platform === option).length}</span>
            </button>
          ))}
        </div>
        <div className="ct-tools">
          <select aria-label="Sort posts" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="engagement">Sort: Engagement</option>
            <option value="date">Sort: Newest</option>
            <option value="comments">Sort: Comments</option>
          </select>
        </div>
      </div>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 760 }}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Platform</th>
              <th>Post</th>
              <th className="num">Reactions / likes</th>
              <th className="num">Comments</th>
              <th className="num">Shares</th>
              <th className="num">Engagement</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No posts this month.
                </td>
              </tr>
            )}
            {shown.map((post, i) => (
              <tr key={`${post.url}-${i}`}>
                <td style={{ whiteSpace: 'nowrap' }}>{post.date.slice(5).replace('-', '/')}</td>
                <td>
                  <span className={post.platform === 'Facebook' ? 'pill blue' : 'pill violet'}>{post.platform}</span>
                </td>
                <td style={{ maxWidth: 380 }}>
                  {post.url ? (
                    <a href={post.url} target="_blank" rel="noopener">
                      {post.text || <span className="muted">({post.type})</span>}
                    </a>
                  ) : (
                    post.text || <span className="muted">({post.type})</span>
                  )}
                </td>
                <td className="num">{post.reactions.toLocaleString('en-US')}</td>
                <td className="num">{post.comments.toLocaleString('en-US')}</td>
                <td className="num">{post.platform === 'Instagram' ? <span className="muted">—</span> : post.shares.toLocaleString('en-US')}</td>
                <td className="num">
                  <b>{post.engagement.toLocaleString('en-US')}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
