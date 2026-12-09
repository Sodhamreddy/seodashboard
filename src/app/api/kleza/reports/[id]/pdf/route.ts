import { NextResponse } from 'next/server';
import { PdfUnavailable, renderPdf } from '@/lib/kleza/pdf';
import { getReport, reportUrl } from '@/lib/kleza/reports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** A saved report as a PDF file — the same bytes the email attaches. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const entry = await getReport(params.id);
  if (!entry) return NextResponse.json({ error: 'No such report.' }, { status: 404 });

  try {
    const pdf = await renderPdf(new URL(request.url).origin, reportUrl(entry));
    const name = `${entry.clientName.replace(/[^\w-]+/g, '-')}-${entry.month.replace('..', '-to-')}-report.pdf`;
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
