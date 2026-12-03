/**
 * Social Media · All platforms: the monthly workbook's SM Insights tab —
 * Facebook, Instagram, X, LinkedIn, TikTok and YouTube — for the reporting
 * month against the comparison month, with post categories, boosted posts and
 * the Facebook ads spend. Server component.
 */
import Link from 'next/link';
import { KzCard, KzKpiStrip, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars } from '@/components/kleza/KzCharts';
import { importGap, importedMetric, platformOf, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change, formatValue } from '@/lib/kleza/metrics';
import type { Period } from '@/lib/kleza/period';
import type { SocialMonthImport } from '@/lib/kleza/workbook';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));
const sum = (values: (number | null)[]) => (values.some((v) => v != null) ? values.reduce<number>((s, v) => s + (v ?? 0), 0) : null);

export function socialImportKpis(view: ImportedView, period: Period) {
  const m = (key: string, label: string, pick: (r: SocialMonthImport) => number | null) =>
    importedMetric(key, label, 'Social (workbook)', view.social, pick, period);
  return [
    m('allEng', 'Engagements · all platforms', (r) => sum(r.platforms.map((p) => p.engagements))),
    m('allReach', 'Reach + impressions', (r) => sum(r.platforms.map((p) => p.reach))),
    m('allFollowers', 'Followers · all platforms', (r) => sum(r.platforms.map((p) => p.followers))),
    m('allPosts', 'Posts published', (r) => r.platforms.reduce((s, p) => s + p.posts.length, 0)),
    m('boosted', 'Boosted posts', (r) => r.boosted.length),
  ];
}

export function ImportedSocial({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const { month, compare } = period;
  const cur = view.social[month.key];
  if (!cur?.platforms.length) {
    return (
      <KzNotConnected title={`No social workbook figures for ${month.label}`} action={{ href: `/admin/import?client=${encodeURIComponent(domain)}`, label: 'Open Data Import' }}>
        {importGap('social', view.social, month)}
      </KzNotConnected>
    );
  }
  const prev = view.social[compare.key];
  const platforms = cur.platforms.map((p) => p.platform);
  const kpis = socialImportKpis(view, period);

  const categories = new Map<string, { eng: number; reach: number; posts: number }>();
  for (const p of cur.platforms) {
    for (const post of p.posts) {
      const key = post.category || 'Uncategorised';
      const entry = categories.get(key) ?? { eng: 0, reach: 0, posts: 0 };
      entry.eng += post.engagements ?? 0;
      entry.reach += post.reach ?? 0;
      entry.posts += 1;
      categories.set(key, entry);
    }
  }
  const topCategories = [...categories.entries()].sort((a, b) => b[1].eng - a[1].eng).slice(0, 8);
  const posts = cur.platforms
    .flatMap((p) => p.posts.map((post) => ({ ...post, measure: p.measure })))
    .sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <KzKpiStrip metrics={kpis} compareShort={compare.short} />

      <KzCard title="Platforms" sub={`${month.label} vs ${compare.label} · Facebook and X report reach; Instagram, LinkedIn, TikTok and YouTube report impressions`}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Platform</th>
                <th className="num">Followers</th>
                <th className="num">Posts</th>
                <th className="num">Reach / impr.</th>
                <th className="num">Engagements</th>
                <th className="num">{compare.short}</th>
                <th className="num">Change</th>
                <th className="num">Eng. rate</th>
              </tr>
            </thead>
            <tbody>
              {cur.platforms.map((p) => {
                const before = platformOf(prev, p.platform);
                const delta = change({ value: p.engagements, prev: before?.engagements ?? null, format: 'int', better: 'up' });
                return (
                  <tr key={p.platform}>
                    <td>
                      <b>{p.platform}</b>
                    </td>
                    <td className="num">
                      {n(p.followers)}
                      {before?.followers != null && p.followers != null && p.followers !== before.followers && (
                        <span className="muted"> ({p.followers > before.followers ? '+' : ''}{n(p.followers - before.followers)})</span>
                      )}
                    </td>
                    <td className="num">{p.posts.length}</td>
                    <td className="num">
                      {n(p.reach)} <span className="muted">{p.measure === 'reach' ? 'reach' : 'impr.'}</span>
                    </td>
                    <td className="num">
                      <b>{n(p.engagements)}</b>
                    </td>
                    <td className="num">{n(before?.engagements)}</td>
                    <td className="num">{delta ? <span className={`chg ${delta.tone}`}>{delta.text}</span> : <span className="chg flat">—</span>}</td>
                    <td className="num">{p.rate == null ? '—' : `${p.rate.toFixed(1)}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </KzCard>

      <div className="grid g2">
        <KzCard title="Engagements by platform" sub={`${compare.short} against ${month.short}`}>
          <KzBarChart
            label="Engagements by platform"
            categories={platforms.filter((p) => platformOf(cur, p)?.engagements != null)}
            series={[
              { name: compare.label, values: platforms.filter((p) => platformOf(cur, p)?.engagements != null).map((p) => platformOf(prev, p)?.engagements ?? null) },
              { name: month.label, values: platforms.filter((p) => platformOf(cur, p)?.engagements != null).map((p) => platformOf(cur, p)?.engagements ?? null) },
            ]}
          />
        </KzCard>
        <KzCard title="Reach and impressions by platform" sub={`${compare.short} against ${month.short}`}>
          <KzBarChart
            label="Reach and impressions by platform"
            categories={platforms}
            series={[
              { name: compare.label, values: platforms.map((p) => platformOf(prev, p)?.reach ?? null) },
              { name: month.label, values: platforms.map((p) => platformOf(cur, p)?.reach ?? null) },
            ]}
          />
        </KzCard>
      </div>

      <div className="grid g2">
        <KzCard title="What worked: post categories" sub={`${month.label} · engagements across platforms, top ${topCategories.length}`}>
          <KzHBars
            rows={topCategories.map(([label, v]) => ({
              label,
              value: v.eng,
              display: `${n(v.eng)} · ${v.posts} post${v.posts === 1 ? '' : 's'}`,
            }))}
          />
        </KzCard>
        <KzCard
          title="Boosted posts"
          sub={`${month.label} · ${cur.boosted.length} boosted${cur.fbAds?.amount != null ? ` · Facebook ads ${cur.fbAds.currency} ${n(cur.fbAds.amount)}, ${n(cur.fbAds.likes)} likes` : ''}`}
        >
          {cur.boosted.length ? (
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 0 }}>
                <thead>
                  <tr>
                    <th>Post</th>
                    <th>Platform</th>
                    <th className="num">Reach</th>
                    <th className="num">Budget{cur.fbAds?.currency ? ` (${cur.fbAds.currency})` : ''}</th>
                  </tr>
                </thead>
                <tbody>
                  {cur.boosted.map((b, i) => (
                    <tr key={`${b.post}-${i}`}>
                      <td>{b.post}</td>
                      <td>{b.platform}</td>
                      <td className="num">{n(b.reach)}</td>
                      <td className="num">{n(b.budget)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="foot-note" style={{ margin: 0 }}>
              No boosted posts recorded for {month.label}.
            </p>
          )}
        </KzCard>
      </div>

      <KzCard title="Posts" sub={`${month.label} · ${posts.length} posts across ${cur.platforms.length} platforms, most engaging first`}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Platform</th>
                <th>Post category</th>
                <th className="num">Reach / impr.</th>
                <th className="num">Reactions</th>
                <th className="num">Engagements</th>
                <th className="num">Eng. rate</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post, i) => (
                <tr key={`${post.platform}-${post.date}-${i}`}>
                  <td style={{ whiteSpace: 'nowrap' }}>{post.date ? post.date.slice(5).replace('-', '/') : '—'}</td>
                  <td>{post.platform}</td>
                  <td>{post.category}</td>
                  <td className="num">{n(post.reach)}</td>
                  <td className="num">{n(post.reactions)}</td>
                  <td className="num">{n(post.engagements)}</td>
                  <td className="num">
                    {post.reach && post.engagements != null ? formatValue((post.engagements / post.reach) * 100, 'pct') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>

      <p className="foot-note" style={{ margin: 0 }}>
        From {provenance(view.from.social?.[month.key])} · <Link href={`/admin/import?client=${encodeURIComponent(domain)}`}>Data Import</Link>
      </p>
    </div>
  );
}
