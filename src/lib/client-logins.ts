import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readJson, writeJson } from './store';

/**
 * Client logins: a username and password per client, each seeing only that
 * client's dashboard. The admin sets them on All Clients. Passwords are kept
 * as scrypt hashes with their own salt, never as text.
 *
 * A client login reads the same saved data as the admin screens, so whatever
 * the admin imports, enters, checks or changes shows on the client's next
 * page load.
 */

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const PATH = 'client-logins.json';
const KEY_LENGTH = 32;

type Stored = { username: string; domain: string; salt: string; hash: string; createdAt: string };

/** What the admin sees of a login: never the hash. */
export type ClientLogin = { username: string; domain: string; createdAt: string };

const clean = (username: string) => username.trim().toLowerCase();

async function readAll(): Promise<Stored[]> {
  const list = await readJson<Stored[]>(PATH, []);
  return Array.isArray(list) ? list : [];
}

export async function listClientLogins(): Promise<ClientLogin[]> {
  return (await readAll()).map(({ username, domain, createdAt }) => ({ username, domain, createdAt }));
}

/** Why a username or password cannot be used, or null. */
export function loginProblem(username: string, password: string): string | null {
  if (!/^[a-z0-9._@-]{3,60}$/.test(clean(username))) return 'Use 3 to 60 letters, numbers, dots, dashes or @ for the username.';
  if (password.length < 8) return 'Use a password of at least 8 characters.';
  return null;
}

/**
 * Sets a client's login: a new one, or a new password for the one it has.
 * One login per client; a username can belong to one client only.
 */
export async function setClientLogin(domain: string, username: string, password: string): Promise<string | null> {
  const problem = loginProblem(username, password);
  if (problem) return problem;
  const name = clean(username);
  const list = await readAll();
  if (list.some((l) => l.username === name && l.domain !== domain)) return 'That username is already used by another client.';
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  const entry: Stored = { username: name, domain, salt: salt.toString('base64'), hash: hash.toString('base64'), createdAt: new Date().toISOString() };
  await writeJson(PATH, [...list.filter((l) => l.domain !== domain), entry]);
  return null;
}

export async function removeClientLogin(domain: string) {
  await writeJson(PATH, (await readAll()).filter((l) => l.domain !== domain));
}

/**
 * A client session still stands: its login is still there, for the same
 * client, and was not given a new password after the session began. Removing
 * a login or resetting its password so ends the sessions signed in with it.
 */
export async function clientLoginActive(session: { u: string; d?: string; iat: number }): Promise<boolean> {
  const entry = (await readAll()).find((l) => l.username === session.u);
  return entry != null && entry.domain === session.d && Date.parse(entry.createdAt) <= session.iat * 1000 + 999;
}

/** The client a username and password sign in to, or null. */
export async function verifyClientLogin(username: string, password: string): Promise<{ username: string; domain: string } | null> {
  const name = clean(username);
  const entry = (await readAll()).find((l) => l.username === name);
  // A hash is worked out even for an unknown name, so a wrong name and a wrong password take as long.
  const salt = entry ? Buffer.from(entry.salt, 'base64') : randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  if (!entry) return null;
  const expected = Buffer.from(entry.hash, 'base64');
  return expected.length === hash.length && timingSafeEqual(expected, hash) ? { username: entry.username, domain: entry.domain } : null;
}
