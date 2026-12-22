/**
 * The report email's layout: a letter from the account manager — "Hi Nikhil,",
 * one line of introduction, a heading per channel with a few bullets, and the
 * agency's signature — in a centred column on a white page: Kleza's logo and
 * the month over a thin blue rule, the client's name, the month's headline
 * figures in one strip (as the PDF's cover), and under each channel a compact
 * scorecard: each figure's name over a small two-bar graph (last month grey,
 * this month blue), then both months' values and the change.
 *
 * HTML tables with inline styles, so Gmail, Outlook and phone mail apps draw it
 * the same; on a phone the headline strip and the signature stack. The only
 * images are the logos, the badge and two icons, each with alt text for mail
 * apps that hold images back.
 *
 * Pure (its one import is constants), so the Reports screen's Email preview and
 * the email that is actually sent are the same HTML.
 */
import { AGENCY } from './brand';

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
  /** The header band: "AHNS" and "October 2026". */
  client?: string;
  compareMonth?: string;
  /** The month's headline figures, as the PDF's cover shows them. */
  glance?: EmailBar[];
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
const NAVY = '#061A31';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const FONT = "'Segoe UI',Calibri,Arial,Helvetica,sans-serif";
const TONE: Record<'good' | 'bad' | 'flat', string> = { good: '#15803D', bad: '#B91C1C', flat: MUTED };
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** The change as a coloured word-sized pill: "▲ 41.6%". */
const pill = (change: EmailBar['change']) =>
  change
    ? `<span style="display:inline-block;padding:1px 7px;border-radius:9px;font-size:12px;font-weight:bold;color:${TONE[change.tone]};background:${
        change.tone === 'good' ? '#DCFCE7' : change.tone === 'bad' ? '#FEE2E2' : '#F1F5F9'
      }">${esc(change.text)}</span>`
    : '';

/** A thin bar, its length this value's share of the larger month. */
function thinBar(value: number, top: number, color: string, height: number) {
  const width = value > 0 ? Math.max(2, Math.round((value / (top || 1)) * 100)) : 0;
  if (!width) return `<div style="height:${height}px;font-size:0;line-height:0">&nbsp;</div>`;
  return `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%"><tr><td width="${width}%" height="${height}" bgcolor="${color}" style="width:${width}%;height:${height}px;background:${color};font-size:0;line-height:0;border-radius:0 2px 2px 0">&nbsp;</td>${
    width < 100 ? '<td style="font-size:0;line-height:0">&nbsp;</td>' : ''
  }</tr></table>`;
}

/**
 * A channel's figures as a scorecard: one row a figure, its name over a small
 * graph (last month's bar above this month's), then each month's value and the change.
 */
function scorecard(bars: EmailBar[], draft: EmailDraft) {
  const now = esc(draft.monthShort ?? 'This month');
  const before = esc(draft.prevShort ?? 'Last month');
  const head = (text: string, align: string, width: number) =>
    `<td align="${align}" width="${width}%" style="width:${width}%;padding:8px 12px;font-size:11px;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;color:${MUTED};border-bottom:1px solid ${LINE}">${text}</td>`;
  const rows = bars
    .map((b, i) => {
      const top = Math.max(b.now, b.before ?? 0);
      const edge = i === bars.length - 1 ? '' : `border-bottom:1px solid ${LINE};`;
      return `<tr>
<td style="${edge}padding:10px 12px">
<div style="font-size:13px;font-weight:bold;color:${NAVY};margin:0 0 6px">${esc(b.label)}</div>
<div style="max-width:220px">${b.before != null ? thinBar(b.before, top, GREY, 5) + '<div style="height:3px;font-size:0;line-height:0">&nbsp;</div>' : ''}${thinBar(b.now, top, BLUE, 7)}</div>
</td>
<td align="right" style="${edge}padding:10px 12px;font-size:13px;color:${MUTED};white-space:nowrap">${b.beforeText != null ? esc(b.beforeText) : '–'}</td>
<td align="right" style="${edge}padding:10px 12px;font-size:14px;font-weight:bold;color:${NAVY};white-space:nowrap">${esc(b.nowText)}</td>
<td align="right" style="${edge}padding:10px 12px;white-space:nowrap">${pill(b.change) || `<span style="color:${MUTED}">–</span>`}</td>
</tr>`;
    })
    .join('');
  return `<table ${TABLE} width="100%" style="border-collapse:separate;width:100%;table-layout:fixed;margin:12px 0 0;border:1px solid ${LINE};border-radius:10px">
<tr>${head('Figure', 'left', 46)}${head(before, 'right', 17)}${head(now, 'right', 17)}${head('Change', 'right', 20)}</tr>${rows}</table>`;
}

/** The headline figures in one strip, divided like the PDF cover's tiles: name, big number, change, last month. */
function glance(bars: EmailBar[], draft: EmailDraft) {
  const shown = bars.slice(0, 4);
  const width = Math.floor(100 / shown.length);
  const cells = shown
    .map(
      (b, i) => `<td class="kz-stack kz-glance" width="${width}%" valign="top" style="width:${width}%;padding:14px 16px;${
        i ? `border-left:1px solid ${LINE};` : ''
      }">
<div style="font-size:11px;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;color:${MUTED}">${esc(b.label)}</div>
<div style="font-size:24px;line-height:1.2;font-weight:bold;color:${NAVY};margin:6px 0 6px">${esc(b.nowText)}</div>
<div>${pill(b.change)}${b.beforeText != null ? `<span style="font-size:11px;color:${MUTED}">&nbsp; ${esc(draft.prevShort ?? 'Before')}: ${esc(b.beforeText)}</span>` : ''}</div>
</td>`,
    )
    .join('');
  return `<table ${TABLE} width="100%" style="border-collapse:separate;width:100%;table-layout:fixed;background:#F8FAFC;border:1px solid ${LINE};border-radius:10px"><tr>${cells}</tr></table>`;
}

/** A full address for a file under public/, or the path itself for the in-app preview. */
const at = (site: string, path: string) => `${site}${path}`;

/** The agency's signature, as its own email signature: sign-off and logo, website and address, badge. */
function signature(site: string) {
  const icon = (src: string, alt: string) =>
    `<img src="${esc(at(site, src))}" width="16" height="16" alt="${alt}" style="display:block;width:16px;height:16px;border:0">`;
  const contact = (img: string, body: string) =>
    `<tr><td width="26" valign="top" style="width:26px;padding:0 0 12px">${img}</td><td valign="top" style="padding:0 0 12px;font-size:12.5px;line-height:1.5;color:${AGENCY.ink}">${body}</td></tr>`;
  return `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%;margin-top:6px"><tr>
<td class="kz-stack" width="32%" valign="top" style="width:32%;padding:0 14px 0 0">
<div style="font-size:17px;color:${AGENCY.ink}">${esc(AGENCY.signOff)}</div>
<div style="font-size:24px;line-height:1.3;font-weight:bold;color:${AGENCY.ink};margin:6px 0 16px">${esc(AGENCY.team)}</div>
<img src="${esc(at(site, AGENCY.logo))}" width="160" height="36" alt="${AGENCY.name}" style="display:block;width:160px;height:36px;border:0;font-size:20px;font-weight:bold;color:${AGENCY.ink}">
</td>
<td class="kz-stack kz-rule" valign="top" style="padding:4px 12px 0 16px;border-left:2px solid ${AGENCY.rule}">
<table ${TABLE} style="border-collapse:collapse">${contact(icon(AGENCY.iconWeb, 'Web'), `<a href="${AGENCY.webUrl}" target="_blank" style="color:${AGENCY.ink};text-decoration:none">${esc(AGENCY.web)}</a>`)}${contact(
    icon(AGENCY.iconPin, 'Address'),
    AGENCY.address.map((line) => `<span style="white-space:nowrap">${esc(line)}</span>`).join('<br>'),
  )}</table>
</td>
<td class="kz-stack kz-badge" width="96" valign="top" align="right" style="width:96px;padding-top:2px">
<img src="${esc(at(site, AGENCY.badge))}" width="88" height="88" alt="${AGENCY.badgeAlt}" style="display:block;width:88px;height:88px;border:0">
</td>
</tr></table>`;
}

/**
 * `site` is this dashboard's address, for the logos, badge and icons
 * (https://seodashboard.kleza.io); the in-app preview leaves it empty, so the
 * paths load from whichever server shows it.
 */
export function renderEmail(draft: EmailDraft, { greeting, sender, site = '' }: { greeting: string; sender: string; site?: string }) {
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
    AGENCY.signOff,
    AGENCY.team,
    `${sender || AGENCY.name} · ${AGENCY.web}`,
    AGENCY.address.join(' '),
  ].join('\n');

  const p = (body: string, margin = '0 0 14px') => `<p style="margin:${margin}">${body}</p>`;
  const row = (body: string, padding: string) => `<tr><td style="padding:${padding}">${body}</td></tr>`;
  const sections = draft.sections
    .map((section) =>
      row(
        `<div style="font-size:17px;font-weight:bold;color:${NAVY};padding:0 0 0 10px;border-left:3px solid ${BLUE};line-height:1.3">${esc(section.title)}</div>` +
          `<ul style="margin:10px 0 0;padding-left:22px">${section.bullets.map((bullet) => `<li style="margin:0 0 4px">${esc(bullet)}</li>`).join('')}</ul>` +
          (section.chart?.length ? scorecard(section.chart, draft) : ''),
        '22px 0 0',
      ),
    )
    .join('');
  const header = row(
    `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%"><tr>
<td valign="middle"><img src="${esc(at(site, AGENCY.logo))}" width="132" height="30" alt="${AGENCY.name}" style="display:block;width:132px;height:30px;border:0;font-size:20px;font-weight:bold;color:${AGENCY.ink}"></td>
<td valign="middle" align="right" style="font-size:12px;color:${MUTED};line-height:1.4"><span style="font-size:11px;font-weight:bold;letter-spacing:.1em;text-transform:uppercase;color:${BLUE}">Monthly marketing report</span><br>${esc(draft.month)}</td>
</tr></table>`,
    `0 0 16px;border-bottom:3px solid ${BLUE}`,
  );
  const title = row(
    `${draft.client ? `<div style="font-size:26px;line-height:1.25;font-weight:bold;color:${NAVY}">${esc(draft.client)}</div>` : ''}
<div style="font-size:14px;color:${MUTED};margin-top:2px">${esc(draft.month)}${draft.compareMonth ? ` compared with ${esc(draft.compareMonth)}` : ''}</div>`,
    '20px 0 4px',
  );

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@media (max-width:560px){.kz-stack{display:block !important;width:100% !important;box-sizing:border-box !important;padding-left:0 !important;padding-right:0 !important}.kz-glance{padding:12px 14px !important;border-left:0 !important}.kz-glance + .kz-glance{border-top:1px solid ${LINE} !important}.kz-badge{text-align:left !important;padding-top:6px !important}.kz-rule{border-left:0 !important;border-top:2px solid ${AGENCY.rule} !important;padding-top:14px !important;margin-top:14px}}</style></head>
<body style="margin:0;padding:0;background:#FFFFFF">
<table ${TABLE} width="100%" bgcolor="#FFFFFF" style="border-collapse:collapse;width:100%;background:#FFFFFF"><tr><td align="center" style="padding:24px 16px">
<table ${TABLE} width="720" style="border-collapse:collapse;width:100%;max-width:720px;font-family:${FONT};font-size:15px;line-height:1.55;color:#1F2937;text-align:left">
${header}
${title}
${row(p(esc(greetingLine(greeting))) + p(esc(intro(draft)), '0'), '14px 0 4px')}
${draft.glance?.length ? row(glance(draft.glance, draft), '14px 0 0') : ''}
${sections}
${row(p(esc(CLOSING), '0'), '26px 0 0')}
${row(signature(site), `24px 0 0`)}
${row(`<div style="font-size:11px;color:#94A3B8;border-top:1px solid ${LINE};padding-top:12px">${esc(draft.client ? `${draft.client} · ${draft.month} report` : `${draft.month} report`)} · prepared by ${esc(sender || AGENCY.name)} · <a href="${AGENCY.webUrl}" style="color:#94A3B8">${esc(AGENCY.web)}</a></div>`, '24px 0 0')}
</table>
</td></tr></table>
</body></html>`;

  return { text, html };
}
