'use client';

/**
 * Phones only: a tab bar fixed to the bottom of the screen, in thumb reach.
 * Four screens people open most, then "More", which slides up every other
 * screen in its group. Hidden from 900px up, where the sidebar shows all.
 * The items and icons come from nav.ts, like the sidebar's.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { KZ_NAV, type KzNavItem } from './nav';

/** The tabs, by screen, with the short names a phone's width allows. */
const TABS: { href: string; short: string }[] = [
  { href: '/client/overview', short: 'Overview' },
  { href: '/client/business-profile', short: 'Profile' },
  { href: '/client/analytics', short: 'Website' },
  { href: '/client/google-ads', short: 'Ads' },
];

function Icon({ paths }: { paths: string[] }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function KzBottomTabs({ clientOnly = false }: { clientOnly?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // A client login: only the client screens.
  const groups = clientOnly ? KZ_NAV.filter((g) => g.label === 'Client reporting') : KZ_NAV;
  const all = groups.flatMap((g) => g.items);
  const isOn = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const tabs = TABS.map((t) => ({ ...t, item: all.find((i) => i.href === t.href) })).filter((t): t is typeof t & { item: KzNavItem } => t.item != null);
  // "More" is lit when the screen open is one of its own.
  const moreOn = !tabs.some((t) => isOn(t.href)) && all.some((i) => isOn(i.href));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open && (
        <div className="btab-sheet" role="dialog" aria-modal="true" aria-label="All screens">
          <div className="btab-shade" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="btab-panel">
            <div className="btab-grip" aria-hidden="true" />
            {groups.map((group) => (
              <div key={group.label} className="btab-group">
                <div className="btab-gl">{group.label}</div>
                <div className="btab-grid">
                  {group.items.map((item) => (
                    <Link key={item.href} href={item.href} className={isOn(item.href) ? 'btab-cell on' : 'btab-cell'} aria-current={isOn(item.href) ? 'page' : undefined}>
                      <Icon paths={item.paths} />
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <nav className="btabs" aria-label="Screens">
        {tabs.map(({ href, short, item }) => (
          <Link key={href} href={href} className={isOn(href) ? 'btab on' : 'btab'} aria-current={isOn(href) ? 'page' : undefined} aria-label={item.label}>
            <Icon paths={item.paths} />
            <span>{short}</span>
          </Link>
        ))}
        <button type="button" className={open || moreOn ? 'btab on' : 'btab'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon paths={open ? ['M6 6l12 12M18 6L6 18'] : ['M4 6h16M4 12h16M4 18h16']} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
