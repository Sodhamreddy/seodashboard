import { cookies } from 'next/headers';
import { KzSidebar } from '@/components/kleza/KzSidebar';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { Topbar } from '@/components/shell/Topbar';
import '@/components/kleza/kleza.css';
import { Icon } from '@/components/ui/Icon';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { getActiveDomain } from '@/lib/domain';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  const domain = getActiveDomain();

  return (
    <div className="flex min-h-screen">
      {/* Mounted once for the whole shell; it listens for Ctrl/Cmd+K itself. */}
      <CommandPalette />
      {/* The Claude Design sidebar, the same one the imported screens use.
          `.kz` scopes its stylesheet; the original tools on this layout are
          reached with Ctrl/Cmd+K. */}
      <aside className="kz sticky top-0 hidden h-screen w-[264px] shrink-0 lg:block">
        <KzSidebar username={session?.u} className="h-full overflow-y-auto" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar domain={domain} username={session?.u ?? 'user'} />
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-7 lg:py-8">
          <div className="mx-auto min-w-0 max-w-[1440px]">{children}</div>
        </main>

        {/* Status strip — the shell's footer line, mirroring the reference. */}
        <footer className="mt-2 border-t border-hairline px-4 lg:px-7">
          <div className="status-strip mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 rounded-t-card px-4 py-3 text-2xs text-ink-secondary">
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-status-good"
                style={{ boxShadow: '0 0 0 3px var(--tint-good)' }}
              />
              <span className="font-medium text-ink">Kleza Reports</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Icon name="clock" size={12} />
              Figures come from connected sources only · a source that is not connected says so
            </span>
            <span className="ml-auto flex items-center gap-1.5">
              <Icon name="shield" size={12} className="text-accent" />
              Viewing {domain}
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
