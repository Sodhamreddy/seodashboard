import { NextResponse } from 'next/server';
import { buildAnalyst } from '@/lib/kleza/analyst';
import { loadOverview } from '@/lib/kleza/data';
import { resolvePeriod } from '@/lib/kleza/period';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The AI analyst's answers for the active client (or `?client=domain`) and
 * period, built from the same figures the screens show. Fetched when the
 * drawer first opens on a screen that has not already computed them.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const period = resolvePeriod({
    month: params.get('month') ?? undefined,
    compare: params.get('compare') ?? undefined,
  });
  const overview = await loadOverview(period, params.get('client'));
  return NextResponse.json(buildAnalyst(overview));
}
