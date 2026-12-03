/**
 * One platform from the workbook's SM Insights tab, laid out for the screen:
 * the summary box as four tiles (this month, the month before as the block
 * records it, and the sheet's own change), the top posts and boosted posts as
 * ranked bars, Facebook Ads as three figures, and the full post table — as
 * the workbook lists it — folded underneath. Same figures as the sheet and
 * the report; only the layout differs. Server component.
 */
import { KzCard, KzDirection } from '@/components/kleza/KzBlocks';
import { KZ_COLORS } from '@/components/kleza/KzCharts';
import { KzPlatformPosts, followerLine } from '@/components/kleza/KzSheets';
import type { Month } from '@/lib/kleza/period';
import { pctChange, type PlatformSheet } from '@/lib/kleza/sheets';

const int = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(2)}%`);

/** A summary-box figure as a tile: the month, the month before, and the sheet's change row. */
function Tile({ label, now, before, prevShort, rate = false }: { label: string; now: number | null; before: number | null; prevShort: string; rate?: boolean }) {
  const show = rate ? pct : int;
  // The change row as the sheet works it out: points for E.Rate, percent otherwise, two decimals.
  const delta = now != null && before != null ? (rate ? now - before : pctChange(now, before)) : null;
  const direction = delta == null || delta === 0 ? 'flat' : delta > 0 ? 'up' : 'down';
  const tone = direction === 'up' ? 'good' : direction === 'down' ? 'bad' : 'flat';
  return (
    <div className="k">
      <div className="k-l">{label}</div>
      <div className="k-v">
        <span className="k-n">{show(now)}</span>
        {delta != null && (
          <span className={`bd ${tone}`}>
            {direction === 'up' ? '▲' : direction === 'down' ? '▼' : ''} {Math.abs(delta).toFixed(2)}
            {rate ? ' pts' : '%'}
          </span>
        )}
      </div>
      <div className="k-f">
        <span>
          {prevShort}: {show(before)}
        </span>
        {delta != null && <KzDirection direction={direction} tone={tone} />}
      </div>
    </div>
  );
}

/** Ranked bars: one hue, the longest row fills the track, the figure in text beside it. */
function RankBars({ rows, color = KZ_COLORS[0] }: { rows: { label: string; hint: string; value: number; display: string }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r, i) => (
        <div key={`${r.label}-${i}`} className="hb" title={`${r.label} · ${r.hint} · ${r.display}`}>
          <div className="hb-l">
            {r.label}
            <div className="muted sh-meta">{r.hint}</div>
          </div>
          <div className="hb-t">
            <div className="hb-f" style={{ width: `${((r.value / max) * 100).toFixed(1)}%`, background: color }} />
          </div>
          <div className="hb-v">{r.display}</div>
        </div>
      ))}
    </div>
  );
}

const day = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'No date';

export function PlatformBlock({ sheet, month, prev }: { sheet: PlatformSheet; month: Month; prev: Month }) {
  const p = sheet.prev;
  const tiles = [
    { label: sheet.measure, now: sheet.cur.reach, before: p?.reach ?? null, rate: false },
    { label: 'Engagements', now: sheet.cur.engagements, before: p?.engagements ?? null, rate: false },
    { label: 'E.Rate', now: sheet.cur.rate, before: p?.rate ?? null, rate: true },
    { label: 'Followers', now: sheet.cur.followers, before: p?.followers ?? null, rate: false },
  ].filter((t) => t.now != null || t.before != null);

  // Top posts by engagements; platforms the sheet records no engagements for (TikTok, YouTube) by reach.
  const byEng = sheet.posts.some((post) => post.engagements != null);
  const top = [...sheet.posts]
    .filter((post) => (byEng ? post.engagements : post.reach) != null)
    .sort((a, b) => (byEng ? b.engagements! - a.engagements! : b.reach! - a.reach!))
    .slice(0, 5)
    .map((post) => ({
      label: post.label,
      hint: `${day(post.date)}${byEng && post.reach != null ? ` · ${int(post.reach)} ${sheet.measure.toLowerCase()}` : ''}`,
      value: (byEng ? post.engagements : post.reach) ?? 0,
      display: byEng ? `${int(post.engagements)}${post.rate != null ? ` · ${pct(post.rate)}` : ''}` : int(post.reach),
    }));

  const currency = sheet.fbAds?.currency || 'INR';
  const boosted = sheet.boosted.map((b) => ({
    label: b.post,
    hint: b.budget != null ? `Budget ${int(b.budget)} ${currency}` : 'Budget not recorded',
    value: b.reach ?? 0,
    display: int(b.reach),
  }));
  const fbAds = sheet.fbAds?.amount != null ? sheet.fbAds : null;
  const side = boosted.length > 0 || fbAds != null;
  // With one or two posts a ranking says nothing: the table shows them, open.
  const ranked = sheet.posts.length > 2;

  const postsPanel = (
    <div className="sh-panel">
      <div className="sh-panel-h">
        <span>Top posts</span>
        <span className="muted">
          {byEng ? 'engagements · E.Rate' : sheet.measure.toLowerCase()} · {sheet.posts.length} post{sheet.posts.length === 1 ? '' : 's'} in {month.short}
        </span>
      </div>
      {top.length ? <RankBars rows={top} /> : <p className="foot-note" style={{ margin: 0 }}>No posts recorded this month.</p>}
    </div>
  );

  return (
    <KzCard title={sheet.platform} sub={followerLine(sheet, prev)}>
      <div className="sh-block">
        {tiles.length > 0 && (
          <div className="kstrip sh-tiles">
            {tiles.map((t) => (
              <Tile key={t.label} label={t.label} now={t.now} before={t.before} prevShort={prev.short} rate={t.rate} />
            ))}
          </div>
        )}

        {side ? (
          <div className="sh-platform">
            {ranked ? postsPanel : <KzPlatformPosts sheet={sheet} />}
            <div className="sh-stack">
              {boosted.length > 0 && (
                <div className="sh-panel">
                  <div className="sh-panel-h">
                    <span>{sheet.platform === 'Instagram' ? 'Insta' : 'Fb'} boost ads</span>
                    <span className="muted">
                      reach · {boosted.length} post{boosted.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <RankBars rows={boosted} color={KZ_COLORS[2]} />
                </div>
              )}
              {fbAds && (
                <div className="sh-panel">
                  <div className="sh-panel-h">
                    <span>FB Ads</span>
                    <span className="muted">{month.label}</span>
                  </div>
                  <div className="sh-mini">
                    <div>
                      <div className="sh-mini-l">Amount ({currency})</div>
                      <div className="sh-mini-n">{fbAds.amount!.toLocaleString('en-US', { maximumFractionDigits: 2 })}</div>
                    </div>
                    <div>
                      <div className="sh-mini-l">Likes</div>
                      <div className="sh-mini-n">{int(fbAds.likes)}</div>
                    </div>
                    <div>
                      <div className="sh-mini-l">Cost per like ({currency})</div>
                      <div className="sh-mini-n">{fbAds.costPerLike == null ? '—' : fbAds.costPerLike.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : ranked ? (
          postsPanel
        ) : (
          <KzPlatformPosts sheet={sheet} />
        )}

        {ranked && (
          <details className="sh-more">
            <summary>
              All {sheet.posts.length} post{sheet.posts.length === 1 ? '' : 's'}, as the workbook lists them
            </summary>
            <KzPlatformPosts sheet={sheet} />
          </details>
        )}
      </div>
    </KzCard>
  );
}
