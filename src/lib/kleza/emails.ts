/**
 * Email address lists as typed into a field: "a@x.com, b@y.com; c@z.com".
 * Pure, so the client record, the API and the mailer agree on what counts.
 */

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

/** Every address in a typed list, lower-cased and de-duplicated. */
export function parseEmails(value: string | string[] | undefined | null): string[] {
  const raw = Array.isArray(value) ? value.join(',') : (value ?? '');
  const seen = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (email) seen.add(email);
  }
  return [...seen];
}

/** The entries that are not addresses, so the form can name them. */
export function invalidEmails(list: string[]): string[] {
  return list.filter((email) => !EMAIL.test(email));
}

/** The stored form: "a@x.com, b@y.com". */
export function formatEmails(list: string[]): string {
  return list.join(', ');
}
