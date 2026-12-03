/**
 * Business Profile · Calls & visits from the monthly workbook's GMB Report
 * tab: phone calls and website visits per location, month against month.
 * Server component.
 */
import Link from 'next/link';
import { KzCard, KzKpiStrip, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart } from '@/components/kleza/KzCharts';
import { gbpMetrics, gbpSum, importGap, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change } from '@/lib/kleza/metrics';
import { monthOf, type Period } from '@/lib/kleza/period';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));

function Delta({ value, prev }: { value: number | null; prev: number | null }) {
  const delta = change({ value, prev, format: 'int', better: 'up' });
  return delta ? <span className={`chg ${delta.tone}`}>{delta.text}</span> : <span className="chg flat">—</span>;
}

export function ImportedGbp({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const { month, compare } = period;
  const cur = view.gbp[month.key];
  if (!cur) {
    return (
      <KzNotConnected title={`No calls or visits for ${month.label}`} action={{ href: `/admin/import?client=${encodeURIComponent(domain)}`, label: 'Open Data Import' }}>
        {importGap('Business Profile', view.gbp, month)}
      </KzNotConnected>
    );
  }
  const prev = view.gbp[compare.key];
  const m = gbpMetrics(view, period);
  const history = Object.keys(view.gbp).sort().reverse();
  const trail = period.trail.filter((t) => view.gbp[t.key]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <KzKpiStrip metrics={[m.calls, m.visits, m.actions]} compareShort={compare.short} />

      <div className="split">
        <KzCard title="Monthly trend" sub={`${trail[0]?.short ?? month.short} – ${month.short} ${month.key.slice(0, 4)}`}>
          <KzBarChart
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
            {cur.locations.map((l) => (
              <li key={l.store}>
                <span className="dotb" />
                <span>
                  <b>{l.name || l.store}</b>
                  <span className="muted"> · {l.store}</span>
                  <br />
                  <span className="muted">{l.address}</span>
                </span>
              </li>
            ))}
          </ul>
        </KzCard>
      </div>

      <KzCard title="Location performance" sub={`${month.label} vs ${compare.label}`}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Store</th>
                <th>Business</th>
                <th>Address</th>
                <th className="num">Calls</th>
                <th className="num">Δ</th>
                <th className="num">Visits</th>
                <th className="num">Δ</th>
              </tr>
            </thead>
            <tbody>
              {cur.locations.map((l) => {
                const before = prev?.locations.find((p) => p.store === l.store);
                return (
                  <tr key={l.store}>
                    <td>{l.store}</td>
                    <td>{l.name}</td>
                    <td className="muted">{l.address}</td>
                    <td className="num">
                      <b>{n(l.calls)}</b>
                    </td>
                    <td className="num">
                      <Delta value={l.calls} prev={before?.calls ?? null} />
                    </td>
                    <td className="num">
                      <b>{n(l.visits)}</b>
                    </td>
                    <td className="num">
                      <Delta value={l.visits} prev={before?.visits ?? null} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Monthly history" sub="Every imported month, newest first">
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
        From {provenance(view.from.gbp?.[month.key])} · <Link href={`/admin/import?client=${encodeURIComponent(domain)}`}>Data Import</Link>
      </p>
    </div>
  );
}
