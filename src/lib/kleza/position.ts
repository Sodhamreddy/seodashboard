/**
 * A Google position in words people use: page and place on the page, at 10
 * results a page. 32 → "page 4 · 2nd". Averages (Search Console's 28.9) are
 * rounded first, so 28.9 → 29 → "page 3 · 9th".
 */
export function ordinal(n: number) {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export function pageSpot(position: number | null | undefined): string | null {
  if (position == null || !Number.isFinite(position) || position < 1) return null;
  const p = Math.round(position);
  return `page ${Math.ceil(p / 10)} · ${ordinal(((p - 1) % 10) + 1)}`;
}

/** The longer form, for hover text: "Page 4 of Google, 2nd result". */
export function pageSpotLong(position: number | null | undefined): string | null {
  if (position == null || !Number.isFinite(position) || position < 1) return null;
  const p = Math.round(position);
  return `Page ${Math.ceil(p / 10)} of Google, ${ordinal(((p - 1) % 10) + 1)} result`;
}
