/**
 * Report history: one entry per "Generate report" click on Reports & History.
 *
 * An entry stores what to report — client, month, comparison month and the
 * chosen sections — not the figures. Opening it renders /client-report from the
 * providers again for exactly those months, so a saved report never carries a
 * number the dashboard would not show, and a month that GA4 has since
 * finalised reads as GA4 now reports it.
 *
 * Server-only (it reaches the `.data/` store). Client components import its
 * types with `import type` and receive the section list as props.
 */
import { join } from 'node:path';
import { readJson, writeJson } from '@/lib/store';
import { monthOf, monthOptions, shiftMonth, type Period } from './period';

/* ── Sections ────────────────────────────────────────────────────────── */

export const REPORT_SECTIONS = [
  // In the order the report prints them.
  { key: 'summary', label: 'Executive summary', hint: 'The month in brief, wins and concerns' },
  { key: 'kpis', label: 'KPIs', hint: 'Headline figures against the comparison month' },
  { key: 'traffic', label: 'Website traffic', hint: 'Users, sessions, bounce and engagement rate' },
  { key: 'channels', label: 'Channels', hint: 'Default channel grouping, last three months' },
  { key: 'ads', label: 'Google Ads', hint: 'Clicks, spend, conversions, campaigns' },
  { key: 'social', label: 'Social media', hint: 'Facebook, Instagram, X, LinkedIn and more' },
  { key: 'gbp', label: 'Business Profile', hint: 'Calls and website visits from the Google listing' },
  { key: 'yelp', label: 'Yelp Ads', hint: 'Leads, calls, clicks and spend' },
  { key: 'rankings', label: 'Rankings', hint: 'Average Google position and keywords' },
  { key: 'local', label: 'City rankings', hint: 'Keyword positions city by city (imported SERP tab)' },
  { key: 'ai', label: 'AI visibility', hint: 'Latest Gemini citation check' },
  { key: 'recs', label: 'Recommendations', hint: 'Next steps that follow from the figures' },
  { key: 'metrics', label: 'All metrics', hint: 'Every live metric in one table, as the appendix' },
] as const;

export type ReportSectionKey = (typeof REPORT_SECTIONS)[number]['key'];
export type ReportSectionDef = { key: ReportSectionKey; label: string; hint: string };

export const ALL_SECTION_KEYS: ReportSectionKey[] = REPORT_SECTIONS.map((section) => section.key);

export function isSectionKey(value: string): value is ReportSectionKey {
  return (ALL_SECTION_KEYS as string[]).includes(value);
}

/**
 * Sections named in a URL (`summary,kpis`) or a list, in the report's own
 * order; unknown names are dropped. Nothing valid means every section.
 */
export function parseSections(value: string | string[] | null | undefined): ReportSectionKey[] {
  const raw = (Array.isArray(value) ? value : [value ?? ''])
    .flatMap((part) => part.split(','))
    .map((part) => part.trim())
    .filter(isSectionKey);
  const wanted = new Set(raw);
  return wanted.size ? ALL_SECTION_KEYS.filter((key) => wanted.has(key)) : [...ALL_SECTION_KEYS];
}

/* ── Entries ─────────────────────────────────────────────────────────── */

export type ReportEntry = {
  id: string;
  domain: string;
  clientName: string;
  /** `2026-10` */
  month: string;
  /** `2026-09` */
  compare: string;
  sections: ReportSectionKey[];
  /** ISO timestamp. */
  createdAt: string;
  /** Every time this report was emailed, newest last. */
  deliveries?: ReportDelivery[];
  /** An email waiting to go out at a set time. */
  schedule?: ReportSchedule;
};

export type ReportSchedule = {
  /** When to send, ISO timestamp (UTC). */
  at: string;
  to: string[];
  cc: string[];
  greeting: string;
  /** This server as the scheduling request reached it, for rendering the PDF. */
  origin: string;
  createdAt: string;
};

export type ReportDelivery = {
  at: string;
  to: string[];
  cc: string[];
  ok: boolean;
  error?: string;
  messageId?: string;
};

const HISTORY_PATH = join('reports', 'history.json');

/** A long agency history stays cheap to read; the oldest entries drop off. */
const MAX_ENTRIES = 1000;

const ID = /^r_[a-z0-9]{6,32}$/;

function newId() {
  return `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Every saved report, newest first. */
export async function listReports(): Promise<ReportEntry[]> {
  const entries = await readJson<ReportEntry[]>(HISTORY_PATH, []);
  return (Array.isArray(entries) ? entries : []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getReport(id: string): Promise<ReportEntry | null> {
  if (!ID.test(id)) return null;
  const entries = await listReports();
  return entries.find((entry) => entry.id === id) ?? null;
}

/** Callers validate first (roster domain, month keys, sections). */
export async function createReport(input: Omit<ReportEntry, 'id' | 'createdAt'>): Promise<ReportEntry> {
  const entry: ReportEntry = { ...input, id: newId(), createdAt: new Date().toISOString() };
  const entries = await listReports();
  await writeJson(HISTORY_PATH, [entry, ...entries].slice(0, MAX_ENTRIES));
  return entry;
}

/** Appends a delivery to a saved report; returns the updated entry. */
export async function recordDelivery(id: string, delivery: ReportDelivery): Promise<ReportEntry | null> {
  const entries = await listReports();
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) return null;
  entry.deliveries = [...(entry.deliveries ?? []), delivery].slice(-20);
  await writeJson(HISTORY_PATH, entries);
  return entry;
}

/** Sets (or, with null, cancels) a report's scheduled email; returns the updated entry. */
export async function setSchedule(id: string, schedule: ReportSchedule | null): Promise<ReportEntry | null> {
  const entries = await listReports();
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) return null;
  if (schedule) entry.schedule = schedule;
  else delete entry.schedule;
  await writeJson(HISTORY_PATH, entries);
  return entry;
}

/** Saved reports whose scheduled email is due. */
export async function dueSchedules(now = new Date()): Promise<ReportEntry[]> {
  return (await listReports()).filter((entry) => entry.schedule && entry.schedule.at <= now.toISOString());
}

/** The newest saved report per client domain. */
export function latestByDomain(entries: ReportEntry[]): Record<string, ReportEntry> {
  const latest: Record<string, ReportEntry> = {};
  for (const entry of entries) {
    if (!latest[entry.domain] || entry.createdAt > latest[entry.domain].createdAt) latest[entry.domain] = entry;
  }
  return latest;
}

/* ── URLs and periods ────────────────────────────────────────────────── */

/** `/client-report?id=…`, the link a saved report is opened by. */
export function reportUrl(entry: Pick<ReportEntry, 'id'>, print = false) {
  return `/client-report?id=${encodeURIComponent(entry.id)}${print ? '&print=1' : ''}`;
}

/**
 * The period a saved report was made for. Built from its own month keys rather
 * than through `resolvePeriod`, which only accepts the last twelve months: a
 * report saved a year ago must still open on the months it was saved with,
 * not silently on the latest one.
 */
export function periodForEntry(entry: Pick<ReportEntry, 'month' | 'compare'>): Period {
  return {
    month: monthOf(entry.month),
    compare: monthOf(entry.compare),
    trail: [2, 1, 0].map((offset) => monthOf(shiftMonth(entry.month, offset))),
    options: monthOptions(),
  };
}
