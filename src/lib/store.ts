import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * Minimal JSON file store under `.data/` — enough to give the sitemap tool a
 * previous state to diff against and to persist budget alert rules without
 * standing up a database. Swap for Postgres/Supabase by reimplementing
 * `readJson`/`writeJson`; nothing else in the app touches the filesystem.
 */

const ROOT = join(process.cwd(), '.data');

function safeName(value: string) {
  return value.replace(/[^a-z0-9._-]+/gi, '_').toLowerCase();
}

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(join(ROOT, path), 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function writeJson(path: string, value: unknown) {
  const target = join(ROOT, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(value, null, 2), 'utf8');
}

export function sitemapSnapshotPath(domain: string) {
  return join('sitemaps', `${safeName(domain)}.json`);
}

export const ALERT_RULES_PATH = join('alerts', 'rules.json');

export const CLIENTS_PATH = join('clients.json');

/**
 * Daily backlink profile snapshots, per domain.
 *
 * The live index has no history of its own, so new / lost / live counts and
 * the growth series are earned by keeping what it said yesterday.
 */
export function backlinkSnapshotPath(domain: string) {
  return join('backlinks', `${safeName(domain)}.json`);
}

/** The automation registry — the catalogue the team maintains by hand. */
export const AUTOMATIONS_PATH = join('automations', 'registry.json');

/** Runs reported by whatever executes those automations. */
export const AUTOMATION_RUNS_PATH = join('automations', 'runs.json');

/** SERP Agent snapshots, pushed in by the external agent, per domain. */
export function serpSnapshotPath(domain: string) {
  return join('serp', `${safeName(domain)}.json`);
}

/** Buyer questions generated from each client's business. */
export function aiQuestionsPath(domain: string) {
  return join('ai-questions', `${safeName(domain)}.json`);
}

/** Last AI-visibility run per engine, per domain. */
export function aiVisibilityPath(domain: string) {
  return join('ai-visibility', `${safeName(domain)}.json`);
}

/** GMB reply templates, per domain — the review automation's rule set. */
export function gmbRulesPath(domain: string) {
  return join('gmb', `${safeName(domain)}.json`);
}

/**
 * Creates `path` only if it does not exist yet; true for the one caller that
 * created it. Used as a claim, so a scheduled email is sent once even when two
 * servers share `.data/`.
 */
export async function createExclusive(path: string, content: string): Promise<boolean> {
  const target = join(ROOT, path);
  await mkdir(dirname(target), { recursive: true });
  try {
    const handle = await open(target, 'wx');
    await handle.writeFile(content, 'utf8');
    await handle.close();
    return true;
  } catch {
    return false;
  }
}
