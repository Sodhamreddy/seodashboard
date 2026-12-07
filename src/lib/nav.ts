import type { IconName } from '@/components/ui/Icon';

/*
 * The three tool pages that remain beside the client screens (Rank Checks, AI
 * Checks, Review Replies). They are
 * not in the sidebar (that is the Claude Design one, src/components/kleza/
 * nav.ts); the client screens link to them for the actions they own, and the
 * Ctrl/Cmd+K palette lists them.
 */

/** Decorative per-tool identity colour for icon tiles — never a data encoding. */
export type ToolTone = 'blue' | 'violet' | 'orange';

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  group: string;
  blurb: string;
  tone: ToolTone;
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/serp',
    tone: 'blue',
    label: 'Rank Checks',
    icon: 'target',
    group: 'Tools',
    blurb: 'Check a keyword on Google now, and see the SERP Agent’s runs. Feeds Local Rankings.',
  },
  {
    href: '/ai-overview',
    tone: 'violet',
    label: 'AI Checks',
    icon: 'sparkles',
    group: 'Tools',
    blurb: 'Write buyer questions and check how AI assistants answer them. Feeds AI Visibility and AI SERP.',
  },
  {
    href: '/gmb-reviews',
    tone: 'orange',
    label: 'Review Replies',
    icon: 'pencil',
    group: 'Tools',
    blurb: 'Read and reply to Google Business Profile reviews.',
  },
];

export function navItemFor(pathname: string) {
  return (
    NAV_ITEMS.find((item) => item.href === pathname) ??
    NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`)) ??
    null
  );
}
