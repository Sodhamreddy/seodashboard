import type { Metadata } from 'next';
import Link from 'next/link';
import { KzWorkspaceBar } from '@/components/kleza/KzClientBar';
import { clientPeriod, loadOverview } from '@/lib/kleza/data';
import { smtpSettings } from '@/lib/kleza/mailer';
import { emailDraft } from '@/lib/kleza/report-email';
import { cityRankingSummary, gbpGap, importGap } from '@/lib/kleza/imported-metrics';
import { REPORT_SECTIONS, listReports, type ReportSectionKey } from '@/lib/kleza/reports';
import { ReportBuilder, type SectionAvailability } from './ReportBuilder';

export const metadata: Metadata = { title: 'Reports & History · Kleza Reports' };
export const dynamic = 'force-dynamic';

/**
 * Reports & History. The client and months come from the URL (`?client=` or
 * the active client, `?month=&compare=`), so the header's "Generate report"
 * lands here preset. Each section is marked ready only when its source has
 * live data for that client, which is what the builder ticks by default.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: { client?: string | string[]; month?: string | string[]; compare?: string | string[] };
}) {
  const asked = Array.isArray(searchParams?.client) ? searchParams?.client[0] : searchParams?.client;
  const period = await clientPeriod(searchParams, asked || null);
  const [data, history] = await Promise.all([loadOverview(period, asked || null), listReports()]);

  const smtp = smtpSettings();
  const ready = (live: boolean, note: string) => ({ ready: live, note: live ? '' : note });
  const anyLive = data.live;
  const imp = data.imported;
  const availability: SectionAvailability = {
    summary: ready(anyLive, 'No connected source has data for this month.'),
    kpis: ready(anyLive, 'No connected source has data for this month.'),
    metrics: ready(anyLive, 'No connected source has data for this month.'),
    traffic: ready(data.gaSource != null, data.traffic.note || `No website figures for ${period.month.label}.`),
    channels: ready(data.channels.length > 0, data.traffic.note || 'GA4 has no channel data for this month.'),
    ads: ready(data.adsSource != null, data.ads.note || `No Google Ads figures for ${period.month.label}.`),
    social: ready(data.social.status === 'live' || Boolean(imp.social[period.month.key]?.platforms.length), data.social.note || importGap('social', imp.social, period.month)),
    gbp: ready(Boolean(imp.gbp[period.month.key]), gbpGap(imp, period.month)),
    yelp: ready(Boolean(imp.yelp[period.month.key]), importGap('Yelp Ads', imp.yelp, period.month)),
    rankings: ready(data.positions.status === 'live', data.positions.note),
    local: ready(
      Boolean(imp.serp && cityRankingSummary(imp.serp, period)),
      imp.serp ? `No city keyword scan by ${period.month.label}.` : 'No city keyword rankings imported (the workbook’s SERP tab).',
    ),
    ai: ready(data.ai.status === 'live', data.ai.note),
    recs: ready(anyLive, 'Recommendations follow from the figures, and there are none yet.'),
  } satisfies Record<ReportSectionKey, { ready: boolean; note: string }>;

  const liveSources = [
    data.gaSource === 'ga4' && 'GA4',
    data.adsSource === 'live' && 'Google Ads',
    data.positions.status === 'live' && data.positions.source,
    data.ai.status === 'live' && 'Gemini checks',
    data.social.status === 'live' && 'Facebook + Instagram',
    imp.from.gbp?.[period.month.key]?.live && 'Google Business Profile',
    imp.months.includes(period.month.key) && 'Imported workbook',
  ].filter((source): source is string => Boolean(source));

  // A domain that is not in the roster can be previewed but not saved
  // (the API only accepts roster clients), so it is offered alongside them.
  const clients = data.ctx.clients.map((c) => ({ name: c.name, domain: c.domain }));
  if (!clients.some((c) => c.domain === data.ctx.domain)) clients.unshift({ name: data.ctx.name, domain: data.ctx.domain });

  return (
    <>
      <KzWorkspaceBar
        month={period.month}
        clientCount={data.ctx.clients.length}
        actions={
          <Link className="btn" href="/admin/clients">
            All Clients
          </Link>
        }
      />
      <ReportBuilder
        // Remount on a new selection so the default ticks follow its data.
        key={`${data.ctx.domain}:${period.month.key}:${period.compare.key}`}
        clients={clients}
        domain={data.ctx.domain}
        month={period.month.key}
        compare={period.compare.key}
        options={period.options}
        sections={REPORT_SECTIONS.map((section) => ({ ...section }))}
        availability={availability}
        history={history}
        brief={data.brief.text}
        liveSources={liveSources}
        recipients={{
          to: data.ctx.client?.reportTo ?? '',
          cc: data.ctx.client?.reportCc ?? '',
          greeting: data.ctx.client?.reportGreeting ?? '',
        }}
        email={emailDraft(data)}
        mail={{ ready: smtp.ready, note: smtp.note, alwaysCc: smtp.alwaysCc, from: smtp.from, sender: smtp.senderName }}
      />
    </>
  );
}
