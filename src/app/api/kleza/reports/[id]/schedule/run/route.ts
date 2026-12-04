import { NextResponse } from 'next/server';
import { deliverReport } from '@/lib/kleza/deliver';
import { getReport, setSchedule } from '@/lib/kleza/reports';
import { createExclusive } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Sends a report's scheduled email once it is due. Called by the server's
 * scheduler (lib/kleza/report-scheduler.ts), not by people: an email that is
 * not yet due, or already claimed by another server sharing `.data/`, is left
 * alone.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const entry = await getReport(params.id);
  const schedule = entry?.schedule;
  if (!entry || !schedule) return NextResponse.json({ ok: true, skipped: 'nothing scheduled' });
  if (schedule.at > new Date().toISOString()) return NextResponse.json({ ok: true, skipped: 'not due yet' });

  // One claim per schedule (its creation time is in the name), so a re-scheduled email can still go out.
  const claim = `reports/sent/${entry.id}-${schedule.createdAt.replace(/\D/g, '')}.lock`;
  if (!(await createExclusive(claim, new Date().toISOString()))) return NextResponse.json({ ok: true, skipped: 'already sent' });

  await setSchedule(entry.id, null);
  const result = await deliverReport(entry, {
    to: schedule.to,
    cc: schedule.cc,
    greeting: schedule.greeting,
    origin: schedule.origin || new URL(request.url).origin,
  });
  return result.ok ? NextResponse.json({ ok: true, to: result.to }) : NextResponse.json({ error: result.error }, { status: 502 });
}
