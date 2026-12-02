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
import { existsSync } from 'node:fs';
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

/**
 * Renders `${origin}${path}` (e.g. `/client-report?id=r_…`) to A4 PDF bytes.
 * `origin` is this server as the request reached it.
 */
export async function renderPdf(origin: string, path: string): Promise<Buffer> {
  const executablePath = chromePath();
  if (!executablePath) {
    throw new PdfUnavailable(
      process.env.CHROME_PATH
        ? `CHROME_PATH points at ${process.env.CHROME_PATH}, which does not exist.`
        : 'No Chrome or Edge found on the server. Install Chrome, or set CHROME_PATH in .env.local.',
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    const url = new URL(path, origin);
    await page.setCookie({
      name: SESSION_COOKIE,
      value: await createSessionToken('report-pdf'),
      domain: url.hostname,
      path: '/',
      httpOnly: true,
    });
    await page.setViewport({ width: 1200, height: 1600 });
    // The report loads every provider for the month; a cold cache takes a while.
    const response = await page.goto(url.toString(), { waitUntil: 'networkidle0', timeout: 180_000 });
    if (!response || !response.ok()) {
      throw new Error(`The report page answered ${response?.status() ?? 'nothing'}.`);
    }
    await page.emulateMediaType('print');
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
