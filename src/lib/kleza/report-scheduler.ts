/**
 * The scheduled-email clock. Started once per server process from
 * src/instrumentation.ts. Every 30 seconds it looks for saved reports whose
 * scheduled email is due and asks the server it was made on to send it
 * (POST /api/kleza/reports/{id}/schedule/run), signed in as the scheduler.
 * The sending happens in that route like any other request; the route claims
 * each email first, so it goes out once even if two servers share `.data/`.
 * An email that fell due while the server was down goes out when it restarts.
 */
import { SESSION_COOKIE, createSessionToken } from '@/lib/auth';
import { dueSchedules } from './reports';

const TICK_MS = 30_000;
const inFlight = new Set<string>();

/**
 * The server the schedule was made on, which is the one that sends it. Behind
 * nginx that origin is the upstream (`https://localhost:7002`), so a loopback
 * host goes back to plain http, as the PDF renderer does.
 */
function base(origin: string) {
  const url = new URL(origin);
  if (/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(url.hostname)) url.protocol = 'http:';
  return url.origin;
}

async function sendDue(id: string, origin: string) {
  try {
    const cookie = `${SESSION_COOKIE}=${await createSessionToken('report-scheduler')}`;
    const response = await fetch(`${base(origin)}/api/kleza/reports/${encodeURIComponent(id)}/schedule/run`, {
      // Never kept by Next's fetch cache: an old token or old figures would be served for a year.
      cache: 'no-store',
      method: 'POST',
      headers: { cookie },
      signal: AbortSignal.timeout(300_000),
    });
    if (!response.ok) console.error(`[report-scheduler] ${id}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  } catch (error) {
    console.error(`[report-scheduler] ${id}:`, error instanceof Error ? error.message : error);
  } finally {
    inFlight.delete(id);
  }
}

async function tick() {
  const due = await dueSchedules().catch(() => []);
  for (const entry of due) {
    if (!entry.schedule || inFlight.has(entry.id)) continue;
    inFlight.add(entry.id);
    void sendDue(entry.id, entry.schedule.origin);
  }
}

export function startReportScheduler() {
  const flag = globalThis as unknown as { __kzReportScheduler?: boolean };
  if (flag.__kzReportScheduler) return;
  flag.__kzReportScheduler = true;
  setTimeout(() => void tick(), 10_000);
  setInterval(() => void tick(), TICK_MS);
}
