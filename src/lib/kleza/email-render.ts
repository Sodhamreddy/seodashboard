/**
 * The report email's layout: a letter from the account manager — "Hi Nikhil,",
 * one line of introduction, a heading per channel with a few bullets, and the
 * agency's signature — set in a card: a dark band with Kleza's logo, the client
 * and month, the month's headline figures "at a glance" (as the PDF's cover)
 * with a button to the live dashboard, and under each channel its figures as
 * small graphs, two to a row, last month's bar in grey above this month's in blue.
 *
 * HTML tables with inline styles, so Gmail, Outlook and phone mail apps draw it
 * the same; on a phone the two-to-a-row cells stack. The only images are the
 * logos, the badge and two icons, each with alt text for mail apps that hold
 * images back.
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

/** A bar with its value just past its end; bars stop at 78% so the value always has room. */
function bar(value: number, top: number, color: string, text: string, strong: boolean) {
  const width = value > 0 ? Math.max(2, Math.round((value / (top || 1)) * 78)) : 0;
  const cell = width
    ? `<td width="${width}%" height="10" bgcolor="${color}" style="width:${width}%;height:10px;background:${color};font-size:0;line-height:0;border-radius:0 3px 3px 0">&nbsp;</td>`
    : '';
  return `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%"><tr>${cell}<td style="padding-left:8px;font-size:12px;white-space:nowrap;color:${
    strong ? NAVY : MUTED
  };${strong ? 'font-weight:bold' : ''}">${esc(text)}</td></tr></table>`;
}

/** One figure: its name and change, then last month's bar above this month's. */
function figure(b: EmailBar, draft: EmailDraft) {
  const top = Math.max(b.now, b.before ?? 0);
  const line = (name: string, value: number, color: string, text: string, strong: boolean) =>
    `<tr><td width="34" style="width:34px;padding:2px 0;font-size:11px;color:${MUTED}">${name}</td><td style="padding:2px 0">${bar(value, top, color, text, strong)}</td></tr>`;
  return `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%">
<tr><td colspan="2" style="padding:0 0 5px;font-size:13px;font-weight:bold;color:${NAVY}">${esc(b.label)}&nbsp; ${pill(b.change)}</td></tr>${
    b.before != null && b.beforeText != null ? line(esc(draft.prevShort ?? 'Before'), b.before, GREY, b.beforeText, false) : ''
  }${line(esc(draft.monthShort ?? 'Now'), b.now, BLUE, b.nowText, true)}</table>`;
}

/** A channel's figures in a light box, two to a row (one under the other on a phone). */
function chart(bars: EmailBar[], draft: EmailDraft) {
  const swatch = (color: string) => `<span style="display:inline-block;width:9px;height:9px;background:${color};border-radius:2px"></span>`;
  const rows: string[] = [];
  for (let i = 0; i < bars.length; i += 2) {
    const pair = bars.slice(i, i + 2);
    rows.push(
      `<tr>${pair
        .map(
          (b, j) =>
            `<td class="kz-stack" width="50%" valign="top" style="width:50%;padding:12px ${j === 0 ? '14px' : '0'} 0 ${j === 0 ? '0' : '14px'}">${figure(b, draft)}</td>`,
        )
        .join('')}${pair.length === 1 ? '<td class="kz-stack kz-fill" width="50%" style="width:50%">&nbsp;</td>' : ''}</tr>`,
    );
  }
  return `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%;margin:12px 0 0;background:#F8FAFC;border:1px solid ${LINE};border-radius:10px"><tr><td style="padding:12px 16px 14px">
<div style="font-size:11px;color:${MUTED}">${swatch(GREY)}&nbsp;${esc(draft.prevShort ?? 'Last month')} &nbsp;&nbsp;${swatch(BLUE)}&nbsp;${esc(draft.monthShort ?? 'This month')}</div>
<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%">${rows.join('')}</table>
</td></tr></table>`;
}

/** The headline figures in a row of cells, as the PDF's cover: name, big number, change, last month. */
function glance(bars: EmailBar[], draft: EmailDraft) {
  const cells = bars
    .slice(0, 4)
    .map(
      (b) => `<td class="kz-stack kz-glance" width="${Math.floor(100 / Math.min(bars.length, 4))}%" valign="top" style="padding:0 5px">
<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%;border:1px solid ${LINE};border-radius:10px;background:#FFFFFF"><tr><td style="padding:12px 12px 11px">
<div style="font-size:11px;color:${MUTED};font-weight:bold">${esc(b.label)}</div>
<div style="font-size:22px;line-height:1.25;font-weight:bold;color:${NAVY};margin:4px 0 5px">${esc(b.nowText)}</div>
<div>${pill(b.change)}</div>
${b.beforeText != null ? `<div style="font-size:11px;color:${MUTED};margin-top:5px">${esc(draft.prevShort ?? 'Before')}: ${esc(b.beforeText)}</div>` : ''}
</td></tr></table></td>`,
    )
    .join('');
  return `<div style="font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:${MUTED};margin:0 0 8px">At a glance</div>
<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%;margin:0 -5px"><tr>${cells}</tr></table>`;
}

/** A full address for a file under public/, or the path itself for the in-app preview. */
const at = (site: string, path: string) => `${site}${path}`;

/** "View your live dashboard": a button made of a table cell, as Outlook needs. */
function dashboardButton(site: string) {
  return `<table ${TABLE} align="center" style="border-collapse:separate;margin:18px auto 2px"><tr><td align="center" bgcolor="${BLUE}" style="background:${BLUE};border-radius:8px">
<a href="${esc(at(site, '/client/overview'))}" target="_blank" style="display:inline-block;padding:11px 24px;font-family:${FONT};font-size:14px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:8px">View your live dashboard &rarr;</a>
</td></tr></table>
<div style="text-align:center;font-size:12px;color:${MUTED};margin-top:6px">Sign in to see every figure, for any month</div>`;
}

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
 * `site` is this dashboard's address for the images and the button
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
    ...(site ? ['', `Your live dashboard: ${site}/client/overview`] : []),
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
        `<table ${TABLE} width="100%" style="border-collapse:collapse;width:100%"><tr><td style="border-left:4px solid ${BLUE};padding:1px 0 1px 10px;font-size:16px;font-weight:bold;color:${NAVY}">${esc(section.title)}</td></tr></table>` +
          `<ul style="margin:10px 0 0;padding-left:22px">${section.bullets.map((bullet) => `<li style="margin:0 0 5px">${esc(bullet)}</li>`).join('')}</ul>` +
          (section.chart?.length ? chart(section.chart, draft) : ''),
        '20px 28px 4px',
      ),
    )
    .join('');
  const band = row(
    `<img src="${esc(at(site, AGENCY.logoWhite))}" width="124" height="28" alt="${AGENCY.name}" style="display:block;width:124px;height:28px;border:0;font-size:20px;font-weight:bold;color:#FFFFFF">
<div style="height:1px;background:rgba(255,255,255,.14);margin:16px 0 14px;font-size:0;line-height:0">&nbsp;</div>
<div style="font-size:11px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#7DB2FF">Monthly marketing report</div>
${draft.client ? `<div style="font-size:24px;line-height:1.3;font-weight:bold;color:#FFFFFF;margin-top:4px">${esc(draft.client)}</div>` : ''}
<div style="font-size:13px;color:#CBD5E1;margin-top:2px">${esc(draft.month)}${draft.compareMonth ? ` · compared with ${esc(draft.compareMonth)}` : ''}</div>`,
    `22px 28px;background:${NAVY}`,
  ).replace('<td style="', `<td bgcolor="${NAVY}" style="`);

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@media (max-width:560px){.kz-stack{display:block !important;width:100% !important;padding-left:0 !important;padding-right:0 !important}.kz-glance{padding:0 0 10px !important}.kz-fill{display:none !important}.kz-badge{text-align:left !important;padding-top:6px !important}.kz-rule{border-left:0 !important;border-top:2px solid ${AGENCY.rule} !important;padding-top:14px !important;margin-top:14px}}</style></head>
<body style="margin:0;padding:0;background:#F1F5F9">
<table ${TABLE} width="100%" bgcolor="#F1F5F9" style="border-collapse:collapse;width:100%;background:#F1F5F9"><tr><td align="center" style="padding:22px 10px">
<table ${TABLE} width="640" style="border-collapse:separate;width:100%;max-width:640px;background:#FFFFFF;border:1px solid ${LINE};border-radius:12px;overflow:hidden;font-family:${FONT};font-size:15px;line-height:1.55;color:#1F2937;text-align:left">
${band}
${row(p(esc(greetingLine(greeting))) + p(esc(intro(draft)), '0'), '24px 28px 6px')}
${draft.glance?.length ? row(glance(draft.glance, draft) + dashboardButton(site), '14px 28px 6px') : row(dashboardButton(site), '6px 28px')}
${sections}
${row(p(esc(CLOSING), '0'), '22px 28px 4px')}
${row(signature(site), `20px 28px 26px;border-top:1px solid ${LINE}`)}
</table>
<div style="font-family:${FONT};font-size:11px;color:#94A3B8;margin-top:12px">${esc(draft.client ? `${draft.client} · ${draft.month} report` : `${draft.month} report`)} · prepared by ${esc(sender || AGENCY.name)} · <a href="${AGENCY.webUrl}" style="color:#94A3B8">${esc(AGENCY.web)}</a></div>
</td></tr></table>
</body></html>`;

  return { text, html };
}
