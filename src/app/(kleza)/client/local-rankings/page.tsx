import type { Metadata } from 'next';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { serperConfigured } from '@/lib/free-serp';
import { cityKeywords, citySeries, loadCitySerp } from '@/lib/kleza/city-serp';
import { clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { lockedClient } from '@/lib/viewer';
import { provenance } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import { periodQuery } from '@/lib/kleza/period';
import { CityRankingsView } from './CityRankingsView';

export const metadata: Metadata = { title: 'Local Rankings · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

/**
 * Local Rankings: the city keywords on Google search, one view. The monthly
 * workbook's scans and the checks run from here make one series; Search
 * Console's averages are not shown (they read as 37.0 and say little).
 */
export default async function LocalRankingsPage({ searchParams }: { searchParams?: Search }) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  const locked = await lockedClient();
  const [imported, citySerp, list] = await Promise.all([loadImported(ctx.domain), loadCitySerp(ctx.domain), cityKeywords(ctx.domain)]);
  const series = citySeries(citySerp, imported.serp);
  const ready = serperConfigured() && list.keywords.length > 0;
  const reason = !serperConfigured() ? 'Add the Serper API key in Settings first.' : !list.keywords.length ? 'Add keywords in Settings (Location | Keyword) first.' : undefined;
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;

  const notes: DataNote[] = [];
  if (imported.serp) notes.push({ source: 'Workbook', text: `Scans before the first check come from the imported workbook’s SERP tab (${provenance(imported.from.serp?.[''])}).` });
  if (citySerp.last) {
    notes.push({
      source: 'Google search',
      text: `Last check ${new Date(citySerp.last.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}: ${citySerp.last.checked} searched${citySerp.last.failed.length ? `, ${citySerp.last.failed.length} could not be checked` : ''}.`,
    });
  }

  return (
    <>
      <KzClientBar
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        name={ctx.name}
        live={Boolean(series)}
        month={period.month}
        compare={period.compare}
        options={period.options}
      />
      <KzScreen
        title="Local Rankings"
        subtitle={series ? `${series.rows.length} city searches on Google · ${new Set(series.rows.map((r) => r.location)).size} cities` : 'City keywords on Google search'}
        notes={notes}
        panels={[<CityRankingsView key={`city-${period.month.key}-${period.compare.key}`} upTo={period.month.to} compareTo={period.compare.to} series={series} domain={ctx.domain} count={list.keywords.length} ready={ready} reason={reason} canCheck={!locked} />]}
      />
      <KzAnalystDrawer tab="Local Rankings" query={query} />
    </>
  );
}
