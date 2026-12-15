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

/**
 * What each screen is for and how to read its parts, in plain words. A step
 * with no target is a card in the middle of the screen.
 */
const PAGES: Record<string, { title: string; intro: string; steps: Step[] }> = {
  '/client/overview': {
    title: 'Overview',
    intro: 'The month at a glance: the main figure from every channel, compared with the month you picked to compare with.',
    steps: [
      { target: '.kstrip', title: 'Headline figures', text: 'Website users, Google Ads clicks, social engagements and Business Profile calls. The badge is the change from the comparison month: ▲ went up, ▼ went down, green when that is good news and red when it is worth watching.' },
      { target: '.split .card .chip-row', title: 'Performance trend', text: 'Switch between Traffic, Channels, Google Ads, Rankings and Social media. Grey is the comparison month and blue the month you picked, so each pair of bars reads left to right: before, now.' },
      { target: '.ins', title: 'This month in brief', text: 'What went well and what to watch, written from the figures above.' },
      { target: '.glance', title: 'At a glance', text: 'Where website visitors came from, and the next steps we recommend.' },
    ],
  },
  '/client/business-profile': {
    title: 'Google Business Profile',
    intro: 'How people found and contacted the business on Google Search and Google Maps: phone calls, website visits, direction requests and profile views.',
    steps: [
      { target: '.kstrip', title: 'Calls and visits', text: 'Each card is the month’s total with its change from the comparison month. Green is good news, red is worth watching.' },
      { target: '.tbl-wrap', title: 'Month by month', text: 'The same figures for each month, so a change can be followed over time.' },
    ],
  },
  '/client/analytics': {
    title: 'Google Analytics',
    intro: 'Visitors to the website and where they came from: typed the address (Direct), found it on Google (Organic Search), clicked an ad (Paid Traffic), social media, or another site (Referral).',
    steps: [
      { target: '.kstrip', title: 'Website figures', text: 'Users are people, sessions are visits. Bounce rate is the share of visits that left without doing anything, so lower is better; engagement rate is the rest.' },
      { target: '.tbl-wrap', title: 'By channel', text: 'Each channel’s users, visits, bounce and engagement. A green cell rose on the month before, a red one fell.' },
      { target: '.ins', title: 'In brief', text: 'What changed most this month, in words.' },
    ],
  },
  '/client/google-ads': {
    title: 'Google Ads',
    intro: 'The Google Ads campaigns: how often the ads showed (impressions), were clicked, what they cost, and the calls and enquiries they brought (conversions).',
    steps: [
      { target: '.kstrip', title: 'Ad results', text: 'Clicks, cost and conversions for the month. A lower cost per conversion is better, so a fall shows in green.' },
      { target: '.tbl-wrap', title: 'Campaigns', text: 'Each campaign’s results, so you can see which ones bring the enquiries.' },
    ],
  },
  '/client/yelp': {
    title: 'Yelp Ads',
    intro: 'The Yelp advertising: leads, phone calls, clicks to the website, how often the ads showed and what they cost.',
    steps: [{ target: '.kstrip', title: 'Yelp results', text: 'The month’s totals with their change from the comparison month.' }],
  },
  '/client/social': {
    title: 'Social Media',
    intro: 'Facebook, Instagram and the other platforms: how many people saw the posts (reach and views) and how many reacted, commented, shared or clicked (engagements).',
    steps: [
      { target: '.kstrip', title: 'Social figures', text: 'Engagements are reactions, comments, shares and clicks. Engagement rate is engagements divided by reach.' },
      { target: '.tbl-wrap', title: 'Posts', text: 'Every post of the month with its reach and engagements. Hover a post to read it.' },
    ],
  },
  '/client/local-rankings': {
    title: 'Local Rankings',
    intro: 'Where the website comes up on Google when people search a service in their city, such as “home care in Birmingham, MI”. 1 is the top result; 1 to 10 is page 1, 11 to 20 is page 2.',
    steps: [
      { target: '.cr-bar', title: 'Which check', text: 'Google is checked for every city and keyword. Pick an earlier check here to see the results on that day.' },
      { target: '.kstrip', title: 'How many searches find you', text: 'Out of every city search: how many show the website in the top 3, on page 1, and in the first 30 results. Higher is better.' },
      { target: '.lr-grid', title: 'Every city', text: 'Each city’s place on Google per month, with the page and place below it (13 is page 2, 3rd). ▲ climbed, ▼ slipped; — means not in the first 30.' },
    ],
  },
  '/client/ai-visibility': {
    title: 'AI Visibility',
    intro: 'How the website shows up for the questions and long searches people ask Google and AI assistants, and whether AI answers mention it.',
    steps: [
      { target: '.kstrip', title: 'AI-style searches', text: 'How many such searches showed the website, how often (impressions) and how many clicked. Google position is the average place: 1 is the top, 10 results a page.' },
      { target: '.tbl-wrap', title: 'The searches', text: 'Every search with its type, impressions, clicks and Google position. 42 means page 5, 2nd, shown under the number.' },
    ],
  },
};

/** The parts every client screen shares. */
const COMMON: Step[] = [
  { target: '.side > .nav, .btabs', title: 'Reports', text: 'Each item is one report: Business Profile, Analytics, Google Ads, Yelp, Social Media, Local Rankings and AI Visibility. Overview puts the main figures of all of them on one page.' },
  { target: 'select[aria-label="Client"]', title: 'Client', text: 'Switch between clients here. Every report then shows that client’s figures.' },
  { target: 'select[aria-label="Period"]', title: 'Month or range', text: 'Report one month, or a range of months such as the last 3. The charts show exactly the months picked here.' },
  { target: 'select[aria-label="Reporting month"]', title: 'Reporting month', text: 'The month the figures are for. It opens on last month.' },
  { target: 'select[aria-label="Compare with"]', title: 'Compare with', text: 'The month the figures are compared with. Every ▲ ▼ and percentage comes from this comparison.' },
  { target: '.bar .btn.primary.admin-only', title: 'Generate report', text: 'Build the client’s monthly report from these figures, then download it or email it.' },
  { target: '.bar .btn.primary.client-only', title: 'Your report', text: 'The report for this period, ready to read, print or save as a PDF.' },
];

const CLOSING: Step[] = [
  { target: '.title-row .seg', title: 'Views', text: 'Each report has a few views: a summary and the detail behind it.' },
  { target: '.k-q', title: 'ⓘ explains', text: 'Hover or tap any ⓘ for what that figure means.' },
  { target: '.dq-btn', title: 'Data notes', text: 'Where each figure comes from, and anything to check. Only admins see these; they never appear in a client’s report.' },
  { target: '.fab', title: 'Ask AI', text: 'Ask a question about this client in plain words, by voice or chat, such as “why did calls drop in November?”. The answer uses the client’s real figures.' },
  { target: '.tour-btn', title: 'Tour', text: 'Open this tour again any time from here or from “How to read this page” beside each title.' },
];

function stepsFor(pathname: string): Step[] {
  const page = PAGES[pathname];
  return [
    ...(page ? [{ target: '', title: page.title, text: page.intro }] : []),
    ...COMMON,
    ...(page?.steps ?? [{ target: '.kstrip', title: 'Headline figures', text: 'The key numbers, each with its change against the comparison month: green when it went the right way, red when it did not.' }]),
    ...CLOSING,
  ];
}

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
  const [steps] = useState(() => stepsFor(window.location.pathname).filter((step) => !step.target || find(step.target)));
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = steps[index];

  const measure = useCallback(() => {
    const element = step?.target ? find(step.target) : null;
    setBox(element ? element.getBoundingClientRect() : null);
  }, [step]);

  useLayoutEffect(() => {
    const element = step?.target ? find(step.target) : null;
    if (!element) {
      setBox(null);
      return;
    }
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
              <span key={i} className={i === index ? 'on' : undefined} />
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

/** Opens the tour from anywhere on the screen (the "How to read this page" buttons). */
export const TOUR_EVENT = 'kz:tour';
const SEEN = 'kz-tour-seen';

/** The sidebar's "Take a tour" button, and the tour it opens: by itself once, on a first visit. */
export function KzTourButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(TOUR_EVENT, show);
    let first = false;
    try {
      first = !window.localStorage.getItem(SEEN) && window.location.pathname.startsWith('/client/');
      if (first) window.localStorage.setItem(SEEN, '1');
    } catch {
      // No storage (private mode): no tour by itself.
    }
    // After the screen has drawn, so the parts it points at are there.
    const timer = first ? window.setTimeout(show, 900) : undefined;
    return () => {
      window.removeEventListener(TOUR_EVENT, show);
      window.clearTimeout(timer);
    };
  }, []);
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
