/**
 * The month's boosted posts, as the workbook's "Fb Boost Ad" table lists
 * them: each ad that ran a post of the client's Page or Instagram, with the
 * people it reached and what it spent in the month, from Meta Ads.
 *
 * Scanning every ad account takes Meta several seconds the first time in a
 * month, so the page streams this table in behind a fallback (Suspense).
 */
import { KzNotConnected } from '@/components/kleza/KzBlocks';
import { loadBoosts } from '@/lib/kleza/data';
import type { Month } from '@/lib/kleza/period';
import type { MetaPage, SocialPost } from '@/lib/providers/meta';

const money = (value: number, currency: string) =>
  value.toLocaleString('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function BoostedPosts({
  page,
  month,
  posts,
  categories,
}: {
  page: MetaPage;
  month: Month;
  posts: SocialPost[];
  /** Post category by post id, from the workbook: the workbook's "Type Of Post". */
  categories: Record<string, string>;
}) {
  const scan = await loadBoosts(page, month).catch((error: unknown) => ({
    ads: [],
    accounts: 0,
    failed: 0,
    error: error instanceof Error ? error.message : 'unknown error',
  }));
  if (scan.error) {
    return <KzNotConnected title="Boosted posts are not available">{scan.error}</KzNotConnected>;
  }
  const partial =
    scan.failed > 0
      ? ` ${scan.failed} of ${scan.accounts} ad accounts did not answer, so this list may be missing ads; reload to ask again.`
      : '';
  if (!scan.ads.length) {
    return (
      <p className="foot-note" style={{ margin: 0 }}>
        No boosted posts ran in {month.label} in the {scan.accounts} Meta ad account{scan.accounts === 1 ? '' : 's'} Kleza Reports can read.{partial}
      </p>
    );
  }

  /*
   * The post an ad runs: a Facebook post by its id, an Instagram post by its
   * media id. A post from before these months is known only by the ad's name,
   * which Meta writes as `Post: "…"` or `Instagram post: …`.
   */
  const rows = [...scan.ads]
    .sort((a, b) => b.reach - a.reach)
    .map((ad) => {
      const fb = posts.find((post) => post.platform === 'Facebook' && post.id === ad.storyId);
      const ig = fb ? undefined : posts.find((post) => post.platform === 'Instagram' && post.id === ad.igMediaId);
      const fromInstagram = /^Instagram post:/i.test(ad.name);
      const name = ad.name.replace(/^(Instagram post|Post):\s*/i, '').replace(/^"(.*)"$/, '$1');
      return { ad, post: fb ?? ig, name, platform: ig || (!fb && fromInstagram) ? 'Instagram' : 'Facebook' };
    });
  const currencies = new Set(scan.ads.map((ad) => ad.currency));
  const one = currencies.size === 1 ? [...currencies][0] : null;
  const reach = scan.ads.reduce((sum, ad) => sum + ad.reach, 0);
  const spend = scan.ads.reduce((sum, ad) => sum + ad.spend, 0);

  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th className="num">S.No</th>
              <th>Boosted post</th>
              <th>Platform</th>
              <th className="num">Reach</th>
              <th className="num">Budget spent{one ? ` (${one})` : ''}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ ad, post, name, platform }, i) => (
              <tr key={ad.adId}>
                <td className="num muted">{i + 1}</td>
                <td style={{ maxWidth: 380 }}>
                  {post ? (
                    <>
                      {post.url ? (
                        <a href={post.url} target="_blank" rel="noopener" title={post.text || undefined}>
                          {categories[post.id] ?? (post.text.slice(0, 90) || `(${post.type})`)}
                        </a>
                      ) : (
                        categories[post.id] ?? (post.text.slice(0, 90) || `(${post.type})`)
                      )}{' '}
                      <span className="muted">· posted {post.date.split('-').reverse().join('-')}</span>
                    </>
                  ) : (
                    name
                  )}
                </td>
                <td>
                  <span className={platform === 'Facebook' ? 'pill blue' : 'pill violet'}>{platform}</span>
                </td>
                <td className="num">{ad.reach.toLocaleString('en-US')}</td>
                <td className="num">{money(ad.spend, ad.currency)}</td>
              </tr>
            ))}
            <tr className="total">
              <td />
              <td>TOTAL</td>
              <td />
              <td className="num">{reach.toLocaleString('en-US')}</td>
              <td className="num">{one ? money(spend, one) : '—'}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '8px 0 0' }}>
        Reach and spend in {month.label} only, from Meta Ads ({scan.accounts} ad account{scan.accounts === 1 ? '' : 's'} read). An ad whose post was published
        earlier shows the ad’s name.{partial}
      </p>
    </>
  );
}
