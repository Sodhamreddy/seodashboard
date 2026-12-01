import type { Metadata } from 'next';
import Link from 'next/link';
import { KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzWorkspaceBar } from '@/components/kleza/KzClientBar';
import { KzScreen } from '@/components/kleza/KzScreen';
import { loadClients } from '@/lib/clients';
import { resolvePeriod } from '@/lib/kleza/period';

export const metadata: Metadata = { title: 'Data import · Kleza Reports' };
export const dynamic = 'force-dynamic';

/**
 * Spreadsheet import has no backend yet. Every number on the client screens
 * comes from a live connection (GA4, Google Ads, Search Console, the SERP
 * Agent, Gemini checks), so this screen points at where those are set up.
 */
export default async function ImportPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = resolvePeriod(searchParams);
  const clients = await loadClients();

  return (
    <>
      <KzWorkspaceBar
        month={period.month}
        clientCount={clients.length}
        actions={
          <Link className="btn primary" href="/admin/clients">
            All clients
          </Link>
        }
      />
      <KzScreen
        title="Data import & quality"
        subtitle="Excel workbook upload, sheet and column mapping, validation"
        notes={[{ source: 'Data import', text: 'Workbook import is not connected yet; client data comes from live API connections.' }]}
        panels={[
          <KzNotConnected key="nc" title="Excel import is not connected yet" action={{ href: '/settings', label: 'Open client integrations' }}>
            Uploading a workbook and mapping its sheets and columns needs an import backend this app does not have yet. Client
            screens already report from live connections — Google Analytics, Google Ads, Search Console, the SERP Agent and AI
            checks — set per client under Settings → Client integrations.
          </KzNotConnected>,
        ]}
      />
    </>
  );
}
