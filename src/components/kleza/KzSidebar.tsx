'use client';

/**
 * The sidebar from the Claude Design canvas: brand, three groups (Client
 * reporting, Workspace, Admin) and the signed-in user.
 *
 * The items come from nav.ts, which the importer generates from the canvas, so
 * a renamed or added screen in the design shows up here on re-import. The
 * markup and classes are the canvas's; it must sit inside a `.kz` element for
 * kleza.css to style it.
 *
 * Additions over the canvas: a log-out button beside the user, since this is
 * now the only navigation and a session needs a way out; and "Take a tour"
 * above the user, which walks through the screen (KzTour).
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, type CSSProperties } from 'react';
import { KZ_NAV } from './nav';
import { KzTourButton } from './KzTour';

export function KzSidebar({
  username,
  clientName,
  onNavigate,
  className,
  style,
}: {
  username?: string;
  /** Set for a client login: only the client screens, under the client's name. */
  clientName?: string;
  /** Closes the mobile drawer when a link is followed. */
  onNavigate?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  const pathname = usePathname();
  const name = clientName ?? (username ? username.charAt(0).toUpperCase() + username.slice(1) : 'User');
  const groups = clientName ? KZ_NAV.filter((group) => group.label === 'Client reporting') : KZ_NAV;

  return (
    <nav className={className ? `side ${className}` : 'side'} style={style} aria-label="Main navigation">
      <div className="brand">
        <div className="logo">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file */}
          <img src="/brand/kleza-mark.png" alt="" width={26} height={14} />
        </div>
        <div>
          <div className="brand-n">Kleza Reports</div>
          <div className="brand-s">SEO &amp; Digital Marketing</div>
        </div>
      </div>

      {groups.map((group) => (
        <Fragment key={group.label}>
          <div className="nav-g">{group.label}</div>
          {group.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={active ? 'nav active' : 'nav'}
                aria-current={active ? 'page' : undefined}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {item.paths.map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </Fragment>
      ))}

      <div className="side-foot">
        <KzTourButton />
        <div className="who">
          <div className="av">{name.charAt(0)}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="who-n">{name}</div>
            <div className="who-r">{clientName ? 'Your reports' : 'Admin · Kleza'}</div>
          </div>
          <form action="/api/auth/logout" method="post">
            <button
              type="submit"
              aria-label="Log out"
              title="Log out"
              className="out-btn"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}
