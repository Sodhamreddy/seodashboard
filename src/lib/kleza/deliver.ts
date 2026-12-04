/**
 * Emails a saved report: renders its PDF, writes the email from the month's
 * figures, sends it and records the delivery on the report. Shared by "Email
 * this report" and the scheduled send, so both produce the same email.
 * Server-only.
 */
import { loadClients } from '@/lib/clients';
import { loadOverview } from './data';
import { invalidEmails, parseEmails } from './emails';
import { sendMail, smtpSettings } from './mailer';
import { renderPdf } from './pdf';
import { periodForEntry, recordDelivery, reportUrl, type ReportEntry } from './reports';
import { reportEmail } from './report-email';

export type DeliveryResult = { ok: true; to: string[]; cc: string[]; rejected: string[]; report: ReportEntry | null } | { ok: false; error: string };

export async function deliverReport(
  entry: ReportEntry,
  options: { to: string[]; cc: string[]; greeting: string; origin: string },
): Promise<DeliveryResult> {
  const smtp = smtpSettings();
  const { to, cc } = options;
  const at = new Date().toISOString();
  if (!smtp.ready) {
    await recordDelivery(entry.id, { at, to, cc, ok: false, error: smtp.note });
    return { ok: false, error: smtp.note };
  }
  try {
    const [pdf, overview] = await Promise.all([renderPdf(options.origin, reportUrl(entry)), loadOverview(periodForEntry(entry), entry.domain)]);
    const mail = reportEmail(overview, { greeting: options.greeting.trim().slice(0, 80), sender: smtp.senderName });
    const result = await sendMail({
      to,
      cc,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: [{ filename: mail.filename, content: pdf, contentType: 'application/pdf' }],
    });
    const report = await recordDelivery(entry.id, { at, to, cc, ok: true, messageId: result.messageId });
    return { ok: true, to, cc, rejected: result.rejected, report };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not send the report.';
    await recordDelivery(entry.id, { at, to, cc, ok: false, error: message.slice(0, 300) });
    return { ok: false, error: message };
  }
}

/**
 * To, CC and greeting for a send: the typed ones, else the client's saved
 * ones; CC gains REPORT_CC and loses anyone already in To.
 */
export async function reportRecipients(
  domain: string,
  body: { to?: unknown; cc?: unknown; greeting?: unknown },
): Promise<{ to: string[]; cc: string[]; greeting: string } | { error: string }> {
  const smtp = smtpSettings();
  const client = (await loadClients()).find((candidate) => candidate.domain === domain);
  const to = parseEmails(typeof body.to === 'string' ? body.to : client?.reportTo);
  const cc = parseEmails([...parseEmails(typeof body.cc === 'string' ? body.cc : client?.reportCc), ...smtp.alwaysCc]).filter((email) => !to.includes(email));
  const bad = invalidEmails([...to, ...cc]);
  if (bad.length) return { error: `Not an email address: ${bad.join(', ')}` };
  if (!to.length) return { error: 'No recipient for {client}. Add one under Settings → Client integrations → Report email — To.' };
  const greeting = (typeof body.greeting === 'string' ? body.greeting : (client?.reportGreeting ?? '')).trim().slice(0, 80);
  return { to, cc, greeting };
}
