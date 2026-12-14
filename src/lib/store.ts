import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * Minimal JSON file store under `.data/`: the client roster, SERP runs, AI
 * checks, entered figures and report history. Swap for a database by reimplementing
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

export const CLIENTS_PATH = join('clients.json');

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

/** Yelp Ads and Business Profile figures entered on Data Import, per domain. */
export function enteredFiguresPath(domain: string) {
  return join('figures', `${safeName(domain)}.json`);
}

/** Social post categories picked by AI or set by hand, per domain (lib/kleza/post-category-ai). */
export function postCategoriesPath(domain: string) {
  return join('post-categories', `${safeName(domain)}.json`);
}

/** City keyword positions checked on Google search through Serper, per domain (lib/kleza/city-serp). */
export function citySerpPath(domain: string) {
  return join('serp-city', `${safeName(domain)}.json`);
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
