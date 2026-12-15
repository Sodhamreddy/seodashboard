'use client';

/**
 * The canvas's page skeleton: a title row with the admin "data notes" toggle
 * and the view segments (Summary / All metrics / …), the notes panel, and the
 * selected view. Views arrive as server-rendered nodes; only the switching
 * happens here.
 */
import { SCREEN_HELP } from '@/lib/kleza/glossary';
import { KzHelp } from './KzBlocks';
import { useState, type ReactNode } from 'react';

export type DataNote = { source: string; text: string };

export function KzScreen({
  title,
  subtitle,
  notes = [],
  views,
  panels,
  actions,
  view: shownView,
  onViewChange,
  keepMounted = false,
}: {
  title: string;
  subtitle: ReactNode;
  notes?: DataNote[];
  /** Segment labels; omit for a single-view screen. */
  views?: string[];
  panels: ReactNode[];
  /** Extra controls beside the segments. */
  actions?: ReactNode;
  /** Controlled: the shown view, for a screen that switches views itself. */
  view?: number;
  onViewChange?: (view: number) => void;
  /** Keep hidden views mounted, so a form keeps what was typed when the view changes. */
  keepMounted?: boolean;
}) {
  const [ownView, setOwnView] = useState(0);
  const view = shownView ?? ownView;
  const setView = (next: number) => {
    setOwnView(next);
    onViewChange?.(next);
  };
  const [showNotes, setShowNotes] = useState(false);

  return (
    <>
      <div className="title-row">
        <div>
          {/* What the screen shows sits behind the ⓘ, not in a paragraph over the figures. */}
          <h2>
            {title} <KzHelp text={SCREEN_HELP[title]} label={title} />
            <button type="button" className="read-btn" onClick={() => window.dispatchEvent(new Event('kz:tour'))}>
              How to read this page
            </button>
          </h2>
          <p>{subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {actions}
          {notes.length > 0 && (
            <button
              type="button"
              className="dq-btn admin-only"
              onClick={() => setShowNotes((v) => !v)}
              aria-expanded={showNotes}
              title="Notes on these figures for admins: where they come from and anything to know about them. Not in client reports."
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 3l10 18H2z" />
                <path d="M12 10v5" />
              </svg>
              {notes.length} {notes.length === 1 ? 'note' : 'notes'}
            </button>
          )}
          {views && views.length > 1 && (
            <div className="seg" role="tablist">
              {views.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={i === view}
                  className={i === view ? 'seg-b on' : 'seg-b'}
                  onClick={() => setView(i)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {showNotes && (
        <section className="dq admin-only" aria-label="Data notes for admins">
          <div className="dq-h">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 3l10 18H2z" />
              <path d="M12 10v5" />
              <path d="M12 18v.5" />
            </svg>
            Data notes for admins <span className="pill amber">Admin only · hidden from client</span>
          </div>
          <ul>
            {notes.map((note) => (
              <li key={`${note.source}-${note.text}`}>
                <b>{note.source}:</b> {note.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {keepMounted
        ? panels.map((panel, i) => (
            <div key={i} hidden={i !== view}>
              {panel}
            </div>
          ))
        : (panels[view] ?? null)}
    </>
  );
}

/** A card whose body switches between charts by chip. */
export function KzChipCard({
  title,
  sub,
  chips,
  panels,
}: {
  title: string;
  sub?: ReactNode;
  chips: string[];
  panels: ReactNode[];
}) {
  const [chip, setChip] = useState(0);
  return (
    <section className="card">
      <div className="card-h">
        <div>
          <h3>{title}</h3>
          {sub && <div className="card-sub">{sub}</div>}
        </div>
        {chips.length > 1 && (
          <div className="chip-row" role="tablist">
            {chips.map((label, i) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={i === chip}
                className={i === chip ? 'chip-b on' : 'chip-b'}
                onClick={() => setChip(i)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {panels[chip] ?? null}
    </section>
  );
}

/** "Ask AI about this" — opens the analyst drawer on a given answer. */
export function KzAskButton({ answer, children = 'Ask AI about this' }: { answer?: string; children?: ReactNode }) {
  return (
    <button
      type="button"
      className="btn sm primary admin-only"
      onClick={() => window.dispatchEvent(new CustomEvent('kz:ask', { detail: answer }))}
    >
      {children}
    </button>
  );
}
