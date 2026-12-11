/**
 * The client report as a PDF file, for email attachments and downloads.
 *
 * It prints /client-report through the Chrome (or Edge) installed on the
 * server, so the attachment is exactly the page a person sees and prints —
 * one layout, not a second PDF template that drifts from it. The browser
 * opens the page with a session the server signs for itself, valid for
 * a few minutes.
 *
 * Server-only.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { SESSION_COOKIE, createSessionToken } from '@/lib/auth';

const CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

/** The browser to print with: CHROME_PATH, else the first one installed. */
export function chromePath(): string | null {
  const configured = process.env.CHROME_PATH?.trim();
  if (configured) return existsSync(configured) ? configured : null;
  return CANDIDATES.find((path) => existsSync(path)) ?? null;
}

export class PdfUnavailable extends Error {}

let footerLogo: string | null | undefined;

/**
 * Every page's footer: Kleza's logo, the report's title (client and month)
 * and the page number. Chrome draws it in the bottom margin, so the pages
 * themselves are unchanged. A footer cannot load URLs, so the logo is inlined.
 */
function footerTemplate(): string {
  if (footerLogo === undefined) {
    try {
      const file = join(process.cwd(), 'public', 'brand', 'kleza-logo-sm.png');
      footerLogo = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
    } catch {
      footerLogo = null;
    }
  }
  const brand = footerLogo
    ? `<img src="${footerLogo}" alt="Kleza" style="display:block;height:10px;width:auto">`
    : '<b style="color:#08376B">Kleza</b>';
  return `<div style="box-sizing:border-box;width:100%;padding:0 10mm;display:flex;align-items:center;justify-content:space-between;gap:12px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:7.5px;color:#64748B">${brand}<span><span class="title"></span> · Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
}

/** Hosts only this machine can reach. */
const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i;

/**
 * Where this machine's Chrome loads the report from.
 *
 * Not simply the origin the request arrived on. Behind nginx that origin is
 * `https://localhost:7002`: Next takes the scheme from nginx's
 * X-Forwarded-Proto and the host from the upstream address, so Chrome tried
 * TLS against Node's plain-HTTP port and every PDF failed with
 * net::ERR_SSL_PROTOCOL_ERROR. Chrome runs beside Node, so it goes to Node
 * directly over loopback: the port `next start` / `next dev` records in PORT
 * once listening, else the request's origin with a loopback host put back on
 * plain http.
 */
function printOrigin(requestOrigin: string): string {
  const port = process.env.PORT?.trim();
  if (port && /^\d+$/.test(port)) return `http://127.0.0.1:${port}`;
  const url = new URL(requestOrigin);
  if (LOOPBACK.test(url.hostname)) url.protocol = 'http:';
  return url.origin;
}

/**
 * Renders `${origin}${path}` (e.g. `/client-report?id=r_…`) to A4 PDF bytes.
 * `origin` is this server as the request reached it; Chrome is pointed at
 * this server's loopback address instead (see printOrigin).
 */
export async function renderPdf(origin: string, path: string): Promise<Buffer> {
  const executablePath = chromePath();
  if (!executablePath) {
    throw new PdfUnavailable(
      process.env.CHROME_PATH
        ? 'PDFs cannot be made: the browser the server is set to use is missing.'
        : 'PDFs cannot be made: the server has no Chrome or Edge installed.',
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    const url = new URL(path, printOrigin(origin));
    await page.setCookie({
      name: SESSION_COOKIE,
      value: await createSessionToken('report-pdf'),
      domain: url.hostname,
      path: '/',
      httpOnly: true,
    });
    await page.setViewport({ width: 1600, height: 1100 });
    // The report loads every provider for the month; a cold cache takes a while.
    const response = await page.goto(url.toString(), { waitUntil: 'networkidle0', timeout: 180_000 });
    if (!response || !response.ok()) {
      throw new Error(`The report page answered ${response?.status() ?? 'nothing'}.`);
    }
    await page.emulateMediaType('print');
    const pdf = await page.pdf({
      // Landscape: the report sets three months of each table side by side.
      format: 'A4',
      landscape: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footerTemplate(),
      margin: { top: '9mm', bottom: '11mm', left: '9mm', right: '9mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
