'use client';

/**
 * "Take a tour": a short walk through the screen, one part at a time. Each
 * step dims the page around one element and explains it in a card beside it.
 * A step whose element is not on this screen (no client bar on Settings, no
 * data notes for a screen without any) is left out, so the same tour fits
 * every screen.
 *
 * Esc or ✕ closes it; ← and → step through. Rendered into <body> inside its
 * own `.kz`, so kleza.css styles it above everything else.
 */
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type Step = { target: string; title: string; text: string };

const STEPS: Step[] = [
  { target: '.side > .nav, .btabs', title: 'Reports', text: 'Each item is one report: Business Profile, Analytics, Google Ads, Yelp, Social Media, Local Rankings and AI Visibility. Overview puts the headline figures of all of them on one page.' },
  { target: 'select[aria-label="Client"]', title: 'Client', text: 'Switch between clients here. Every report then shows that client’s figures.' },
  { target: 'select[aria-label="Period"]', title: 'Month or range', text: 'Report one month, or a range of months such as a quarter.' },
  { target: 'select[aria-label="Reporting month"]', title: 'Reporting month', text: 'The month the report is about. It opens on last month.' },
  { target: 'select[aria-label="Compare with"]', title: 'Compare with', text: 'The month the figures are compared against. The arrows and percentages on every card come from this comparison.' },
  { target: '.bar .btn.primary.admin-only', title: 'Generate report', text: 'Build the client’s monthly report from these figures, then download it or email it.' },
  { target: '.bar .btn.primary.client-only', title: 'Your report', text: 'The report for this period, ready to read, print or save as a PDF.' },
  { target: '.kstrip', title: 'Headline figures', text: 'This month’s key numbers, each with its change against the comparison month: green when it went the right way, red when it did not.' },
  { target: '.title-row .seg', title: 'Views', text: 'Each report has a few views: a summary and the detail behind it.' },
  { target: '.dq-btn', title: 'Data notes', text: 'Where each figure comes from, and anything to check. Only admins see these; they never appear in a client’s report.' },
  { target: '.fab', title: 'Ask AI', text: 'Ask a question about this client in plain words, by voice or chat, such as “why did calls drop in November?”. The answer uses the client’s real figures.' },
  { target: '.tour-btn', title: 'Tour', text: 'Open this tour again any time from here.' },
];

/** The element a step points at, when it is on the screen and visible. */
function find(selector: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    const box = element.getBoundingClientRect();
    if (box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden') return element;
  }
  return null;
}

const PAD = 6;
const CARD = 320;

function TourOverlay({ onClose }: { onClose: () => void }) {
  const [steps] = useState(() => STEPS.filter((step) => find(step.target)));
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = steps[index];

  const measure = useCallback(() => {
    const element = step && find(step.target);
    setBox(element ? element.getBoundingClientRect() : null);
  }, [step]);

  useLayoutEffect(() => {
    const element = step && find(step.target);
    if (!element) return;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    measure();
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);

  const next = useCallback(() => (index + 1 < steps.length ? setIndex(index + 1) : onClose()), [index, steps.length, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back, onClose]);

  if (!step) return null;

  // The card goes below the element when there is room, else above it, else beside it.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD, vw - 24);
  let top: number | undefined = vh / 2 - 90;
  // Above the element the card is pinned by its bottom edge, so a taller card
  // grows upwards instead of over the element.
  let bottom: number | undefined;
  let left = vw / 2 - width / 2;
  if (box) {
    const below = box.bottom + PAD + 12;
    const above = box.top - PAD - 12;
    if (vh - below > 190) top = below;
    else if (above > 190) {
      top = undefined;
      bottom = vh - above;
    } else top = Math.min(Math.max(12, box.top), vh - 200);
    left = box.left;
    if (box.width < 200 && box.right + width + 24 < vw && vh - below <= 190 && above <= 190) left = box.right + PAD + 12;
    left = Math.min(Math.max(12, left), vw - width - 12);
  }

  return createPortal(
    <div className="kz">
      <div className="tour-shade" onClick={onClose} aria-hidden="true" />
      {box && (
        <div
          className="tour-spot"
          style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
          aria-hidden="true"
        />
      )}
      <div className="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" style={{ top, bottom, left, width }}>
        <div className="tour-head">
          <span className="tour-count">
            {index + 1} of {steps.length}
          </span>
          <button type="button" className="tour-x" aria-label="Close the tour" onClick={onClose}>
            ✕
          </button>
        </div>
        <h3 id="tour-title">{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-foot">
          <div className="tour-dots" aria-hidden="true">
            {steps.map((s, i) => (
              <span key={s.target} className={i === index ? 'on' : undefined} />
            ))}
          </div>
          {index > 0 && (
            <button type="button" className="btn sm" onClick={back}>
              Back
            </button>
          )}
          <button type="button" className="btn sm primary" onClick={next} autoFocus>
            {index + 1 < steps.length ? 'Next' : 'Done'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The sidebar's "Take a tour" button, and the tour it opens. */
export function KzTourButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="nav tour-btn" onClick={() => setOpen(true)} title="Take a tour of this screen">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M15.5 8.5l-2 5-5 2 2-5z" />
        </svg>
        <span>Take a tour</span>
      </button>
      {open && <TourOverlay onClose={() => setOpen(false)} />}
    </>
  );
}
