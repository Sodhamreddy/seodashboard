/**
 * The report email's layout: a plain letter, as an account manager writes it
 * by hand — "Hi Nikhil,", one line of introduction, a bold heading per channel
 * with a few bullets under it, and a sign-off.
 *
 * Pure and import-free, so the Reports screen's Email preview and the email
 * that is actually sent are the same HTML.
 */

export type EmailSection = { title: string; bullets: string[] };

export type EmailDraft = {
  subject: string;
  /** "October 2026" */
  month: string;
  /** "Digital Marketing and Social Media Report" */
  kind: string;
  sections: EmailSection[];
  /** Channels left out of the email because they have no data for this client. */
  skipped: string[];
  /** The attached PDF's file name. */
  filename: string;
};

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Hi Nikhil," — or "Hello," without a name. */
export function greetingLine(name: string) {
  const trimmed = name.trim();
  return trimmed ? `Hi ${trimmed},` : 'Hello,';
}

function intro(draft: EmailDraft) {
  const attached = `Please find attached the ${draft.kind} for ${draft.month}.`;
  return draft.sections.length
    ? `${attached} Below is a brief overview of this month’s performance across key channels:`
    : attached;
}

const CLOSING =
  'The full report is attached as a PDF. Please let us know if you have any questions or would like to discuss any of these results.';

export function renderEmail(draft: EmailDraft, { greeting, sender }: { greeting: string; sender: string }) {
  const text = [
    greetingLine(greeting),
    '',
    intro(draft),
    ...draft.sections.flatMap((section) => ['', `${section.title}:`, ...section.bullets.map((bullet) => `  • ${bullet}`)]),
    '',
    CLOSING,
    '',
    'Best regards,',
    ...(sender ? [sender] : []),
  ].join('\n');

  const p = (body: string, margin = '0 0 14px') => `<p style="margin:${margin}">${body}</p>`;
  const sections = draft.sections
    .map(
      (section) =>
        p(`<b>${esc(section.title)}:</b>`, '18px 0 6px') +
        `<ul style="margin:0;padding-left:26px">${section.bullets
          .map((bullet) => `<li style="margin:0 0 4px">${esc(bullet)}</li>`)
          .join('')}</ul>`,
    )
    .join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="max-width:760px;padding:4px 2px;font-family:Mulish,Calibri,'Segoe UI',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1F1F1F">
${p(esc(greetingLine(greeting)))}
${p(esc(intro(draft)))}
${sections}
${p(esc(CLOSING), '20px 0 14px')}
${p(`Best regards,${sender ? `<br>${esc(sender)}` : ''}`, '0')}
</div>
</body></html>`;

  return { text, html };
}
