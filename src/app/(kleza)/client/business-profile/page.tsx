import type { Metadata } from 'next';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzScreen } from '@/components/kleza/KzScreen';
import { clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { fromNote, gbpGap, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { lastMonthOf, periodQuery } from '@/lib/kleza/period';
import { withRanges } from '@/lib/kleza/ranges';
import { ImportedGbp } from './ImportedGbp';

export const metadata: Metadata = { title: 'Google Business Profile · Kleza Reports' };
export const dynamic = 'force-dynamic';

/**
 * Business Profile: each month's (or range's) phone calls and website visits
 * from the imported monthly workbook or entered on Data Import, else Google's
 * own figures for the client's listings (with direction requests and profile
 * views). Without any, the screen says why rather than showing numbers.
 */
export default async function BusinessProfilePage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  // A range missing months is shown from the months on record, labelled so (lib/kleza/ranges.ts).
  const imported = withRanges(await loadImported(ctx.domain, { liveGbp: true }), period, { partial: ['gbp'] });
  const hasFigures = Object.keys(imported.gbp).length > 0;
  const ref = imported.from.gbp?.[period.month.key];
  const live = imported.gbpLive;
  const enterHref = `/admin/import?client=${encodeURIComponent(ctx.domain)}&view=gbp&month=${lastMonthOf(period.month)}`;

  const notes = [
    {
      source: 'Calls & visits',
      text: !ref
        ? gbpGap(imported, period.month)
        : ref.live
          ? `${fromNote(ref)}, ${live?.listings ?? 0} listing${live?.listings === 1 ? '' : 's'} added up. Website visits are clicks to the website from the listing.`
          : `${fromNote(ref)}. Direction requests and profile views are not among these figures${live?.state === 'live' ? '; Google has no figures for this month' : ''}.`,
    },
    ...(ref && live?.state === 'off' ? [{ source: 'Google figures', text: live.reason }] : []),
    ...workbookChecks(imported, 'gbp', period.month.key),
  ];

  const calls = hasFigures ? (
    <ImportedGbp view={imported} period={period} domain={ctx.domain} />
  ) : live?.fix === 'settings' ? (
    <KzNotConnected title="Pick this client’s listing in Settings" action={{ href: `/settings?client=${encodeURIComponent(ctx.domain)}`, label: 'Fix in Settings' }}>
      {gbpGap(imported, period.month)}
    </KzNotConnected>
  ) : (
    <KzNotConnected title="No calls or website visits yet" action={{ href: enterHref, label: 'Enter figures' }}>
      {gbpGap(imported, period.month)}
    </KzNotConnected>
  );

  return (
    <>
      <KzClientBar
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        name={ctx.name}
        live={Boolean(ref)}
        month={period.month}
        compare={period.compare}
        options={period.options}
        showPeriod={hasFigures}
      />
      <KzScreen title="Google Business Profile" subtitle="Calls and website visits from the Google listing" notes={notes} panels={[calls]} />
      <KzAnalystDrawer tab="Google Business Profile" query={`client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`} />
    </>
  );
}
