/**
 * Report email over SMTP — the agency's own mailbox (Gmail / Google Workspace
 * with an app password, Outlook / Office 365, or any SMTP server).
 *
 *   SMTP_HOST        smtp.gmail.com · smtp.office365.com
 *   SMTP_PORT        465 (SSL) or 587 (STARTTLS)
 *   SMTP_USER        the mailbox login
 *   SMTP_PASS        its app password
 *   REPORT_FROM      the sending address, "reports@kleza.io" or "Name <reports@kleza.io>"
 *                    (defaults to SMTP_USER); only its address is used
 *   REPORT_FROM_NAME the name the email arrives from and is signed with
 *                    (defaults to "Kleza")
 *   REPORT_CC        optional: copied on every report, e.g. the agency inbox
 *   REPORT_SITE_URL  optional: this dashboard's address, for the email's logo,
 *                    badge and "View your dashboard" button
 *                    (defaults to https://seodashboard.kleza.io)
 *
 * Server-only.
 */
import nodemailer from 'nodemailer';
import { parseEmails } from './emails';

export function smtpSettings() {
  const host = process.env.SMTP_HOST?.trim() ?? '';
  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  const user = process.env.SMTP_USER?.trim() ?? '';
  const pass = process.env.SMTP_PASS?.trim() ?? '';
  // The address from REPORT_FROM (or the login); the name is always the agency's,
  // whatever display name REPORT_FROM carries — reports arrive from "Kleza".
  const raw = process.env.REPORT_FROM?.trim() || user;
  const address = raw.match(/<([^>]+)>/)?.[1]?.trim() || raw.replace(/^.*\s/, '').trim();
  const name = (process.env.REPORT_FROM_NAME?.trim() || 'Kleza').replace(/["<>]/g, '');
  const from = address ? `"${name}" <${address}>` : '';
  const missing = [!host && 'SMTP_HOST', !user && 'SMTP_USER', !pass && 'SMTP_PASS'].filter(Boolean) as string[];
  return {
    host,
    port,
    user,
    pass,
    from,
    /** The name the email arrives from, and its sign-off. */
    senderName: name,
    alwaysCc: parseEmails(process.env.REPORT_CC),
    /** Where the email's images and dashboard button point: images in mail need a full address. */
    site: (process.env.REPORT_SITE_URL?.trim() || 'https://seodashboard.kleza.io').replace(/\/+$/, ''),
    ready: missing.length === 0,
    /** Phrased as the fix. */
    note: missing.length ? 'Report email is not set up on the server yet.' : '',
  };
}

export type MailResult = { messageId: string; accepted: string[]; rejected: string[] };

export async function sendMail(message: {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
}): Promise<MailResult> {
  const smtp = smtpSettings();
  if (!smtp.ready) throw new Error(smtp.note);

  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.pass },
  });
  const info = await transport.sendMail({
    from: smtp.from,
    to: message.to,
    cc: message.cc,
    subject: message.subject,
    text: message.text,
    html: message.html,
    attachments: message.attachments,
  });
  const list = (value: unknown) => (Array.isArray(value) ? value.map((entry) => String(typeof entry === 'object' && entry && 'address' in entry ? (entry as { address: string }).address : entry)) : []);
  return { messageId: String(info.messageId ?? ''), accepted: list(info.accepted), rejected: list(info.rejected) };
}
