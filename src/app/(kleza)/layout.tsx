import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { KzBottomTabs } from '@/components/kleza/KzBottomTabs';
import { KzSidebar } from '@/components/kleza/KzSidebar';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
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

  return (
    <>
      {/* Outside .kz: it is styled with the app's Tailwind tokens, which the
          browser-default resets in kleza.css would undo. Ctrl/Cmd+K still
          reaches the original tools from here. */}
      <CommandPalette />
      <div className="kz">
        <div className="app">
          <KzSidebar username={session?.u} />
          <main className="main">{children}</main>
          {/* Phones: the screens as a bottom tab bar (hidden from 900px up). */}
          <KzBottomTabs />
        </div>
      </div>
    </>
  );
}
