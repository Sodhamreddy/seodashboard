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
import puppeteer, { type Browser } from 'puppeteer-core';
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
 * Every page's footer: Kleza's logo, the website and the page number. Chrome
 * draws it in the bottom margin, so the pages themselves are unchanged. A
 * footer cannot load URLs, so the logo is inlined.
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
  return `<div style="box-sizing:border-box;width:100%;padding:0 10mm;display:flex;align-items:center;justify-content:space-between;gap:12px;font-family:Mulish,Arial,sans-serif;font-size:7.5px;color:#64748B">${brand}<span>kleza.io &middot; Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
}

/** Escaped, with "·" written as an entity: a header template is safest in ASCII. */
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/·/g, '&middot;');

/**
 * Every page's header, in the top margin as the footer is in the bottom one:
 * the client and month on the left ("AHNS · November 2026 report", from the
 * page's title), so a page read on its own still says whose report it is.
 */
function headerTemplate(title: string): string {
  const [client, ...rest] = title.replace(/\s*·\s*Kleza Reports\s*$/, '').split(' · ');
  const label = rest.length
    ? `<b style="color:#0B1B33">${escapeHtml(client)}</b> &middot; ${escapeHtml(rest.join(' · '))}`
    : `<b style="color:#0B1B33">${escapeHtml(client || 'Marketing report')}</b>`;
  return `<div style="box-sizing:border-box;width:100%;padding:0 10mm;display:flex;align-items:center;justify-content:space-between;gap:12px;font-family:Mulish,Arial,sans-serif;font-size:7.5px;color:#64748B"><span><span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:#1D63D8;margin-right:6px;vertical-align:1px"></span>${label}</span><span>Digital marketing report</span></div>`;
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

  const browser = await sharedBrowser(executablePath);
  const page = await browser.newPage();
  try {
    const url = new URL(path, printOrigin(origin));
    await page.setCookie({
      name: SESSION_COOKIE,
      value: await createSessionToken('report-pdf'),
      domain: url.hostname,
      path: '/',
      httpOnly: true,
    });
    // The report is drawn on the server (its charts are SVG), so the page's
    // scripts are not needed to print it: skipping them saves loading and
    // running the app's JavaScript.
    await page.setJavaScriptEnabled(false);
    await page.setViewport({ width: 1400, height: 1000 });
    // 'load' is when the HTML, styles, logo and fonts are in; the report loads
    // every provider for the month first, and a cold cache takes a while.
    const response = await page.goto(url.toString(), { waitUntil: 'load', timeout: 180_000 });
    if (!response || !response.ok()) {
      throw new Error(`The report page answered ${response?.status() ?? 'nothing'}.`);
    }
    await page.emulateMediaType('print');
    const pdf = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: headerTemplate(await page.title()),
      footerTemplate: footerTemplate(),
      margin: { top: '9mm', bottom: '11mm', left: '9mm', right: '9mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/*
 * One browser for every PDF, started on the first and kept running: starting
 * Chrome took a few seconds of every PDF. It is started again if it exits or
 * crashes, and closed after a quiet spell so it holds no memory between uses.
 */
let browser: Promise<Browser> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
const IDLE_MS = 10 * 60_000;

async function sharedBrowser(executablePath: string): Promise<Browser> {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    const closing = browser;
    browser = null;
    void closing?.then((b) => b.close()).catch(() => undefined);
  }, IDLE_MS);
  idle.unref?.();
  if (browser) {
    const open = await browser.catch(() => null);
    if (open?.connected) return open;
    browser = null;
  }
  const starting = puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
  });
  browser = starting;
  starting
    .then((b) =>
      b.on('disconnected', () => {
        if (browser === starting) browser = null;
      }),
    )
    .catch(() => {
      if (browser === starting) browser = null;
    });
  return starting;
}
