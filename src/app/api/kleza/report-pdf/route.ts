import { NextResponse } from 'next/server';
import { loadClientContext } from '@/lib/kleza/data';
import { PdfUnavailable, renderPdf } from '@/lib/kleza/pdf';
import { resolvePeriod } from '@/lib/kleza/period';
import { clientSessionEnded } from '@/lib/viewer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The client report for any client and period as a PDF file:
 * `?client=domain&month=YYYY-MM&compare=YYYY-MM[&sections=a,b]`.
 * Printed by the server's Chrome, so it carries no browser header, footer or
 * URL the way the browser's own "Save as PDF" does.
 */
export async function GET(request: Request) {
  if (await clientSessionEnded()) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const url = new URL(request.url);
  const params = new URLSearchParams();
  for (const key of ['client', 'month', 'compare', 'sections']) {
    const value = url.searchParams.get(key);
    if (value) params.set(key, value);
  }
  const ctx = await loadClientContext(params.get('client'));
  const period = resolvePeriod({ month: params.get('month') ?? undefined, compare: params.get('compare') ?? undefined });
  params.set('client', ctx.domain);
  params.set('month', period.month.key);
  params.set('compare', period.compare.key);

  try {
    const pdf = await renderPdf(url.origin, `/client-report?${params.toString()}`);
    const name = `${ctx.name.replace(/[^\w-]+/g, '-')}-${period.month.key}-report.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof PdfUnavailable ? 503 : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not render the PDF.' }, { status });
  }
}
