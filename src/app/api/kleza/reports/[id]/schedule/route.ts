import { NextResponse } from 'next/server';
import { reportRecipients } from '@/lib/kleza/deliver';
import { smtpSettings } from '@/lib/kleza/mailer';
import { getReport, setSchedule } from '@/lib/kleza/reports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_AHEAD_DAYS = 90;

/**
 * Schedules a saved report's email for a set time.
 *
 * Body: `{ at: ISO timestamp, to?, cc?, greeting? }`. `at` is the moment to
 * send; the browser converts the picked local date and time. Recipients as
 * the send route takes them. Replaces any schedule already on the report;
 * the server's scheduler (src/instrumentation.ts) sends it when it is due.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const entry = await getReport(params.id);
  if (!entry) return NextResponse.json({ error: 'No such report.' }, { status: 404 });

  const smtp = smtpSettings();
  if (!smtp.ready) return NextResponse.json({ error: smtp.note }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { at?: unknown; to?: unknown; cc?: unknown; greeting?: unknown };
  const at = typeof body.at === 'string' ? new Date(body.at) : null;
  if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ error: 'Pick a date and time to send.' }, { status: 400 });
  if (at.getTime() < Date.now() + 60_000) return NextResponse.json({ error: 'Pick a time at least a minute from now.' }, { status: 400 });
  if (at.getTime() > Date.now() + MAX_AHEAD_DAYS * 86_400_000) {
    return NextResponse.json({ error: `Pick a time within the next ${MAX_AHEAD_DAYS} days.` }, { status: 400 });
  }

  const recipients = await reportRecipients(entry.domain, body);
  if ('error' in recipients) return NextResponse.json({ error: recipients.error.replace('{client}', entry.clientName) }, { status: 400 });

  const report = await setSchedule(entry.id, {
    at: at.toISOString(),
    ...recipients,
    origin: new URL(request.url).origin,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, report });
}

/** Cancels a report's scheduled email. */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const entry = await getReport(params.id);
  if (!entry) return NextResponse.json({ error: 'No such report.' }, { status: 404 });
  const report = await setSchedule(entry.id, null);
  return NextResponse.json({ ok: true, report });
}
