/**
 * The email a client receives with their report: the month in brief, the
 * headline figures, the next steps, and the PDF attached. Built from the same
 * OverviewData as the report, so the email can never disagree with it.
 */
import { buildAnalyst } from './analyst';
import type { OverviewData } from './data';
import { change, fmt, fmtPrev, isLive } from './metrics';

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function reportEmail(data: OverviewData) {
  const { period } = data;
  const client = data.ctx.name;
  const month = period.month.label;
  const subject = `${client} · ${month} marketing report`;
  const headline = ['users', 'sessions', 'clicks', 'conversions', 'position']
    .map((key) => data.metrics.find((metric) => metric.key === key))
    .filter((metric): metric is NonNullable<typeof metric> => Boolean(metric && isLive(metric)));
  const recs = buildAnalyst(data).answers.next.recs.slice(0, 4);

  const text = [
    `Hello,`,
    ``,
    `Please find attached the ${month} marketing report for ${client}.`,
    ``,
    data.brief.text,
    ``,
    ...headline.map((m) => `• ${m.label}: ${fmt(m)} (${period.compare.short}: ${fmtPrev(m)}, ${change(m)?.text ?? 'no change'})`),
    ...(recs.length ? [``, `Next steps:`, ...recs.map((r) => `• ${r}`)] : []),
    ``,
    `The full report is attached as a PDF.`,
  ].join('\n');

  const rows = headline
    .map((m) => {
      const delta = change(m);
      const color = delta?.tone === 'good' ? '#15803D' : delta?.tone === 'bad' ? '#B91C1C' : '#475569';
      return `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #EEF2F6">${esc(m.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #EEF2F6;text-align:right;font-weight:700">${esc(fmt(m))}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #EEF2F6;text-align:right;color:#64748B">${esc(fmtPrev(m))}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #EEF2F6;text-align:right;font-weight:600;color:${color}">${esc(delta?.text ?? '—')}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html><html><body style="margin:0;background:#F6F7F9;font-family:Arial,Helvetica,sans-serif;color:#0F172A">
  <div style="max-width:620px;margin:0 auto;padding:24px">
    <div style="background:#0F172A;color:#fff;border-radius:14px 14px 0 0;padding:22px 24px">
      <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#CBD5E1">Monthly marketing report</div>
      <div style="font-size:22px;font-weight:700;margin-top:6px">${esc(client)}</div>
      <div style="font-size:13px;color:#CBD5E1;margin-top:4px">${esc(month)} · compared with ${esc(period.compare.label)}</div>
    </div>
    <div style="background:#fff;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 14px 14px;padding:22px 24px">
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6">Hello,</p>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6">Please find attached the ${esc(month)} marketing report for ${esc(client)}.</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;background:#FBFCFF;border:1px solid #DCE6FD;border-radius:10px;padding:12px 14px">${esc(data.brief.text)}</p>
      ${
        rows
          ? `<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px">
        <tr style="background:#F8FAFC;color:#475569;font-size:12px">
          <th style="text-align:left;padding:8px 12px">Metric</th><th style="text-align:right;padding:8px 12px">${esc(period.month.short)}</th>
          <th style="text-align:right;padding:8px 12px">${esc(period.compare.short)}</th><th style="text-align:right;padding:8px 12px">Change</th>
        </tr>${rows}</table>`
          : ''
      }
      ${
        recs.length
          ? `<div style="font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#475569;margin-bottom:6px">Next steps</div>
      <ul style="margin:0 0 18px;padding-left:18px;font-size:14px;line-height:1.6">${recs.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
          : ''
      }
      <p style="margin:0;font-size:13px;color:#64748B">The full report is attached as a PDF.</p>
    </div>
  </div></body></html>`;

  const filename = `${client.replace(/[^\w-]+/g, '-')}-${period.month.key}-report.pdf`;
  return { subject, text, html, filename };
}
