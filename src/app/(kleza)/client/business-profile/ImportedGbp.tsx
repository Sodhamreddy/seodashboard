/**
 * Business Profile · Calls & visits from the monthly workbook's GMB Report
 * tab or entered on Data Import: the trend, then the table (each month's
 * locations with phone calls and website visits, newest month first, as the
 * tab lays them out).
 * Server component.
 */
import Link from 'next/link';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart } from '@/components/kleza/KzCharts';
import { monthSpan } from '@/components/kleza/KzSheets';
import { fromNote, gbpSum, importGap } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change } from '@/lib/kleza/metrics';
import { monthOf, type Period } from '@/lib/kleza/period';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));

function Delta({ value, prev }: { value: number | null; prev: number | null }) {
  const delta = change({ value, prev, format: 'int', better: 'up' });
  return delta ? <span className={`chg ${delta.tone}`}>{delta.text}</span> : <span className="chg flat">—</span>;
}

export function ImportedGbp({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const { month } = period;
  const cur = view.gbp[month.key];
  const enterHref = `/admin/import?client=${encodeURIComponent(domain)}&view=gbp&month=${month.key}`;
  if (!cur) {
    return (
      <KzNotConnected title={`No calls or visits for ${month.label}`} action={{ href: enterHref, label: 'Enter figures' }}>
        {importGap('Business Profile', view.gbp, month)}
      </KzNotConnected>
    );
  }
  const history = Object.keys(view.gbp).sort().reverse();
  const trail = period.trail.filter((t) => view.gbp[t.key]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
                <th className="num">Phone calls</th>
                <th className="num">Website visits</th>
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
                    <td className="num">{n(l.calls)}</td>
                    <td className="num">{n(l.visits)}</td>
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
                <th className="num">Calls MoM</th>
                <th className="num">Visits MoM</th>
              </tr>
            </thead>
            <tbody>
              {history.map((key, i) => {
                const older = history[i + 1] ? view.gbp[history[i + 1]] : undefined;
                const calls = gbpSum(view.gbp[key], 'calls');
                const visits = gbpSum(view.gbp[key], 'visits');
                return (
                  <tr key={key}>
                    <td>{monthOf(key).label}</td>
                    <td className="num">{n(calls)}</td>
                    <td className="num">{n(visits)}</td>
                    <td className="num">
                      <Delta value={calls} prev={older ? gbpSum(older, 'calls') : null} />
                    </td>
                    <td className="num">
                      <Delta value={visits} prev={older ? gbpSum(older, 'visits') : null} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </KzCard>

      <p className="foot-note" style={{ margin: 0 }}>
        {fromNote(view.from.gbp?.[month.key])} · <Link href={enterHref}>Edit figures</Link>
      </p>
    </div>
  );
}
