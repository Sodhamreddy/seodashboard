/**
 * A client screen whose data source the app has no API for yet (Yelp Ads,
 * social media). It keeps its place in the sidebar and the client header, and
 * says plainly what is missing — no sample figures under a real client's name.
 *
 * Server component: it reads the active client and period itself.
 */
import { loadClientContext } from '@/lib/kleza/data';
import { periodQuery, resolvePeriod } from '@/lib/kleza/period';
import { KzAnalystDrawer } from './KzAnalyst';
import { KzNotConnected } from './KzBlocks';
import { KzClientBar } from './KzClientBar';
import { KzScreen } from './KzScreen';

export async function KzUnconnectedScreen({
  title,
  source,
  shows,
  searchParams,
}: {
  title: string;
  /** "Yelp Ads" */
  source: string;
  /** What the screen will report once connected. */
  shows: string;
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = resolvePeriod(searchParams);
  const ctx = await loadClientContext();

  return (
    <>
      <KzClientBar
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        name={ctx.name}
        live={false}
        month={period.month}
        compare={period.compare}
        options={period.options}
      />
      <KzScreen
        title={title}
        subtitle={`${period.month.label} vs ${period.compare.label}`}
        notes={[{ source, text: `${source} has no API connection in this app yet, so nothing is reported for ${ctx.name}.` }]}
        panels={[
          <KzNotConnected key="nc" title={`${source} is not connected yet`}>
            Once {source} is connected, this screen shows {shows} for {ctx.name}, month by month against the comparison month.
            Until then nothing is shown here — no sample figures appear under a client’s name.
          </KzNotConnected>,
        ]}
      />
      <KzAnalystDrawer tab={title} query={`client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`} />
    </>
  );
}
