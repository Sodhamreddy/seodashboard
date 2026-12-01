/**
 * The canvas's KPI card, change badge, metric table and empty state, bound to
 * real Metrics. No hooks: server pages render them directly.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { change, fmt, fmtPrev, type Metric } from '@/lib/kleza/metrics';
import { KzSpark } from './KzCharts';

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

export function KzKpi({ metric, compareShort }: { metric: Metric; compareShort: string }) {
  if (metric.status !== 'live') {
    return (
      <div className="k" title={metric.note}>
        <div className="k-l">{metric.label}</div>
        <div className="k-v">
          <span className="k-n" style={{ color: '#94A3B8' }}>
            —
          </span>
          <span className="pill gray">Not connected</span>
        </div>
        <div className="k-f">
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{metric.source}</span>
        </div>
      </div>
    );
  }

  const delta = change(metric);
  return (
    <div className="k">
      <div className="k-l" title={`Source: ${metric.source}`}>
        {metric.label}
      </div>
      <div className="k-v">
        <span className="k-n">{fmt(metric)}</span>
        <KzBadge metric={metric} />
      </div>
      <div className="k-f">
        <span>
          {metric.prevLabel ?? compareShort}: {fmtPrev(metric)}
        </span>
        <span className="k-trend">
          <KzSpark values={metric.series} tone={delta?.tone ?? 'flat'} />
          {delta && <KzDirection direction={delta.direction} tone={delta.tone} />}
        </span>
      </div>
    </div>
  );
}

/**
 * "↑ Up" / "↓ Down" under the trend line: which way the number moved, coloured
 * by whether that is good for this metric — so a falling Google position or
 * bounce rate reads as a green "↓ Down".
 */
export function KzDirection({ direction, tone }: { direction: 'up' | 'down' | 'flat'; tone: 'good' | 'bad' | 'flat' }) {
  const path = direction === 'up' ? 'M12 19V5M5 12l7-7 7 7' : direction === 'down' ? 'M12 5v14M19 12l-7 7-7-7' : 'M5 12h14M13 6l6 6-6 6';
  const word = direction === 'up' ? 'Up' : direction === 'down' ? 'Down' : 'No change';
  return (
    <span className={`k-dir ${tone}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
      {word}
    </span>
  );
}

export function KzKpiStrip({ metrics, compareShort }: { metrics: Metric[]; compareShort: string }) {
  return (
    <div className="kstrip">
      {metrics.map((metric) => (
        <KzKpi key={metric.key} metric={metric} compareShort={compareShort} />
      ))}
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
