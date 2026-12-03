/**
 * Local Rankings · City keywords: the monthly workbook's SERP tab — the same
 * keywords checked in each city on a few scan dates. Positions are shown as
 * recorded (the sheet writes them like 1.1 or 2.5, a notation that is not
 * confirmed as page.rank), so "top 3 / top 10" counts are not derived from
 * them. The reporting period picks the latest scan on or before its last day,
 * compared with the scan before. Server component.
 */
import Link from 'next/link';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzLineChart } from '@/components/kleza/KzCharts';
import { avgOf as avg, cityRankingSummary, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import { change } from '@/lib/kleza/metrics';
import type { Period } from '@/lib/kleza/period';

const scanDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const p1 = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1));
const p2 = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(2));
/** Movement of a position in points, two decimals: "▼ 0.08" (down is better). */
function posDelta(now: number | null, before: number | null) {
  if (now == null || before == null) return null;
  const d = now - before;
  if (Math.abs(d) < 0.005) return { text: '0.00', tone: 'flat' };
  return { text: `${d < 0 ? '▼' : '▲'} ${Math.abs(d).toFixed(2)}`, tone: d < 0 ? 'good' : 'bad' };
}

function Stat({ label, value, foot, badge }: { label: string; value: string; foot: string; badge?: { text: string; tone: string } | null }) {
  return (
    <div className="k">
      <div className="k-l">{label}</div>
      <div className="k-v">
        <span className="k-n">{value}</span>
        {badge && <span className={`bd ${badge.tone}`}>{badge.text}</span>}
      </div>
      <div className="k-f">
        <span>{foot}</span>
      </div>
    </div>
  );
}

export function ImportedRankings({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const serp = view.serp;
  const importHref = `/admin/import?client=${encodeURIComponent(domain)}`;
  if (!serp?.rows.length) {
    return (
      <KzNotConnected title="No city keyword rankings imported" action={{ href: importHref, label: 'Open Data Import' }}>
        Import the monthly workbook with its SERP tab to compare keyword positions city by city.
      </KzNotConnected>
    );
  }
  const s = cityRankingSummary(serp, period);
  if (!s) {
    return (
      <KzNotConnected title={`No scan by ${period.month.label}`} action={{ href: importHref, label: 'Open Data Import' }}>
        The imported scans start {scanDay(serp.scans[0])}, after {period.month.label}. Pick a later month.
      </KzNotConnected>
    );
  }
  const prevLabel = s.prev >= 0 ? scanDay(serp.scans[s.prev]) : 'Prev scan';
  const after = serp.scans.map((d, i) => ({ d, i })).filter((x) => x.d > period.month.to);
  const scans = serp.scans.map(scanDay);

  // Per keyword (across cities) and per city (across keywords).
  const keywords = [...new Set(serp.rows.map((r) => r.keyword))].map((keyword) => {
    const rows = serp.rows.filter((r) => r.keyword === keyword);
    return { keyword, now: avg(rows.map((r) => r.positions[s.latest])), before: s.prev >= 0 ? avg(rows.map((r) => r.positions[s.prev])) : null, count: rows.length };
  });
  const cities = [...new Set(serp.rows.map((r) => r.location))]
    .map((location) => {
      const rows = serp.rows.filter((r) => r.location === location);
      const up = rows.filter((r) => s.prev >= 0 && r.positions[s.latest] != null && r.positions[s.prev] != null && r.positions[s.latest]! < r.positions[s.prev]!).length;
      const down = rows.filter((r) => s.prev >= 0 && r.positions[s.latest] != null && r.positions[s.prev] != null && r.positions[s.latest]! > r.positions[s.prev]!).length;
      return { location, now: avg(rows.map((r) => r.positions[s.latest])), before: s.prev >= 0 ? avg(rows.map((r) => r.positions[s.prev])) : null, up, down, count: rows.length };
    })
    .sort((a, b) => (a.now ?? 99) - (b.now ?? 99));
  const moved = serp.rows
    .map((r) => ({ ...r, delta: s.prev >= 0 && r.positions[s.latest] != null && r.positions[s.prev] != null ? r.positions[s.latest]! - r.positions[s.prev]! : null }))
    .sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0));

  const Chg = ({ now, before }: { now: number | null; before: number | null }) => {
    const delta = posDelta(now, before);
    return delta ? <span className={`chg ${delta.tone}`}>{delta.text}</span> : <span className="chg flat">—</span>;
  };
  const onesDelta = change({ value: s.ones, prev: s.prevOnes, format: 'int', better: 'up' });
  const avgDelta = posDelta(s.average, s.prevAverage);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kstrip">
        <Stat label="Keywords improved" value={String(s.improved)} foot={s.prev >= 0 ? `${s.declined} declined · ${s.unchanged} unchanged` : 'No earlier scan'} />
        <Stat label="Avg recorded position" value={p2(s.average)} badge={avgDelta} foot={`${prevLabel}: ${p2(s.prevAverage)}`} />
        <Stat label="Keywords at 1.x" value={String(s.ones ?? '—')} badge={onesDelta} foot={`${prevLabel}: ${s.prevOnes ?? '—'}`} />
        <Stat label="Tracked" value={String(s.tracked)} foot={`${s.locations} locations`} />
      </div>
      <p className="foot-note" style={{ margin: '-4px 0 0' }}>
        Scan of {scanDay(serp.scans[s.latest])} against {prevLabel}
        {after.length ? ` · ${after.map((x) => scanDay(x.d)).join(', ')} ${after.length === 1 ? 'is' : 'are'} after ${period.month.label} and not counted` : ''} · lower position is better ·{' '}
        {s.tracked} keywords across {s.locations} locations
      </p>

      <div className="grid g2">
        <KzCard title="Average recorded position" sub="Every scan · lower is better">
          <KzLineChart label="Average recorded position by scan" labels={scans} invert format={(v) => v.toFixed(1)} series={[{ name: 'Average position', values: serp.scans.map((_, i) => avg(serp.rows.map((r) => r.positions[i]))) }]} />
        </KzCard>
        <KzCard title="Spread of positions" sub="Keywords in each band, per scan">
          <KzBarChart
            label="Keywords by position band per scan"
            categories={scans}
            series={[
              { name: '1.0–1.9', values: serp.scans.map((_, i) => serp.rows.filter((r) => r.positions[i] != null && r.positions[i]! < 2).length) },
              { name: '2.0–2.9', values: serp.scans.map((_, i) => serp.rows.filter((r) => r.positions[i] != null && r.positions[i]! >= 2 && r.positions[i]! < 3).length) },
              { name: '3.0+', values: serp.scans.map((_, i) => serp.rows.filter((r) => r.positions[i] != null && r.positions[i]! >= 3).length) },
            ]}
          />
        </KzCard>
      </div>

      <KzCard title="Keywords" sub={`Average across ${s.locations} locations · ${scanDay(serp.scans[s.latest])} against ${prevLabel}`}>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 0 }}>
            <thead>
              <tr>
                <th>Keyword</th>
                <th className="num">Locations</th>
                <th className="num">{prevLabel}</th>
                <th className="num">{scanDay(serp.scans[s.latest])}</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {keywords.map((k) => (
                <tr key={k.keyword}>
                  <td>{k.keyword}</td>
                  <td className="num">{k.count}</td>
                  <td className="num">{p2(k.before)}</td>
                  <td className="num">
                    <b>{p2(k.now)}</b>
                  </td>
                  <td className="num">
                    <Chg now={k.now} before={k.before} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Location comparison" sub="Average of each city’s keywords, best first">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Location</th>
                <th className="num">{scanDay(serp.scans[s.latest])}</th>
                <th className="num">{prevLabel}</th>
                <th className="num">Change</th>
                <th className="num">Up</th>
                <th className="num">Down</th>
              </tr>
            </thead>
            <tbody>
              {cities.map((c) => (
                <tr key={c.location}>
                  <td>{c.location}</td>
                  <td className="num">
                    <b>{p2(c.now)}</b>
                  </td>
                  <td className="num">{p2(c.before)}</td>
                  <td className="num">
                    <Chg now={c.now} before={c.before} />
                  </td>
                  <td className="num">{c.up}</td>
                  <td className="num">{c.down}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>

      <KzCard title="Keyword rankings" sub={`${serp.rows.length} keywords by city · biggest gains first`}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Keyword</th>
                <th>Location</th>
                {serp.scans.map((d, i) => (
                  <th key={d || i} className="num">
                    {scanDay(d)}
                    {d > period.month.to ? '*' : ''}
                  </th>
                ))}
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {moved.map((r, i) => (
                <tr key={`${r.location}-${r.keyword}-${i}`}>
                  <td>{r.keyword}</td>
                  <td>{r.location}</td>
                  {r.positions.map((v, j) => (
                    <td key={j} className="num" style={j === s.latest ? { fontWeight: 700 } : undefined}>
                      {p1(v)}
                    </td>
                  ))}
                  <td className="num">
                    <Chg now={r.positions[s.latest]} before={s.prev >= 0 ? r.positions[s.prev] : null} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {after.length > 0 && (
          <p className="foot-note" style={{ margin: '10px 0 0' }}>
            * After {period.month.label}; shown for reference.
          </p>
        )}
      </KzCard>

      <p className="foot-note" style={{ margin: 0 }}>
        From {provenance(view.from.serp?.[''])} · positions as recorded in the workbook · <Link href={importHref}>Data Import</Link>
      </p>
    </div>
  );
}
