import type { Metadata } from 'next';
import { Suspense } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpiStrip, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen } from '@/components/kleza/KzScreen';
import { buildBrief, clientPeriod, loadClientContext, loadSocial, periodMonths, socialFromWorkbook, socialMetrics, warmOtherClients } from '@/lib/kleza/data';
import { provenance, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { periodQuery, chartLabel } from '@/lib/kleza/period';
import { aiCategoriesReady, savedCategories } from '@/lib/kleza/post-category-ai';
import { knownCategories, mergeCategories, postCategories } from '@/lib/kleza/post-categories';
import { withRanges } from '@/lib/kleza/ranges';
import { BoostedPosts } from './BoostedPosts';
import { ImportedSocial } from './ImportedSocial';
import { PagePicker } from './PagePicker';
import { lockedClient } from '@/lib/viewer';
import { PostsTable, type PostsMonth } from './PostsTable';

export const metadata: Metadata = { title: 'Social Media · Kleza Reports' };
export const dynamic = 'force-dynamic';

const n = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString('en-US'));

/**
 * Social Media: the client's Facebook Page and its linked Instagram Business
 * account, month against month, from the Meta Graph API (lib/providers/meta);
 * and, from the imported monthly workbook, every platform it records (X,
 * LinkedIn, TikTok, YouTube too) with post categories and boosted posts.
 */
export default async function SocialPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  // A client login: the figures only, with no page picking or AI category runs.
  const locked = await lockedClient();
  warmOtherClients(ctx, period);
  const [social, imported] = await Promise.all([loadSocial(ctx.domain, periodMonths(period)), loadImported(ctx.domain).then((view) => withRanges(view, period))]);
  const { month, compare } = period;
  const hasImport = Object.keys(imported.social).length > 0;
  // Live first: the workbook's platforms only for a month Meta has nothing for.
  const monthImported = socialFromWorkbook(social, imported, month);
  // A client login is not offered an "All platforms" view with nothing in it for the month.
  const showAll = hasImport && (!locked || Boolean(imported.social[month.key]?.platforms.length));
  const allPlatforms = <ImportedSocial view={imported} period={period} domain={ctx.domain} />;
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={social.status === 'live' || Boolean(imported.social[month.key])}
      month={month}
      compare={compare}
      options={period.options}
    />
  );

  if (social.status !== 'live' || !social.page) {
    return (
      <>
        {bar}
        <KzScreen
          title="Social Media"
          subtitle={hasImport ? 'Every platform in the monthly workbook, month against month' : 'Facebook and Instagram, month against month'}
          notes={[
            { source: 'Social', text: social.note },
            ...(monthImported
              ? [
                  { source: 'All platforms', text: `${month.label} from the imported workbook’s SM Insights tab (${provenance(imported.from.social?.[month.key])}), since Meta has no figures for it.` },
                  ...workbookChecks(imported, 'social', month.key),
                ]
              : []),
          ]}
          views={hasImport && !locked ? ['All platforms', 'Connect Facebook'] : undefined}
          panels={[
            ...(hasImport
              ? [
                  <div key="all" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Why the live figures are missing, said where the admin looks first rather than only in the notes. */}
                    {!locked && (
                      <div className="set-notice warn admin-only" role="status">
                        <b>Facebook and Instagram figures are not coming through.</b> {social.note}
                      </div>
                    )}
                    {allPlatforms}
                  </div>,
                ]
              : []),
            <div key="nc" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <KzNotConnected title="Social media is not connected for this client">{social.note}</KzNotConnected>
              {social.pages.length > 0 && !locked && <PagePicker clientId={ctx.client?.id ?? null} clientName={ctx.name} pages={social.pages} />}
            </div>,
          ]}
        />
        <KzAnalystDrawer tab="Social Media" query={query} />
      </>
    );
  }

  const page = social.page;
  const sm = socialMetrics(social, period);
  const kpis = [sm.engagements, sm.views, sm.igReach, sm.newFollows, sm.visits];
  const cur = social.byKey[month.key];
  const labels = period.trail.map((m) => m.short);
  const at = (pick: (r: NonNullable<typeof cur>) => number | null) => period.trail.map((m) => {
    const r = social.byKey[m.key];
    return r ? pick(r) : null;
  });
  const brief = buildBrief(kpis, period);

  const summary = (
    <>
      <KzKpiStrip metrics={kpis} compareShort={compare.short} />
      <div className="split">
        <KzChipCard
          title="Social trend"
          sub={chartLabel(period)}
          chips={['Engagements', 'Views', ...(page.instagram ? ['Instagram reach'] : [])]}
          panels={[
            <KzLineChart
              key="e"
              label="Engagements by platform"
              labels={labels}
              series={[
                { name: 'Facebook post engagements', values: at((r) => r.facebook.engagements) },
                ...(page.instagram ? [{ name: 'Instagram interactions', values: at((r) => r.instagram?.interactions ?? null) }] : []),
              ]}
            />,
            <KzLineChart
              key="v"
              label="Views by platform"
              labels={labels}
              series={[
                { name: 'Facebook views', values: at((r) => r.facebook.views) },
                ...(page.instagram ? [{ name: 'Instagram views', values: at((r) => r.instagram?.views ?? null) }] : []),
              ]}
            />,
            ...(page.instagram
              ? [<KzLineChart key="r" label="Instagram reach" labels={labels} series={[{ name: 'Instagram reach', values: at((r) => r.instagram?.reach ?? null) }]} />]
              : []),
          ]}
        />
        <aside className="ins" aria-label={month.months.length > 1 ? 'The period in brief' : 'This month in brief'}>
          <div className="ins-h">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
            </svg>
            {month.months.length > 1 ? 'The period in brief' : 'This month in brief'}
            <span className="pill amber admin-only" style={{ marginLeft: 'auto' }}>
              Auto draft
            </span>
          </div>
          <p>{brief.text}</p>
          {cur && cur.posts.length > 0 && (
            <>
              <div className="ins-k">Top post</div>
              <ul className="ins-l">
                <li>
                  <span className="dotb" />
                  <span>
                    {cur.posts[0].platform} · {cur.posts[0].date.slice(5).replace('-', '/')} · {n(cur.posts[0].engagement)} engagements —{' '}
                    {(() => {
                      // Cut at a word, not mid-word, with an ellipsis when shortened.
                      const text = cur.posts[0].text.trim();
                      if (!text) return cur.posts[0].type;
                      if (text.length <= 110) return text;
                      return `${text.slice(0, 110).replace(/\s+\S*$/, '')}…`;
                    })()}
                  </span>
                </li>
              </ul>
            </>
          )}
          <div className="ins-a">
            <KzAskButton answer="social" />
          </div>
        </aside>
      </div>
      {cur && (
        <div className="grid g2">
          <KzCard title={`Facebook · ${page.name}`} sub={`${month.label} · ${n(cur.facebook.followers)} followers`}>
            <KzHBars
              rows={[
                { label: 'Post engagements', value: cur.facebook.engagements },
                { label: 'Views', value: cur.facebook.views },
                { label: 'Page visits', value: cur.facebook.pageVisits },
                { label: 'Reactions', value: cur.facebook.reactions },
                { label: 'Video views', value: cur.facebook.videoViews },
                { label: 'New follows', value: cur.facebook.newFollows },
              ]}
            />
          </KzCard>
          {cur.instagram ? (
            <KzCard title={`Instagram · @${page.instagram?.username}`} sub={`${month.label} · ${n(cur.instagram.followers)} followers`}>
              <KzHBars
                color="#6D28D9"
                rows={[
                  { label: 'Reach', value: cur.instagram.reach },
                  { label: 'Views', value: cur.instagram.views },
                  { label: 'Interactions', value: cur.instagram.interactions },
                  { label: 'Accounts engaged', value: cur.instagram.accountsEngaged },
                  { label: 'Likes', value: cur.instagram.likes },
                  { label: 'Shares', value: cur.instagram.shares },
                  { label: 'Saves', value: cur.instagram.saves },
                  { label: 'Profile views', value: cur.instagram.profileViews },
                ]}
              />
            </KzCard>
          ) : (
            <KzNotConnected title="No Instagram account linked">
              Link the client’s Instagram Business account to the Facebook Page “{page.name}” and it appears here.
            </KzNotConnected>
          )}
        </div>
      )}
    </>
  );

  // The month and its comparison, as the workbook sets them side by side.
  const saved = await savedCategories(ctx.domain);
  const postsMonth = (m: typeof month): PostsMonth => {
    const r = social.byKey[m.key];
    return {
      key: m.key,
      label: m.label,
      short: m.months.length > 1 ? m.short : m.label.replace(/^(\w{3})\w*/, '$1'),
      posts: r?.posts ?? null,
      followers: { Facebook: r?.facebook.followers ?? null, Instagram: r?.instagram?.followersEnd ?? null },
      categories: mergeCategories(r?.posts ?? [], postCategories(r?.posts ?? [], imported.social[m.key]), saved),
    };
  };
  const shownMonths = [postsMonth(month), postsMonth(compare)];
  const posts = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <KzCard title="Posts" sub={`${month.label} against ${compare.label} · Facebook${page.instagram ? ' and Instagram' : ''}`}>
        <PostsTable
          month={shownMonths[0]}
          compare={shownMonths[1]}
          hasInstagram={Boolean(page.instagram)}
          domain={ctx.domain}
          known={knownCategories(imported, saved)}
          aiReady={aiCategoriesReady() && !locked}
        />
      </KzCard>
      <KzCard title={`Boosted posts · ${month.label}`} sub="Meta Ads · Facebook and Instagram">
        <Suspense fallback={<p className="foot-note" style={{ margin: 0 }}>Reading boosted posts from Meta Ads…</p>}>
          <BoostedPosts
            page={page}
            month={month}
            posts={[...(cur?.posts ?? []), ...(social.byKey[compare.key]?.posts ?? [])]}
            categories={Object.fromEntries(
              Object.entries({ ...shownMonths[1].categories, ...shownMonths[0].categories }).map(([id, category]) => [id, category.name]),
            )}
          />
        </Suspense>
      </KzCard>
    </div>
  );

  return (
    <>
      {bar}
      <KzScreen
        title="Social Media"
        subtitle={`Facebook “${page.name}”${page.instagram ? ` · Instagram @${page.instagram.username}` : ''}`}
        notes={[
          { source: 'Social', text: `Read live from Facebook Page ${page.id}.` },
          {
            source: 'Metrics',
            text: 'Facebook Page reach is no longer offered by Meta; views and engagements are. A post’s reach is its viewers, and engagement rate is engagements ÷ reach (÷ impressions, Meta’s views, on Instagram). Instagram reach is unique accounts for the month.',
          },
          { source: 'Boosted posts', text: 'From Meta Ads: every ad account the Meta connection can read, ads that ran this client’s Page or Instagram posts in the month.' },
          ...(monthImported
            ? [
                { source: 'All platforms', text: `${month.label} from the imported workbook’s SM Insights tab (${provenance(imported.from.social?.[month.key])}), since Meta has no figures for it.` },
                ...workbookChecks(imported, 'social', month.key),
              ]
            : []),
        ]}
        // The month's report uses the workbook when it covers the month, so open on it.
        views={monthImported ? ['All platforms', 'Meta summary', 'Meta posts'] : showAll ? ['Summary', 'Posts', 'All platforms'] : ['Summary', 'Posts']}
        panels={monthImported ? [allPlatforms, summary, posts] : showAll ? [summary, posts, allPlatforms] : [summary, posts]}
      />
      <KzAnalystDrawer tab="Social Media" query={query} />
    </>
  );
}
