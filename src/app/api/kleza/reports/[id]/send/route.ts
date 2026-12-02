import { NextResponse } from 'next/server';
import { loadClients } from '@/lib/clients';
import { loadOverview } from '@/lib/kleza/data';
import { invalidEmails, parseEmails } from '@/lib/kleza/emails';
import { sendMail, smtpSettings } from '@/lib/kleza/mailer';
import { renderPdf } from '@/lib/kleza/pdf';
import { getReport, periodForEntry, recordDelivery, reportUrl } from '@/lib/kleza/reports';
import { reportEmail } from '@/lib/kleza/report-email';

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
  const client = (await loadClients()).find((candidate) => candidate.domain === entry.domain);
  const to = parseEmails(typeof body.to === 'string' ? body.to : client?.reportTo);
  const cc = parseEmails([...parseEmails(typeof body.cc === 'string' ? body.cc : client?.reportCc), ...smtp.alwaysCc]).filter(
    (email) => !to.includes(email),
  );

  const bad = invalidEmails([...to, ...cc]);
  if (bad.length) return NextResponse.json({ error: `Not an email address: ${bad.join(', ')}` }, { status: 400 });
  if (!to.length) {
    return NextResponse.json(
      { error: `No recipient for ${entry.clientName}. Add one under Settings → Client integrations → Report email — To.` },
      { status: 400 },
    );
  }

  const at = new Date().toISOString();
  try {
    const [pdf, overview] = await Promise.all([
      renderPdf(new URL(request.url).origin, reportUrl(entry)),
      loadOverview(periodForEntry(entry), entry.domain),
    ]);
    const greeting = (typeof body.greeting === 'string' ? body.greeting : (client?.reportGreeting ?? '')).trim().slice(0, 80);
    const mail = reportEmail(overview, { greeting, sender: smtp.senderName });
    const result = await sendMail({
      to,
      cc,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: [{ filename: mail.filename, content: pdf, contentType: 'application/pdf' }],
    });
    const updated = await recordDelivery(entry.id, { at, to, cc, ok: true, messageId: result.messageId });
    return NextResponse.json({ ok: true, to, cc, rejected: result.rejected, report: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not send the report.';
    await recordDelivery(entry.id, { at, to, cc, ok: false, error: message.slice(0, 300) });
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
