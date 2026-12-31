import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJson } from './store';

/**
 * API keys an admin pastes into Settings, kept on the server under `.data/`
 * beside the Google sign-in tokens, so a key can change without editing the
 * server's env file. A key saved here wins over the env value; removing it
 * falls back to the env value again.
 *
 * Keys never go back to the browser: Settings sees only whether one is
 * saved, how long it is and when it changed.
 */

export type ServiceKeyName = 'serper' | 'meta';

/** `label` and `expires` describe the key (whose it is, when it runs out) without revealing it. */
type Stored = { key: string; at: string; by?: string; label?: string; expires?: string | null };
type KeyFile = Partial<Record<ServiceKeyName, Stored>>;

const PATH = join('settings', 'keys.json');
const ABSOLUTE = join(process.cwd(), '.data', PATH);

/** Read on every call (a small local file), so a save applies from the next request. */
function readSync(): KeyFile {
  try {
    return JSON.parse(readFileSync(ABSOLUTE, 'utf8')) as KeyFile;
  } catch {
    return {};
  }
}

export function savedKey(name: ServiceKeyName): string {
  return readSync()[name]?.key?.trim() ?? '';
}

export type SavedKeyInfo = { length: number; at: string; by?: string; label?: string; expires?: string | null };

export function savedKeyInfo(name: ServiceKeyName): SavedKeyInfo | null {
  const entry = readSync()[name];
  return entry?.key ? { length: entry.key.length, at: entry.at, by: entry.by, label: entry.label, expires: entry.expires } : null;
}

export async function saveKey(name: ServiceKeyName, key: string | null, by?: string, about?: { label?: string; expires?: string | null }) {
  const file = await readJson<KeyFile>(PATH, {});
  if (key) file[name] = { key, at: new Date().toISOString(), by, ...about };
  else delete file[name];
  await writeJson(PATH, file);
}
