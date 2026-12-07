/** Today at 00:00 UTC. */
export function todayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** The UTC date `daysAgo` days before today, as YYYY-MM-DD. */
export function isoDaysAgo(daysAgo: number) {
  const date = todayUtc();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}
