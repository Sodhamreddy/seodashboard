import { NextResponse } from 'next/server';
import { loadClients } from '@/lib/clients';
import { normalizeDomain } from '@/lib/env';
import { resolvePeriod } from '@/lib/kleza/period';
import { createReport, isSectionKey, listReports, parseSections, reportUrl } from '@/lib/kleza/reports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Saved reports, newest first; `?client=domain` narrows to one client. */
export async function GET(request: Request) {
  const client = new URL(request.url).searchParams.get('client');
  const domain = client ? normalizeDomain(client) : '';
  const reports = await listReports();
  return NextResponse.json({ reports: domain ? reports.filter((entry) => entry.domain === domain) : reports });
}

/**
 * Saves a report entry and returns the URL that renders it.
 *
 * Body: `{ domain, month: 'YYYY-MM', compare: 'YYYY-MM', sections: string[] }`.
 * The domain must be a roster client and both months must be ones the period
 * picker offers (`resolvePeriod` returns them unchanged), so a history entry
 * can only ever name a report the dashboard itself could show.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    domain?: unknown;
    month?: unknown;
    compare?: unknown;
    sections?: unknown;
  } | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Send a JSON body with domain, month, compare and sections.' }, { status: 400 });
  }

  const domain = normalizeDomain(typeof body.domain === 'string' ? body.domain : '');
  const clients = await loadClients();
  const client = clients.find((entry) => entry.domain === domain);
  if (!client) {
    return NextResponse.json({ error: 'Choose a client from the roster.' }, { status: 400 });
  }

  const month = typeof body.month === 'string' ? body.month : '';
  const compare = typeof body.compare === 'string' ? body.compare : '';
  const period = resolvePeriod({ month, compare });
  if (period.month.key !== month || period.compare.key !== compare) {
    return NextResponse.json(
      { error: 'Pick a complete month from the last twelve and an earlier month to compare it with.' },
      { status: 400 },
    );
  }

  if (!Array.isArray(body.sections) || body.sections.length === 0) {
    return NextResponse.json({ error: 'Include at least one section.' }, { status: 400 });
  }
  const names = body.sections.map((section) => (typeof section === 'string' ? section : ''));
  const unknown = names.filter((name) => !isSectionKey(name));
  if (unknown.length) {
    return NextResponse.json({ error: `Unknown section: ${unknown.join(', ') || '(blank)'}.` }, { status: 400 });
  }

  const report = await createReport({
    domain,
    clientName: client.name,
    month,
    compare,
    sections: parseSections(names),
  });

  return NextResponse.json({ ok: true, report, url: reportUrl(report), pdfUrl: reportUrl(report, true) });
}
