import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzScreen } from '@/components/kleza/KzScreen';
import { loadClientContext } from '@/lib/kleza/data';
import { periodQuery, resolvePeriod } from '@/lib/kleza/period';
import { getGmbReviews, gmbFailureReason, isGmbFailure } from '@/lib/providers/gmb';

export const metadata: Metadata = { title: 'Google Business Profile · Kleza Reports' };
export const dynamic = 'force-dynamic';

const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Business Profile: the reviews the app can already read through the Business
 * Profile API. Calls, website visits and directions come from the separate
 * Business Profile Performance API, which is not wired, so that view says so
 * rather than showing numbers.
 */
export default async function BusinessProfilePage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = resolvePeriod(searchParams);
  const ctx = await loadClientContext();
  const result = await getGmbReviews(ctx.domain).catch((error: unknown) => ({
    kind: 'error' as const,
    detail: String(error).slice(0, 200),
  }));
  const report = isGmbFailure(result) ? null : result;
  const reason = isGmbFailure(result) ? gmbFailureReason(result) : '';
  const failed = !report;

  const notes = [
    report
      ? { source: 'Business Profile', text: `Reviews from the listing “${report.location.title}”.` }
      : { source: 'Business Profile', text: reason },
    {
      source: 'Business Profile',
      text: 'Calls, website visits and direction requests need the Business Profile Performance API, which is not connected yet.',
    },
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
            <Link href="/gmb-reviews">Reply in Reviews</Link>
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
  ) : (
    <KzNotConnected title="Business Profile reviews are not available" action={{ href: '/settings', label: 'Open Settings' }}>
      {reason}
    </KzNotConnected>
  );

  const calls = (
    <KzNotConnected title="Calls, visits and directions are not connected">
      These come from Google’s Business Profile Performance API, which this app does not call yet. Once it does, this view
      shows calls, website visits and direction requests for {period.month.label} against {period.compare.label}.
    </KzNotConnected>
  );

  return (
    <>
      <KzClientBar
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        name={ctx.name}
        live={!failed}
        month={period.month}
        compare={period.compare}
        options={period.options}
        showPeriod={false}
      />
      <KzScreen
        title="Google Business Profile"
        subtitle={report ? `${report.location.title} · reviews` : 'Reviews, calls and visits from the Google listing'}
        notes={notes}
        views={['Reviews', 'Calls & visits']}
        panels={[reviews, calls]}
      />
      <KzAnalystDrawer tab="Google Business Profile" query={`client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`} />
    </>
  );
}
