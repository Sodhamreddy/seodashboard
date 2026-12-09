/**
 * Business Profile · Reviews from Google Maps (Places API): each of the
 * client's listings with its star rating, review count and the up-to-five
 * reviews Google returns, by relevance. Shown until Business Profile access
 * brings every review and replies. Reviewer names link to their Google Maps
 * profiles, as Google asks of anyone showing its reviews.
 * Server component.
 */
import { KzCard } from '@/components/kleza/KzBlocks';
import type { PlacesResult } from '@/lib/providers/places';

const stars = (rating: number) => '★'.repeat(Math.round(rating)) + '☆'.repeat(5 - Math.round(rating));
const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export function PlacesReviews({ result }: { result: PlacesResult }) {
  const { places } = result;
  const total = places.reduce((sum, p) => sum + p.count, 0);
  const rated = places.filter((p) => p.rating != null && p.count > 0);
  // Across listings, the average weighs each listing by its number of reviews.
  const average = rated.length ? rated.reduce((sum, p) => sum + (p.rating ?? 0) * p.count, 0) / rated.reduce((sum, p) => sum + p.count, 0) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kstrip">
        <div className="k">
          <div className="k-l">Average rating</div>
          <div className="k-v">
            <span className="k-n">{average == null ? '—' : average.toFixed(1)}</span>
            {average != null && <span className="pill amber">{stars(average)}</span>}
          </div>
          <div className="k-f">
            <span>{places.length === 1 ? 'On Google' : `Across ${places.length} listings`}</span>
          </div>
        </div>
        <div className="k">
          <div className="k-l">Reviews on Google</div>
          <div className="k-v">
            <span className="k-n">{total.toLocaleString('en-US')}</span>
          </div>
          <div className="k-f">
            <span>All time, with or without text</span>
          </div>
        </div>
      </div>

      {places.map((p) => (
        <KzCard
          key={p.id}
          title={p.name}
          sub={`${p.address}${p.rating != null ? ` · ${p.rating.toFixed(1)} ★ from ${p.count.toLocaleString('en-US')} reviews` : ''}`}
          right={
            p.mapsUri ? (
              <a className="btn sm" href={p.mapsUri} target="_blank" rel="noopener noreferrer">
                Open on Google Maps
              </a>
            ) : undefined
          }
        >
          {p.reviews.length ? (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Reviewer</th>
                    <th>Rating</th>
                    <th>Date</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {p.reviews.map((r, i) => (
                    <tr key={`${r.uri || r.author}-${i}`}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {r.authorUri ? (
                          <a href={r.authorUri} target="_blank" rel="noopener noreferrer">
                            {r.author}
                          </a>
                        ) : (
                          r.author
                        )}
                      </td>
                      <td style={{ color: '#B45309', whiteSpace: 'nowrap' }}>{stars(r.rating)}</td>
                      <td style={{ whiteSpace: 'nowrap' }} title={day(r.publishTime)}>
                        {r.relative || day(r.publishTime)}
                      </td>
                      <td style={{ maxWidth: 520 }}>{r.text ? r.text.slice(0, 280) + (r.text.length > 280 ? '…' : '') : <span className="muted">No text</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Google returned no reviews for this listing.
            </p>
          )}
        </KzCard>
      ))}

      <p className="foot-note" style={{ margin: 0 }}>
        Reviews from Google Maps. Google returns up to 5 per listing, chosen by relevance; every review, and replying to them, comes with Business
        Profile access.
      </p>
    </div>
  );
}
