/**
 * Runs once when the server starts: starts the clock that sends scheduled
 * report emails (lib/kleza/report-scheduler.ts). Node runtime only: the
 * import sits inside the check, as Next documents, so the edge build drops it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startReportScheduler } = await import('./lib/kleza/report-scheduler');
    startReportScheduler();
  }
}
