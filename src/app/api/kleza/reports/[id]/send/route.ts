import { NextResponse } from 'next/server';
import { deliverReport, reportRecipients } from '@/lib/kleza/deliver';
import { smtpSettings } from '@/lib/kleza/mailer';
import { getReport } from '@/lib/kleza/reports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Emails a saved report as a PDF to its client.
 *
 * Body (optional): `{ to?: string, cc?: string, greeting?: string }` — typed
 * lists that override the client's saved recipients for this one send, and the
 * name after "Hi". Without them it uses the client's "Report email" fields from
 * Settings, plus REPORT_CC.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const entry = await getReport(params.id);
  if (!entry) return NextResponse.json({ error: 'No such report.' }, { status: 404 });

  const smtp = smtpSettings();
  if (!smtp.ready) return NextResponse.json({ error: smtp.note }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { to?: unknown; cc?: unknown; greeting?: unknown };
  const recipients = await reportRecipients(entry.domain, body);
  if ('error' in recipients) return NextResponse.json({ error: recipients.error.replace('{client}', entry.clientName) }, { status: 400 });

  const result = await deliverReport(entry, { ...recipients, origin: new URL(request.url).origin });
  return result.ok
    ? NextResponse.json({ ok: true, to: result.to, cc: result.cc, rejected: result.rejected, report: result.report })
    : NextResponse.json({ error: result.error }, { status: 502 });
}
