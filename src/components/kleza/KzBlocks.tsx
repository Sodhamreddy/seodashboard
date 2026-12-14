/**
 * The canvas's KPI card, change badge, metric table and empty state, bound to
 * real Metrics. No hooks: server pages render them directly.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { metricHelp } from '@/lib/kleza/glossary';
import { change, fmt, fmtPrev, type Metric } from '@/lib/kleza/metrics';

/** "▼ 8.7%" on a red or green ground, as the canvas's `.bd` badge. */
export function KzBadge({ metric }: { metric: Metric }) {
  const delta = change(metric);
  if (!delta) return null;
  return <span className={`bd ${delta.tone}`}>{delta.text}</span>;
}

/** Inline change for tables: coloured text, no ground. */
export function KzChange({ metric }: { metric: Metric }) {
  const delta = change(metric);
  if (!delta) return <span className="chg flat">—</span>;
  return <span className={`chg ${delta.tone}`}>{delta.text}</span>;
}

/**
 * ⓘ beside a figure's name: what it means in plain words, on hover or tap
 * (it takes focus, so a tap on a phone opens it too).
 */
export function KzHelp({ text, label }: { text: string | undefined; label: string }) {
  if (!text) return null;
  return (
    <span className="k-q" tabIndex={0} role="button" aria-label={`What is ${label}?`}>
      i<span className="k-tip" role="tooltip">{text}</span>
    </span>
  );
}

export function KzKpi({ metric, compareShort }: { metric: Metric; compareShort: string }) {
  const help = metricHelp(metric.key);
  if (metric.status !== 'live') {
    return (
      <div className="k" title={metric.note}>
        <div className="k-l">
          {metric.label} <KzHelp text={help} label={metric.label} />
        </div>
        <div className="k-v">
          <span className="k-n" style={{ color: '#94A3B8' }}>
            —
          </span>
          <span className="pill gray">Not connected</span>
        </div>
        <div className="k-f">
          {/* What to do about it, when there is a note, rather than the source's name again. */}
          <span style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{metric.note || metric.source}</span>
        </div>
      </div>
    );
  }

  const delta = change(metric);
  return (
    <div className="k">
      <div className="k-l">
        <span title={`Source: ${metric.source}`}>{metric.label}</span> <KzHelp text={help} label={metric.label} />
      </div>
      <div className="k-v">
        <span className="k-n">{fmt(metric)}</span>
        <KzBadge metric={metric} />
      </div>
      <div className="k-f">
        {metric.prev == null ? (
          // Nothing on record to compare with: said in words, not a bare dash that reads as a fault.
          <span className="k-none" title="There are no figures on record for the comparison period, so this card shows no change.">
            No figures for {metric.prevLabel ?? compareShort}
            {metric.prevNote ? ` · ${metric.prevNote}` : ''}
          </span>
        ) : (
          <span>
            {metric.prevLabel ?? compareShort}: {fmtPrev(metric)}
          </span>
        )}
        {delta && <KzDirection direction={delta.direction} tone={delta.tone} rank={metric.format === 'pos'} />}
      </div>
    </div>
  );
}

/**
 * "↑ Up · better" / "↓ Down · worse": which way the number moved against the
 * comparison, and whether that is good for this metric, in words as well as
 * colour — so a falling cost per click reads "↓ Down · better" in green. A
 * figure that is neither (spend) says only which way it moved. With `rank`, a
 * Google position reads as the ranking moves: 37.6 → 36.4 is "↑ Climbed".
 */
export function KzDirection({ direction, tone, rank = false }: { direction: 'up' | 'down' | 'flat'; tone: 'good' | 'bad' | 'flat'; rank?: boolean }) {
  // A Google position going from 37.6 to 36.4 is a climb: the arrow and word follow the ranking, not the number.
  const shown = rank && direction !== 'flat' ? (direction === 'down' ? 'up' : 'down') : direction;
  const path = shown === 'up' ? 'M12 19V5M5 12l7-7 7 7' : shown === 'down' ? 'M12 5v14M19 12l-7 7-7-7' : 'M5 12h14M13 6l6 6-6 6';
  const moved = rank ? (shown === 'up' ? 'Climbed' : shown === 'down' ? 'Slipped' : 'No change') : shown === 'up' ? 'Up' : shown === 'down' ? 'Down' : 'No change';
  // "Climbed" and "Slipped" already say it; elsewhere the colour gets words too.
  const word = rank || tone === 'flat' ? moved : `${moved} · ${tone === 'good' ? 'better' : 'worse'}`;
  return (
    <span className={`k-dir ${tone}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
      {word}
    </span>
  );
}

/**
 * The KPI cards. Metrics whose source is not connected do not get a card of
 * their own — a row of "Not connected" cards is noise — but one quiet line
 * under the strip, with each reason on hover.
 */
export function KzKpiStrip({ metrics, compareShort }: { metrics: Metric[]; compareShort: string }) {
  const live = metrics.filter((metric) => metric.status === 'live');
  const missing = metrics.filter((metric) => metric.status !== 'live');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {live.length > 0 && (
        <div className="kstrip">
          {live.map((metric) => (
            <KzKpi key={metric.key} metric={metric} compareShort={compareShort} />
          ))}
        </div>
      )}
      {missing.length > 0 && (
        <p className="foot-note" style={{ margin: 0 }}>
          <span className="pill gray" style={{ marginRight: 6 }}>
            Not connected
          </span>
          {missing.map((metric, i) => (
            <span key={metric.key} title={metric.note} style={{ cursor: 'help' }}>
              {i > 0 ? ' · ' : ''}
              {metric.label}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** Every metric this month against the comparison month, with its source. */
export function KzMetricTable({
  metrics,
  curLabel,
  prevLabel,
}: {
  metrics: Metric[];
  curLabel: string;
  prevLabel: string;
}) {
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Metric</th>
            <th>Source</th>
            <th className="num">{curLabel}</th>
            <th className="num">{prevLabel}</th>
            <th className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr key={metric.key}>
              <td>{metric.label}</td>
              <td>
                {metric.status === 'live' ? (
                  <span className="src">{metric.source}</span>
                ) : (
                  <span className="pill gray" title={metric.note}>
                    {metric.source} · not connected
                  </span>
                )}
              </td>
              <td className="num">
                <b>{fmt(metric)}</b>
              </td>
              <td className="num">{fmtPrev(metric)}</td>
              <td className="num">
                <KzChange metric={metric} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The canvas's dashed empty state, phrased as the fix. */
/** A range shown from only its months on record: which months, and that it is not compared. */
export function KzPartial({ partial, compare }: { partial?: { have: number; of: number; months: string }; compare: string }) {
  if (!partial) return null;
  return (
    <p className="foot-note" style={{ margin: 0 }}>
      <span className="pill amber" style={{ marginRight: 8 }}>
        {partial.have} of {partial.of} months on record
      </span>
      Totals cover {partial.months} only, so they are not compared with {compare}.
    </p>
  );
}

export function KzNotConnected({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="empty">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 17H7A5 5 0 017 7h2M15 7h2a5 5 0 010 10h-2M8 12h8" />
        <path d="M3 3l18 18" />
      </svg>
      <h3>{title}</h3>
      <p>{children}</p>
      {action && (
        <Link className="btn sm primary" href={action.href} style={{ marginTop: 6 }}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

/** A card with the canvas's heading block. */
export function KzCard({
  title,
  sub,
  right,
  children,
  className,
}: {
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `card ${className}` : 'card'}>
      <div className="card-h">
        <div>
          <h3>{title}</h3>
          {sub && <div className="card-sub">{sub}</div>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}
