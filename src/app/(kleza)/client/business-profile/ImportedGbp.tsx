/**
 * Business Profile · Calls & visits: each month from the monthly workbook's
 * GMB Report tab, entered on Data Import, or Google's own figures for the
 * client's listings. The month against the comparison month, the trend, then
 * the table (each month's locations, newest month first, as the tab lays them
 * out). Direction requests and profile views only exist in Google's figures,
 * so their columns appear when a month shown has them.
 * Server component.
 */
import Link from 'next/link';
import { KzCard, KzFor, KzKpiStrip, KzNotConnected, KzPartial } from '@/components/kleza/KzBlocks';
import { KzBarChart } from '@/components/kleza/KzCharts';
import { monthSpan } from '@/components/kleza/KzSheets';
import { fromNote, gbpGap, gbpMetrics, gbpSum, monthKeys } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change } from '@/lib/kleza/metrics';
import { lastMonthOf, listLabel, monthOf, spanLabel, type Period } from '@/lib/kleza/period';
import type { GbpMonth } from '@/lib/kleza/workbook';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));

function Delta({ value, prev }: { value: number | null; prev: number | null }) {
  const delta = change({ value, prev, format: 'int', better: 'up' });
  return delta ? <span className={`chg ${delta.tone}`}>{delta.text}</span> : <span className="chg flat">—</span>;
}

type Field = 'calls' | 'visits' | 'directions' | 'views';
const FIELDS: { field: Field; label: string }[] = [
  { field: 'calls', label: 'Phone calls' },
  { field: 'visits', label: 'Website visits' },
  { field: 'directions', label: 'Direction requests' },
  { field: 'views', label: 'Profile views' },
];

const has = (month: GbpMonth | undefined, field: Field) => Boolean(month?.locations.some((l) => l[field] != null));

export function ImportedGbp({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const { month, compare } = period;
  const cur = view.gbp[month.key];
  const ref = view.from.gbp?.[month.key];
  const enterHref = `/admin/import?client=${encodeURIComponent(domain)}&view=gbp&month=${lastMonthOf(month)}`;
  if (!cur) {
    // A wrong or missing listing in Settings: the fix is there, not typing figures in.
    const settings = view.gbpLive?.fix === 'settings';
    return (
      <KzNotConnected
        title={settings ? 'Pick this client’s listing in Settings' : `No calls or visits for ${month.label}`}
        action={settings ? { href: `/settings?client=${encodeURIComponent(domain)}`, label: 'Fix in Settings' } : { href: enterHref, label: 'Enter figures' }}
      >
        {gbpGap(view, month)}
      </KzNotConnected>
    );
  }
  const history = monthKeys(view.gbp).sort().reverse();
  const trail = period.trail.filter((t) => view.gbp[t.key]);
  // Calls and visits always; directions and views where a month shown has them.
  const shown = FIELDS.filter(({ field }) => field === 'calls' || field === 'visits' || trail.some((t) => has(view.gbp[t.key], field)));
  const extra = shown.filter(({ field }) => field === 'directions' || field === 'views');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <KzPartial partial={ref?.partial} compare={compare.label} />
      {/* The same cards as Overview: the month, its change, and the comparison month's figure. */}
      <KzKpiStrip
        compareShort={compare.short}
        metrics={(() => {
          const g = gbpMetrics(view, period);
          return [
            { ...g.calls, label: 'Phone calls' },
            { ...g.visits, label: 'Website visits' },
            { ...g.directions, label: 'Direction requests' },
            { ...g.views, label: 'Profile views' },
          ].filter((metric) => metric.status === 'live' && metric.value != null);
        })()}
      />

      <div className="split">
        {/* Every month of the period, so a range shows its empty months rather than looking shorter. */}
        <KzCard title="Monthly trend" sub={ref?.partial ? `${spanLabel(period.trail)} · figures for ${ref.partial.months} only` : spanLabel(period.trail)}>
          <KzBarChart
            keep="column"
            label="Phone calls and website visits by month"
            categories={period.trail.map((t) => t.short)}
            series={[
              { name: 'Phone calls', values: period.trail.map((t) => (view.gbp[t.key] ? gbpSum(view.gbp[t.key], 'calls') : null)) },
              { name: 'Website visits', values: period.trail.map((t) => (view.gbp[t.key] ? gbpSum(view.gbp[t.key], 'visits') : null)) },
            ]}
          />
        </KzCard>
        <KzCard title="Locations reporting" sub={ref?.partial?.months ?? month.label}>
          <ul className="ins-l" style={{ margin: 0 }}>
            {cur.locations.map((l, i) => (
              <li key={`${l.store}-${l.name}-${i}`}>
                <span className="dotb" />
                <span>
                  <b>{l.name || l.store}</b>
                  {l.name && l.store && <span className="muted"> · {l.store}</span>}
                  {l.address && (
                    <>
                      <br />
                      <span className="muted">{l.address}</span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </KzCard>
      </div>

      <KzCard title="Monthly report table" sub={<><KzFor admin="Laid out as in the workbook’s GMB Report tab · " />{listLabel([...trail].reverse())}</>}>
        <div className="tbl-wrap">
          <table className="tbl sh-grid">
            <thead>
              <tr>
                <th>Period</th>
                <th>Store code</th>
                <th>Business name</th>
                <th>Address</th>
                {shown.map(({ field, label }) => (
                  <th key={field} className="num">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...trail].reverse().flatMap((t) =>
                view.gbp[t.key].locations.map((l, i) => (
                  <tr key={`${t.key}-${l.store}-${i}`}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <b>{monthSpan(t)}</b>
                    </td>
                    <td>{l.store}</td>
                    <td>{l.name}</td>
                    <td className="muted">{l.address}</td>
                    {shown.map(({ field }) => (
                      <td key={field} className="num">
                        {n(l[field])}
                      </td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Monthly history" sub="Every month on record, newest first">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">Calls</th>
                <th className="num">Visits</th>
                {extra.map(({ field, label }) => (
                  <th key={field} className="num">
                    {label}
                  </th>
                ))}
                <th className="num">Calls MoM</th>
                <th className="num">Visits MoM</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {history.map((key, i) => {
                const older = history[i + 1] ? view.gbp[history[i + 1]] : undefined;
                const calls = gbpSum(view.gbp[key], 'calls');
                const visits = gbpSum(view.gbp[key], 'visits');
                const from = view.from.gbp?.[key];
                return (
                  <tr key={key}>
                    <td>{monthOf(key).label}</td>
                    <td className="num">{n(calls)}</td>
                    <td className="num">{n(visits)}</td>
                    {extra.map(({ field }) => (
                      <td key={field} className="num">
                        {has(view.gbp[key], field) ? n(gbpSum(view.gbp[key], field)) : '—'}
                      </td>
                    ))}
                    <td className="num">
                      <Delta value={calls} prev={older ? gbpSum(older, 'calls') : null} />
                    </td>
                    <td className="num">
                      <Delta value={visits} prev={older ? gbpSum(older, 'visits') : null} />
                    </td>
                    <td className="muted">{from?.live ? 'Google' : from?.entered ? 'Entered' : 'Workbook'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </KzCard>

      <p className="foot-note" style={{ margin: 0 }}>
        {fromNote(ref)}
        {ref?.live ? null : (
          <>
            {' '}
            · <Link href={enterHref}>Edit figures</Link>
          </>
        )}
      </p>
    </div>
  );
}
