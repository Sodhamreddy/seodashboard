import type { Metadata } from 'next';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzScreen } from '@/components/kleza/KzScreen';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { loadOverview } from '@/lib/kleza/data';
import { resolvePeriod } from '@/lib/kleza/period';
import { AnalystChat } from './AnalystChat';

export const metadata: Metadata = { title: 'AI Marketing Analyst · Kleza Reports' };
export const dynamic = 'force-dynamic';

export default async function AnalystPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = resolvePeriod(searchParams);
  const data = await loadOverview(period);
  const pack = buildAnalyst(data);

  const sources = [
    data.traffic.status === 'live' && 'GA4',
    data.ads.status === 'live' && 'Google Ads',
    data.positions.status === 'live' && data.positions.source,
    data.ai.status === 'live' && 'Gemini checks',
  ].filter(Boolean);

  return (
    <>
      <KzClientBar
        clients={data.ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={data.ctx.domain}
        name={data.ctx.name}
        live={data.live}
        month={period.month}
        compare={period.compare}
        options={period.options}
      />
      <KzScreen
        title="AI Marketing Analyst"
        subtitle="Ask by voice or chat about this client and month"
        notes={data.notes}
        panels={[
          <AnalystChat
            key="chat"
            pack={pack}
            context={`Context: ${period.month.label} vs ${period.compare.label} · ${sources.length ? sources.join(', ') : 'no connected sources'}`}
          />,
        ]}
      />
    </>
  );
}
