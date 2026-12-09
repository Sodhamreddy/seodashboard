/**
 * Per-client figures for the All clients screen: the selected month against
 * the comparison month, for every client in the roster.
 *
 * Only the two months are fetched (not the Overview's three-month trail), and
 * every client loads in parallel, so the roster costs one round of provider
 * calls. A client whose load throws becomes a "No data" row carrying the
 * error, so one broken account cannot take the screen down.
 */
import type { Client } from '@/lib/clients';
import { providerIdsFor } from '@/lib/client-config';
import { adsMetrics, loadAds, loadAi, loadPositions, loadTraffic, positionMetric, trafficMetrics } from '@/lib/kleza/data';
import { isLive, missing, type Metric, type MetricFormat } from '@/lib/kleza/metrics';
import type { Period } from '@/lib/kleza/period';
import type { ReportEntry } from '@/lib/kleza/reports';

export type ClientStatus = 'On track' | 'Needs review' | 'No data';

/** One cell of the Operations connection matrix. */
export type Connection = {
  /** live: reporting · partial: configured but no data · off: not set up */
  state: 'live' | 'partial' | 'off';
  label: string;
  detail: string;
};

export type ClientAi = {
  status: 'live' | 'missing';
  cited: number;
  checked: number;
  mentioned: number;
  at: string | null;
  note: string;
};

export type ClientRow = {
  id: string;
  name: string;
  domain: string;
  users: Metric;
  sessions: Metric;
  organic: Metric;
  clicks: Metric;
  spend: Metric;
  conversions: Metric;
  position: Metric;
  ai: ClientAi;
  status: ClientStatus;
  /** Why the status is what it is, for its tooltip. */
  statusReason: string;
  lastReport: Pick<ReportEntry, 'id' | 'createdAt' | 'month' | 'compare'> | null;
  connections: Record<'ga4' | 'ads' | 'rankings' | 'ai' | 'gbp', Connection>;
  error?: string;
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A headline metric "fell" when it moved more than 10% the wrong way. */
const FALL_THRESHOLD = 10;

function deriveStatus(row: Pick<ClientRow, 'users' | 'clicks' | 'position' | 'ai'>, period: Period): {
  status: ClientStatus;
  reason: string;
} {
  const headline = [row.users, row.clicks, row.position];
  if (!headline.some(isLive) && row.ai.status !== 'live') {
    return { status: 'No data', reason: `No connected source returned figures for ${period.month.label}.` };
  }
  const falls = headline.filter(isLive).flatMap((metric) => {
    if (metric.prev == null || metric.prev === 0) return [];
    const pct = ((metric.value - metric.prev) / metric.prev) * 100;
    const worse = metric.better === 'up' ? -pct : pct;
    return worse > FALL_THRESHOLD ? [`${metric.label} ${metric.better === 'up' ? 'fell' : 'worsened'} ${worse.toFixed(1)}%`] : [];
  });
  if (falls.length) return { status: 'Needs review', reason: falls.join(' · ') };
  return {
    status: 'On track',
    reason: `No headline metric (website users, Google Ads clicks, average position) moved more than ${FALL_THRESHOLD}% the wrong way.`,
  };
}

function failedRow(client: Client, lastReport: ClientRow['lastReport'], error: string): ClientRow {
  const note = `Could not load figures for this client: ${error}`;
  const off: Connection = { state: 'off', label: 'Error', detail: note };
  const row = {
    users: missing('users', 'Website users', 'GA4', note),
    clicks: missing('clicks', 'Google Ads clicks', 'Google Ads', note),
    position: missing('position', 'Avg. Google position', 'Rankings', note, 'pos', 'down'),
    ai: { status: 'missing' as const, cited: 0, checked: 0, mentioned: 0, at: null, note },
  };
  return {
    id: client.id,
    name: client.name,
    domain: client.domain,
    ...row,
    sessions: missing('sessions', 'Sessions', 'GA4', note),
    organic: missing('organic', 'Organic sessions', 'GA4', note),
    spend: missing('spend', 'Google Ads spend', 'Google Ads', note, 'money2', 'none'),
    conversions: missing('conversions', 'Google Ads conversions', 'Google Ads', note, 'dec'),
    status: 'No data',
    statusReason: note,
    lastReport,
    connections: { ga4: off, ads: off, rankings: off, ai: off, gbp: off },
    error: note,
  };
}

export async function loadClientRow(client: Client, period: Period, last: ReportEntry | null): Promise<ClientRow> {
  const lastReport = last ? { id: last.id, createdAt: last.createdAt, month: last.month, compare: last.compare } : null;
  const months = [period.compare, period.month];

  try {
    const [traffic, ads, positions, aiRun, ids] = await Promise.all([
      loadTraffic(client.domain, months),
      loadAds(client.domain, months),
      loadPositions(client.domain),
      loadAi(client.domain),
      providerIdsFor(client.domain),
    ]);
    const t = trafficMetrics(traffic, period);
    const a = adsMetrics(ads, period);
    const position = positionMetric(positions);
    const ai: ClientAi = {
      status: aiRun.status,
      cited: aiRun.cited,
      checked: aiRun.checked,
      mentioned: aiRun.mentioned,
      at: aiRun.at,
      note: aiRun.note,
    };

    const connections: ClientRow['connections'] = {
      ga4:
        traffic.status === 'live'
          ? { state: 'live', label: 'Live', detail: traffic.provider }
          : ids.ga4PropertyId
            ? { state: 'partial', label: 'No data', detail: `Property ${ids.ga4PropertyId}: ${traffic.note}` }
            : { state: 'off', label: 'Not connected', detail: traffic.note },
      ads:
        ads.status === 'live'
          ? { state: 'live', label: 'Live', detail: ads.provider }
          : ids.adsCustomerId
            ? { state: 'partial', label: 'Not live', detail: `Customer ${ids.adsCustomerId}: ${ads.note}` }
            : { state: 'off', label: 'Not connected', detail: ads.note },
      rankings:
        positions.status === 'live'
          ? {
              state: 'live',
              label: positions.source,
              detail: positions.at ? `Latest check ${shortDate(positions.at)}` : 'Reporting',
            }
          : { state: 'off', label: 'None', detail: positions.note },
      ai:
        ai.status === 'live'
          ? { state: 'live', label: ai.at ? `Ran ${shortDate(ai.at)}` : 'Ran', detail: `${ai.cited} of ${ai.checked} answers cite the site` }
          : { state: 'off', label: 'Never run', detail: ai.note },
      gbp: ids.gmbLocationIds.length
        ? {
            state: 'live',
            label: ids.gmbLocationIds.length === 1 ? 'Listing set' : `${ids.gmbLocationIds.length} listings set`,
            detail: `Business Profile ID${ids.gmbLocationIds.length === 1 ? '' : 's'} ${ids.gmbLocationIds.join(', ')}${ids.source.gmb === 'env' ? ' (from the environment)' : ''}`,
          }
        : { state: 'off', label: 'Not set', detail: 'No Business Profile ID is saved for this client.' },
    };

    const base = { users: t.users, clicks: a.clicks, position, ai };
    const { status, reason } = deriveStatus(base, period);
    return {
      id: client.id,
      name: client.name,
      domain: client.domain,
      ...base,
      sessions: t.sessions,
      organic: t.organic,
      spend: a.spend,
      conversions: a.conversions,
      status,
      statusReason: reason,
      lastReport,
      connections,
    };
  } catch (error) {
    return failedRow(client, lastReport, error instanceof Error ? error.message : String(error));
  }
}

/* ── Agency totals ───────────────────────────────────────────────────── */

/** A Metric summed over clients, with how many clients it covers. */
export type AgencyTotal = Metric & { count: number; of: number };

/**
 * Sums the live values only: a client without the source is left out, never
 * counted as zero. The comparison total — and so the change badge — exists
 * only when every counted client has a comparison figure; otherwise the two
 * totals would cover different clients.
 */
export function agencyTotal(
  rows: ClientRow[],
  pick: (row: ClientRow) => Metric,
  key: string,
  label: string,
  source: string,
  format: MetricFormat,
  better: Metric['better'] = 'up',
): AgencyTotal {
  const live = rows.map(pick).filter(isLive);
  const value = live.length ? live.reduce((sum, metric) => sum + metric.value, 0) : null;
  const prev =
    live.length && live.every((metric) => metric.prev != null)
      ? live.reduce((sum, metric) => sum + (metric.prev ?? 0), 0)
      : null;
  return {
    key,
    label,
    source,
    status: live.length ? 'live' : 'missing',
    note: live.length ? undefined : `No client has live ${source} figures for this month.`,
    value,
    prev,
    series: [prev, value],
    format,
    better,
    count: live.length,
    of: rows.length,
  };
}
