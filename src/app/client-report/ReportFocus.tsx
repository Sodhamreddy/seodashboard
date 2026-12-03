'use client';

/**
 * Inside the Reports & History preview frame (`embed=1`): shows one section of
 * the report at a time — the parent page picks it from its side tabs — and
 * tells the parent how tall the report is, so the frame fits it exactly and
 * there is only one scrollbar.
 *
 * Messages, same origin only:
 *   parent → frame  { type: 'kz-report-focus', focus }
 *   frame → parent  { type: 'kz-report-ready' } and { type: 'kz-report-height', height }
 *
 * Sections are the sheet's blocks marked `data-sec` (see page.tsx).
 */
import { useEffect, useState } from 'react';

const FOCUS_KEYS = ['summary', 'kpis', 'traffic', 'channels', 'ads', 'social', 'gbp', 'yelp', 'rankings', 'local', 'ai', 'recs', 'metrics', 'sources', 'all'] as const;
type Focus = (typeof FOCUS_KEYS)[number];

const isFocus = (value: unknown): value is Focus => (FOCUS_KEYS as readonly unknown[]).includes(value);

/** Hides every block of the sheet but the chosen section ('all' hides nothing). */
function focusCss(focus: Focus) {
  if (focus === 'all') return '';
  const sec = `[data-sec="${focus}"]`;
  return [
    `.kz .rpt-sheet > :not(${sec}):not(.rpt-pair:has(${sec})) {display:none !important}`,
    `.kz .rpt-pair:has(${sec}) {grid-template-columns:minmax(0,1fr) !important}`,
    `.kz .rpt-pair > :not(${sec}) {display:none !important}`,
  ].join('\n');
}

export function ReportFocus({ initial }: { initial?: string }) {
  const [focus, setFocus] = useState<Focus>(isFocus(initial) ? initial : 'all');

  useEffect(() => {
    const parent = window.parent;
    if (parent === window) return;
    const origin = window.location.origin;

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== parent) return;
      const data = event.data as { type?: string; focus?: unknown } | null;
      if (data?.type === 'kz-report-focus' && isFocus(data.focus)) setFocus(data.focus);
    };
    window.addEventListener('message', onMessage);

    const root = document.querySelector('.rpt-root');
    const post = () => {
      if (root) parent.postMessage({ type: 'kz-report-height', height: Math.ceil(root.getBoundingClientRect().height) }, origin);
    };
    const observer = new ResizeObserver(post);
    if (root) observer.observe(root);
    parent.postMessage({ type: 'kz-report-ready' }, origin);

    return () => {
      window.removeEventListener('message', onMessage);
      observer.disconnect();
    };
  }, []);

  // A <style> body as HTML: React would escape the ">" in the selectors. The
  // focus is one of FOCUS_KEYS, so nothing else reaches the string.
  return <style dangerouslySetInnerHTML={{ __html: focusCss(focus) }} />;
}
