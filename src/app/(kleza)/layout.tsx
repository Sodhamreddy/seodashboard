import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { KzBottomTabs } from '@/components/kleza/KzBottomTabs';
import { KzSidebar } from '@/components/kleza/KzSidebar';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { SESSION_COOKIE, clientOf, verifySessionToken } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { clientLoginActive } from '@/lib/client-logins';
import { loadClients } from '@/lib/clients';
import '@/components/kleza/kleza.css';

/**
 * Shell for the screens imported from the Claude Design canvas: the canvas's
 * sidebar beside a <main> that each screen fills with its header bar and
 * content; on phones, a bottom tab bar as well. Everything inside `.kz` is styled by kleza.css alone.
 */
export const metadata: Metadata = {
  // Each screen's title is the canvas's own ("Overview · Assured Home Nursing").
  title: { template: '%s', default: 'Kleza Reports' },
};

export default async function KlezaLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  // A client login sees its own client's screens only, under the client's name.
  const locked = clientOf(session);
  // The login was removed or given a new password since this session began: sign in again.
  if (session && locked && !(await clientLoginActive(session))) redirect('/api/auth/logout');
  const clientName = locked ? ((await loadClients()).find((c) => c.domain === locked)?.name ?? locked) : undefined;

  return (
    <>
      {/* Outside .kz: it is styled with the app's Tailwind tokens, which the
          browser-default resets in kleza.css would undo. Ctrl/Cmd+K still
          reaches the original tools from here. */}
      {!locked && <CommandPalette />}
      <div className="kz" data-viewer={locked ? 'client' : 'admin'}>
        <div className="app">
          <KzSidebar username={session?.u} clientName={clientName} />
          <main className="main">{children}</main>
          {/* Phones: the screens as a bottom tab bar (hidden from 900px up). */}
          <KzBottomTabs clientOnly={!!locked} />
        </div>
      </div>
    </>
  );
}
