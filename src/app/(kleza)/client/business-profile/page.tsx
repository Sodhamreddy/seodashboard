import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzScreen } from '@/components/kleza/KzScreen';
import { clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { fromNote, gbpGap, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { lastMonthOf, periodQuery } from '@/lib/kleza/period';
import { withRanges } from '@/lib/kleza/ranges';
import { getGmbReviews, gmbFailureReason, isGmbFailure } from '@/lib/providers/gmb';
import { loadPlacesReviews, type PlacesResult } from '@/lib/providers/places';
import { ImportedGbp } from './ImportedGbp';
import { PlacesReviews } from './PlacesReviews';

export const metadata: Metadata = { title: 'Google Business Profile · Kleza Reports' };
export const dynamic = 'force-dynamic';

const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Business Profile: the reviews the app can read through the Business Profile
 * API (until Google approves that, the rating and up to five reviews per
 * listing from Google Maps), and each month's calls and website visits from the imported monthly
 * workbook or entered on Data Import, else Google's own figures for the
 * client's listings (with direction requests and profile views). Without any,
 * that view says why rather than showing numbers.
 */
export default async function BusinessProfilePage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  const [result, imported] = await Promise.all([
    getGmbReviews(ctx.domain).catch((error: unknown) => ({
      kind: 'error' as const,
      detail: String(error).slice(0, 200),
    })),
    loadImported(ctx.domain, { liveGbp: true }).then((view) => withRanges(view, period)),
  ]);
  const hasFigures = Object.keys(imported.gbp).length > 0;
  const ref = imported.from.gbp?.[period.month.key];
  const live = imported.gbpLive;
  const enterHref = `/admin/import?client=${encodeURIComponent(ctx.domain)}&view=gbp&month=${lastMonthOf(period.month)}`;
  const report = isGmbFailure(result) ? null : result;
  const reason = isGmbFailure(result) ? gmbFailureReason(result) : '';
  const failed = !report;
  // Waiting on Google's approval leaves nothing to do in Settings, so no button then.
  const waiting = isGmbFailure(result) && (result.kind === 'not-enabled' || result.kind === 'not-allowlisted');
  // Google Maps reviews stand in until Business Profile reviews can be read.
  const places: PlacesResult | null = report ? null : await loadPlacesReviews(ctx.domain);
  const mapsReviews = places?.state === 'live' ? places : null;

  const notes = [
    report
      ? { source: 'Business Profile', text: `Reviews from the listing “${report.location.title}”.` }
      : mapsReviews
        ? {
            source: 'Reviews',
            text: `Rating and up to 5 reviews per listing from Google Maps, read ${new Date(mapsReviews.places[0].readAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}. Every review and replies need Business Profile access: ${reason}`,
          }
        : { source: 'Business Profile', text: reason },
    ...(mapsReviews?.failed ?? []).map((text) => ({ source: 'Google Maps', text })),
    {
      source: 'Calls & visits',
      text: !ref
        ? gbpGap(imported, period.month)
        : ref.live
          ? `${fromNote(ref)}, ${live?.listings ?? 0} listing${live?.listings === 1 ? '' : 's'} added up. Website visits are clicks to the website from the listing.`
          : `${fromNote(ref)}. Direction requests and profile views are not among these figures${live?.state === 'live' ? '; Google’s own figures fill only months with nothing saved' : ''}.`,
    },
    ...(ref && live?.state === 'off' ? [{ source: 'Google figures', text: live.reason }] : []),
    ...workbookChecks(imported, 'gbp', period.month.key),
  ];

  const reviews = report ? (
    <>
      <div className="kstrip">
        <div className="k">
          <div className="k-l">Average rating</div>
          <div className="k-v">
            <span className="k-n">{report.summary.averageRating.toFixed(1)}</span>
            <span className="pill amber">{stars(Math.round(report.summary.averageRating))}</span>
          </div>
          <div className="k-f">
            <span>{report.summary.total} reviews</span>
          </div>
        </div>
        <div className="k">
          <div className="k-l">Reviews</div>
          <div className="k-v">
            <span className="k-n">{report.summary.total.toLocaleString('en-US')}</span>
          </div>
          <div className="k-f">
            <span>Latest {report.reviews.length} loaded</span>
          </div>
        </div>
        <div className="k">
          <div className="k-l">Response rate</div>
          <div className="k-v">
            <span className="k-n">{report.summary.responseRate.toFixed(0)}%</span>
          </div>
          <div className="k-f">
            <span>{report.summary.replied} replied</span>
          </div>
        </div>
        <div className="k">
          <div className="k-l">Awaiting a reply</div>
          <div className="k-v">
            <span className="k-n">{report.summary.unreplied}</span>
            {report.summary.urgentUnreplied > 0 && <span className="bd bad">{report.summary.urgentUnreplied} at ≤3★</span>}
          </div>
          <div className="k-f">
            <Link href="/gmb-reviews">Reply to reviews</Link>
          </div>
        </div>
      </div>

      <div className="split">
        <KzCard title="Recent reviews" sub={report.location.title}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Reviewer</th>
                  <th>Rating</th>
                  <th>Date</th>
                  <th>Review</th>
                  <th>Reply</th>
                </tr>
              </thead>
              <tbody>
                {report.reviews.slice(0, 15).map((review) => (
                  <tr key={review.reviewId}>
                    <td>{review.reviewer}</td>
                    <td style={{ color: '#B45309', whiteSpace: 'nowrap' }}>{stars(review.rating)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{day(review.createdAt)}</td>
                    <td style={{ maxWidth: 420 }}>{review.comment ? review.comment.slice(0, 180) + (review.comment.length > 180 ? '…' : '') : <span className="muted">No text</span>}</td>
                    <td>{review.reply ? <span className="pill green">Replied</span> : <span className="pill amber">Waiting</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </KzCard>
        <KzCard title="Rating breakdown" sub={`${report.summary.total} reviews`}>
          <KzHBars
            color="#B45309"
            rows={[5, 4, 3, 2, 1].map((n) => ({ label: `${n} star${n === 1 ? '' : 's'}`, value: report.summary.distribution[n - 1] ?? 0 }))}
          />
        </KzCard>
      </div>
    </>
  ) : mapsReviews ? (
    <PlacesReviews result={mapsReviews} />
  ) : (
    <KzNotConnected
      title="Business Profile reviews are not available"
      // Settings is where a missing listing is picked; while only Google's approval is awaited there is nothing to do there.
      action={waiting && !places?.reason.includes('Settings → Client setup') ? undefined : { href: `/settings?client=${encodeURIComponent(ctx.domain)}`, label: 'Open Settings' }}
    >
      {reason} {places?.reason ? `Meanwhile: ${places.reason}` : ''}
    </KzNotConnected>
  );

  const calls = hasFigures ? (
    <ImportedGbp view={imported} period={period} domain={ctx.domain} />
  ) : (
    <KzNotConnected title="No calls or website visits yet" action={{ href: enterHref, label: 'Enter figures' }}>
      {gbpGap(imported, period.month)}
    </KzNotConnected>
  );

  return (
    <>
      <KzClientBar
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        name={ctx.name}
        live={!failed || Boolean(ref) || Boolean(mapsReviews)}
        month={period.month}
        compare={period.compare}
        options={period.options}
        showPeriod={hasFigures}
      />
      <KzScreen
        title="Google Business Profile"
        subtitle={report ? `${report.location.title} · reviews` : 'Calls and website visits from the Google listing'}
        notes={notes}
        // The workbook's GMB Report table, as the client was sent it, opens first when it covers the month.
        views={(hasFigures && !report) || ref ? ['Calls & visits', 'Reviews'] : ['Reviews', 'Calls & visits']}
        panels={(hasFigures && !report) || ref ? [calls, reviews] : [reviews, calls]}
      />
      <KzAnalystDrawer tab="Google Business Profile" query={`client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`} />
    </>
  );
}
