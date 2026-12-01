import type { IconName } from '@/components/ui/Icon';

/*
 * The original SitePilot pages that remain beside the client screens. They are
 * not in the sidebar (that is the Claude Design one, src/components/kleza/
 * nav.ts); the client screens link to them for the actions they own, and the
 * Ctrl/Cmd+K palette lists them.
 */

export type DataMode = 'real' | 'partial' | 'seed';

/** Decorative per-tool identity colour for icon tiles — never a data encoding. */
export type ToolTone = 'blue' | 'violet' | 'aqua' | 'orange' | 'yellow' | 'rose';

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  group: string;
  blurb: string;
  tone: ToolTone;
  /**
   * How much of this screen runs on live data today:
   * real    — fetches and analyses the actual page/site
   * partial — real analysis, one external write behind a token
   * seed    — realistic seeded data behind a swappable provider adapter
   */
  mode: DataMode;
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/serp',
    tone: 'blue',
    label: 'SERP Agent · rank checks',
    icon: 'target',
    group: 'Tools',
    blurb: 'Run an instant Google rank check and see the SERP Agent’s runs — feeds Local Rankings.',
    mode: 'partial',
  },
  {
    href: '/ai-overview',
    tone: 'violet',
    label: 'AI checks',
    icon: 'sparkles',
    group: 'Tools',
    blurb: 'Generate buyer questions and run Gemini AI-visibility checks — feeds AI Visibility and AI SERP.',
    mode: 'partial',
  },
  {
    href: '/gmb-reviews',
    tone: 'orange',
    label: 'Review replies',
    icon: 'pencil',
    group: 'Tools',
    blurb: 'Read and reply to Google Business Profile reviews.',
    mode: 'partial',
  },
];

export function navItemFor(pathname: string) {
  return (
    NAV_ITEMS.find((item) => item.href === pathname) ??
    NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`)) ??
    null
  );
}

export const MODE_LABEL: Record<DataMode, string> = {
  real: 'Live analysis',
  partial: 'Live + token gated',
  seed: 'Seeded data',
};
