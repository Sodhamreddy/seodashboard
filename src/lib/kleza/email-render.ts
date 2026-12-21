/**
 * The report email's layout: a plain letter, as an account manager writes it
 * by hand — "Hi Nikhil,", one line of introduction, a bold heading per channel
 * with a few bullets under it, and a sign-off.
 *
 * Under a channel's bullets, a small graph: each main figure as two bars,
 * last month in grey and this month in blue, built from HTML tables (no
 * images or scripts), so Gmail, Outlook and phone mail apps all draw it.
 *
 * Pure and import-free, so the Reports screen's Email preview and the email
 * that is actually sent are the same HTML.
 */

/** One figure of a section's graph, its values already formatted. */
export type EmailBar = {
  label: string;
  now: number;
  before: number | null;
  nowText: string;
  beforeText: string | null;
  /** "▲ 41.6%" and whether that is good news, as the report says it. */
  change: { text: string; tone: 'good' | 'bad' | 'flat' } | null;
};

export type EmailSection = { title: string; bullets: string[]; chart?: EmailBar[] };

export type EmailDraft = {
  subject: string;
  /** "October 2026" */
  month: string;
  /** The graphs' month names: "Nov" and "Oct". */
  monthShort?: string;
  prevShort?: string;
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

const GREY = '#CBD5E1';
const BLUE = '#1D63D8';
const TONE: Record<'good' | 'bad' | 'flat', string> = { good: '#15803D', bad: '#B91C1C', flat: '#64748B' };

/** A bar as a table cell of a given width: the one shape every mail app draws. */
function bar(width: number, color: string) {
  if (width <= 0) return '&nbsp;';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${width}%" style="border-collapse:collapse;width:${width}%"><tr><td height="12" bgcolor="${color}" style="background:${color};height:12px;font-size:0;line-height:0;border-radius:0 3px 3px 0">&nbsp;</td></tr></table>`;
}

/** The section's figures, each as last month's bar above this month's, scaled to the larger of the two. */
function chart(bars: EmailBar[], draft: EmailDraft) {
  const now = esc(draft.monthShort ?? 'This month');
  const before = esc(draft.prevShort ?? 'Last month');
  const key = `<span style="display:inline-block;width:10px;height:10px;background:${GREY};border-radius:2px;vertical-align:middle"></span>&nbsp;${before} &nbsp;&nbsp; <span style="display:inline-block;width:10px;height:10px;background:${BLUE};border-radius:2px;vertical-align:middle"></span>&nbsp;${now}`;
  const rows = bars
    .map((b) => {
      const top = Math.max(b.now, b.before ?? 0) || 1;
      const w = (v: number) => (v > 0 ? Math.max(2, Math.round((v / top) * 100)) : 0);
      const label = `<tr><td colspan="3" style="padding:10px 0 3px;font-size:13px;font-weight:bold;color:#1F1F1F">${esc(b.label)}${
        b.change ? ` <span style="font-weight:bold;color:${TONE[b.change.tone]}">${esc(b.change.text)}</span>` : ''
      }</td></tr>`;
      const line = (name: string, width: number, color: string, value: string, strong: boolean) =>
        `<tr><td width="44" style="width:44px;padding:2px 0;font-size:12px;color:#64748B">${name}</td><td style="padding:2px 0">${bar(width, color)}</td><td width="96" align="right" style="width:96px;padding:2px 0 2px 10px;font-size:12px;white-space:nowrap;color:${strong ? '#1F1F1F' : '#64748B'};${strong ? 'font-weight:bold' : ''}">${esc(value)}</td></tr>`;
      return (
        label +
        (b.before != null && b.beforeText != null ? line(before, w(b.before), GREY, b.beforeText, false) : '') +
        line(now, w(b.now), BLUE, b.nowText, true)
      );
    })
    .join('');
  // Indented under the bullets; the padding sits on a wrapper so the table's 100% never overflows.
  return `<div style="padding:10px 0 4px 26px;max-width:540px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;width:100%"><tr><td colspan="3" style="padding:0 0 2px;font-size:12px;color:#64748B">${key}</td></tr>${rows}</table></div>`;
}

export function renderEmail(draft: EmailDraft, { greeting, sender }: { greeting: string; sender: string }) {
  const text = [
    greetingLine(greeting),
    '',
    intro(draft),
    ...draft.sections.flatMap((section) => [
      '',
      `${section.title}:`,
      ...section.bullets.map((bullet) => `  • ${bullet}`),
      ...(section.chart ?? []).map(
        (bar) => `    ${bar.label}: ${bar.beforeText != null ? `${draft.prevShort ?? 'Before'} ${bar.beforeText} → ` : ''}${draft.monthShort ?? 'Now'} ${bar.nowText}`,
      ),
    ]),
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
          .join('')}</ul>` +
        (section.chart?.length ? chart(section.chart, draft) : ''),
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
