/**
 * Local Rankings · City keywords: the monthly workbook's SERP tab, the same
 * keywords checked in each city on a few scan dates, laid out as the
 * workbook does with the newest scan first. The sheet writes positions as
 * page.place (1.3 = page 1, 3rd); they arrive here as plain positions (3),
 * each shown with its page and place. Server component.
 */
import Link from 'next/link';
import { KzCityGrid, KzCityLegend } from '@/components/kleza/KzSheets';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { cityRankingSummary, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import type { Period } from '@/lib/kleza/period';

const scanDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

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
  const after = serp.scans.filter((d) => d > period.month.to);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <KzCard
        title="Keyword rankings by city"
        sub={`${serp.rows.length} keywords in ${s.locations} cities · newest scan first${after.length ? ` · * after ${period.month.label}` : ''}`}
      >
        <p className="lr-explain">
          <b>How to read it:</b> each number is where the website comes up on Google for that search. 1 is the first result, and Google shows 10 results a page, so{' '}
          <b>3</b> is page 1, 3rd result and <b>13</b> is page 2, 3rd. Lower is better. The workbook writes these as page.place (1.3, 2.3); the dashboard shows the
          same positions as plain numbers.
        </p>
        <KzCityGrid serp={serp} upTo={period.month.to} />
        <KzCityLegend />
      </KzCard>

      <p className="foot-note" style={{ margin: 0 }}>
        From {provenance(view.from.serp?.[''])} · <Link href={importHref}>Data Import</Link>
      </p>
    </div>
  );
}
