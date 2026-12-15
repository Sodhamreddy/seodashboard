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

/** A keyword as the screens print it: a capital first letter only ("Senior In home care" → "Senior in home care"). */
export const keywordLabel = (keyword: string) => keyword.charAt(0).toUpperCase() + keyword.slice(1).toLowerCase();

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

/**
 * The monthly workbook's SERP tab writes a Google position as page.place:
 * 1.3 is page 1, 3rd result (position 3); 2.1 is page 2, 1st (position 11).
 * The agency confirmed the notation, and the sheet bears it out: every value
 * runs .1 to .9, none ends in .0. A whole number is read as a position as it
 * stands. (A 10th place would be written 1.10, which a spreadsheet stores as
 * 1.1, so it cannot be told from 1st; none has been seen.)
 */
export function fromPagePlace(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  if (Number.isInteger(value)) return value;
  const page = Math.floor(value);
  const place = Math.round((value - page) * 10);
  return page >= 1 && place >= 1 ? (page - 1) * 10 + place : null;
}
