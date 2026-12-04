/**
 * AI-style searches from Google Search Console.
 *
 * Search Console counts AI Overviews and AI Mode inside ordinary web results
 * and has no filter for them, so it cannot say which searches showed an AI
 * answer. What it does list is every query the site appeared for, and some
 * of those are the searches AI answers are built for:
 *  - prompts written to an assistant ("… asking as: caregivers and family
 *    members", or 15 words and more)
 *  - questions ("how much does 24 hour home care cost")
 *  - long, conversational searches (8 words and more)
 * This module sorts a month's queries into those three and adds them up.
 */
import { getGscMonthQueries } from '../providers/searchConsole';
import type { Month } from './period';

export type AiSearchKind = 'assistant' | 'question' | 'long';

export const AI_SEARCH_KINDS: { key: AiSearchKind; label: string; hint: string }[] = [
  { key: 'assistant', label: 'Assistant prompts', hint: 'Phrased the way people prompt an AI assistant' },
  { key: 'question', label: 'Questions', hint: 'Starts with how, what, which, can, is… or ends with a question mark' },
  { key: 'long', label: 'Long searches', hint: 'Eight words or more' },
];

const QUESTION = /^(how|what|why|when|where|who|whom|whose|which|is|are|was|were|can|could|does|do|did|should|would|will|am)\b/i;
const ASSISTANT = /\basking as\s*:/i;
/** A street address or ZIP code: someone looking up a location, not asking anything. */
const ADDRESS = /\b\d{5}(?:-\d{4})?\b|\b\d+\s+(?:[a-z.]+\s+){1,3}(?:st|street|dr|drive|rd|road|ave|avenue|blvd|boulevard|ln|lane|way|ct|court|pkwy|parkway|hwy|highway|pl|place|cir|circle)\b/i;

/** Which kind of AI-style search a query is, or null for an ordinary one. */
export function aiSearchKind(query: string): AiSearchKind | null {
  const text = query.trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  if (ASSISTANT.test(text)) return 'assistant';
  if (QUESTION.test(text) || text.endsWith('?')) return 'question';
  if (ADDRESS.test(text)) return null;
  if (words >= 15) return 'assistant';
  if (words >= 8) return 'long';
  return null;
}

export type AiSearchRow = { query: string; kind: AiSearchKind; clicks: number; impressions: number; position: number };

type Sum = { queries: number; impressions: number; clicks: number };

export type AiSearchMonth = {
  month: Month;
  /** Highest impressions first. */
  rows: AiSearchRow[];
  /** Every query Search Console listed that month: the base for the share. */
  all: Sum;
  total: Sum & { position: number | null; share: number | null };
  byKind: Record<AiSearchKind, Sum>;
};

export type AiSearchView = { siteUrl: string; months: Record<string, AiSearchMonth> };

const empty = (): Sum => ({ queries: 0, impressions: 0, clicks: 0 });

/**
 * The months' AI-style searches, or null when the domain has no Search
 * Console property. Months that have not started are skipped.
 */
export async function loadAiSearches(domain: string, months: Month[]): Promise<AiSearchView | null> {
  const today = new Date().toISOString().slice(0, 10);
  const wanted = [...new Map(months.filter((m) => m.from <= today).map((m) => [m.key, m])).values()];
  const results = await Promise.all(wanted.map((m) => getGscMonthQueries(domain, m.from, m.to < today ? m.to : today)));
  const siteUrl = results.find((r) => r)?.siteUrl;
  if (!siteUrl) return null;

  const out: AiSearchView = { siteUrl, months: {} };
  wanted.forEach((month, i) => {
    const list = results[i]?.rows ?? [];
    const all = empty();
    const byKind: Record<AiSearchKind, Sum> = { assistant: empty(), question: empty(), long: empty() };
    const rows: AiSearchRow[] = [];
    for (const row of list) {
      all.queries += 1;
      all.impressions += row.impressions;
      all.clicks += row.clicks;
      const kind = aiSearchKind(row.keys[0] ?? '');
      if (!kind) continue;
      rows.push({ query: row.keys[0], kind, clicks: row.clicks, impressions: row.impressions, position: row.position });
      byKind[kind].queries += 1;
      byKind[kind].impressions += row.impressions;
      byKind[kind].clicks += row.clicks;
    }
    rows.sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.query.localeCompare(b.query));
    const impressions = rows.reduce((s, r) => s + r.impressions, 0);
    out.months[month.key] = {
      month,
      rows,
      all,
      byKind,
      total: {
        queries: rows.length,
        impressions,
        clicks: rows.reduce((s, r) => s + r.clicks, 0),
        // Averaged over impressions, as Search Console averages position.
        position: impressions ? Number((rows.reduce((s, r) => s + r.position * r.impressions, 0) / impressions).toFixed(1)) : null,
        share: all.impressions ? Number(((impressions / all.impressions) * 100).toFixed(1)) : null,
      },
    };
  });
  return out;
}
