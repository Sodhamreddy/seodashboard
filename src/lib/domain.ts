import { cookies } from 'next/headers';
import { loadClients } from './clients';
import { defaultDomain, normalizeDomain } from './env';

export const DOMAIN_COOKIE = 'seodash_domain';

/** The domain every dashboard panel is scoped to. Set via the top-bar switcher. */
export function getActiveDomain() {
  const stored = cookies().get(DOMAIN_COOKIE)?.value;
  const normalized = stored ? normalizeDomain(stored) : '';
  return normalized && normalized.includes('.') ? normalized : defaultDomain();
}

/**
 * The client a screen is for: the one picked in the switcher, else the first
 * client on the list (as the client screens choose), and only with no clients
 * at all the server's default. So a fresh sign-in shows the same client on
 * every screen, never a placeholder domain.
 */
export async function activeDomain() {
  const stored = cookies().get(DOMAIN_COOKIE)?.value;
  const normalized = stored ? normalizeDomain(stored) : '';
  if (normalized && normalized.includes('.')) return normalized;
  const clients = await loadClients();
  return clients[0]?.domain ?? defaultDomain();
}
