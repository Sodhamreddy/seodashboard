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

export type ServiceKeyName = 'serper';

type Stored = { key: string; at: string; by?: string };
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

export function savedKeyInfo(name: ServiceKeyName): { length: number; at: string; by?: string } | null {
  const entry = readSync()[name];
  return entry?.key ? { length: entry.key.length, at: entry.at, by: entry.by } : null;
}

export async function saveKey(name: ServiceKeyName, key: string | null, by?: string) {
  const file = await readJson<KeyFile>(PATH, {});
  if (key) file[name] = { key, at: new Date().toISOString(), by };
  else delete file[name];
  await writeJson(PATH, file);
}
