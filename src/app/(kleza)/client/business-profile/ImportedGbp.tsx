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
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart } from '@/components/kleza/KzCharts';
import { monthSpan } from '@/components/kleza/KzSheets';
import { fromNote, gbpGap, gbpSum } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change } from '@/lib/kleza/metrics';
import { monthOf, type Period } from '@/lib/kleza/period';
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
  const prev = view.gbp[compare.key];
  const ref = view.from.gbp?.[month.key];
  const enterHref = `/admin/import?client=${encodeURIComponent(domain)}&view=gbp&month=${month.key}`;
  if (!cur) {
    return (
      <KzNotConnected title={`No calls or visits for ${month.label}`} action={{ href: enterHref, label: 'Enter figures' }}>
        {gbpGap(view, month)}
      </KzNotConnected>
    );
  }
  const history = Object.keys(view.gbp).sort().reverse();
  const trail = period.trail.filter((t) => view.gbp[t.key]);
  // Calls and visits always; directions and views where a month shown has them.
  const shown = FIELDS.filter(({ field }) => field === 'calls' || field === 'visits' || trail.some((t) => has(view.gbp[t.key], field)));
  const extra = shown.filter(({ field }) => field === 'directions' || field === 'views');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kstrip">
        {FIELDS.filter(({ field }) => has(cur, field)).map(({ field, label }) => {
          const value = gbpSum(cur, field);
          const before = prev && has(prev, field) ? gbpSum(prev, field) : null;
          return (
            <div className="k" key={field}>
              <div className="k-l">{label}</div>
              <div className="k-v">
                <span className="k-n">{n(value)}</span>
              </div>
              <div className="k-f">
                <Delta value={value} prev={before} />
                <span>vs {compare.short}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="split">
        <KzCard title="Monthly trend" sub={`${trail[0]?.short ?? month.short} – ${month.short} ${month.key.slice(0, 4)}`}>
          <KzBarChart
            keep="column"
            label="Phone calls and website visits by month"
            categories={trail.map((t) => t.short)}
            series={[
              { name: 'Phone calls', values: trail.map((t) => gbpSum(view.gbp[t.key], 'calls')) },
              { name: 'Website visits', values: trail.map((t) => gbpSum(view.gbp[t.key], 'visits')) },
            ]}
          />
        </KzCard>
        <KzCard title="Locations reporting" sub={month.label}>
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

      <KzCard title="Monthly report table" sub={`Laid out as in the workbook’s GMB Report tab · ${[...trail].reverse().map((t) => t.short).join(' · ')} ${month.key.slice(0, 4)}`}>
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
        {ref?.live ? (
          <>
            {' '}
            · Saving figures for a month on <Link href={enterHref}>Data Import</Link> shows those instead.
          </>
        ) : (
          <>
            {' '}
            · <Link href={enterHref}>Edit figures</Link>
          </>
        )}
      </p>
    </div>
  );
}
