/**
 * Shared by the AI Visibility and AI SERP screens: which engines have a stored
 * run, why the others do not, and the run history behind the trend.
 *
 * Everything here reads stored, grounded runs (lib/providers/aiVisibility).
 * Nothing is estimated: an engine with no run shows why, not a placeholder.
 */
import {
  AI_ENGINES,
  type AiEngine,
  type AiKeywordResult,
  type AiRunMode,
  type AiRunPoint,
  type AiVisibilityRun,
  type AiVisibilityStore,
} from '@/lib/ai-visibility';
import { engineConfigured } from '@/lib/providers/aiVisibility';

export type EngineState = {
  id: AiEngine;
  label: string;
  /** `run`: a stored run exists. Otherwise the reason there is none. */
  state: 'run' | 'not-configured' | 'no-adapter' | 'no-run';
  run?: AiVisibilityRun;
  /** One line on why there is no run, phrased as the fix. */
  reason: string;
};

/** The latest run of one prompt set on every engine, or why there is none. */
export function engineStates(store: AiVisibilityStore, mode: AiRunMode): EngineState[] {
  return AI_ENGINES.map((engine) => {
    const run = mode === 'questions' ? store.questions?.[engine.id] : store[engine.id];
    if (run) return { id: engine.id, label: engine.label, state: 'run', run, reason: '' };
    if (!engineConfigured(engine.id)) {
      return { id: engine.id, label: engine.label, state: 'not-configured', reason: engine.id === 'gemini' ? 'Gemini checks are not set up on the server yet.' : `${engine.label} checks are not available yet. Checks run on Gemini for now.` };
    }
    // Only Gemini has an adapter today (runAiVisibility refuses the others).
    if (engine.id !== 'gemini') {
      return { id: engine.id, label: engine.label, state: 'no-adapter', reason: `${engine.label} checks are not available yet. Checks run on Gemini for now.` };
    }
    return { id: engine.id, label: engine.label, state: 'no-run', reason: 'Ready, but no check has run yet.' };
  });
}

/**
 * Every stored run of one engine and prompt set, oldest first. The latest run
 * is added from the run itself when the history does not hold it (runs stored
 * before the history existed).
 */
export function runPoints(store: AiVisibilityStore, engine: AiEngine, mode: AiRunMode, run?: AiVisibilityRun): AiRunPoint[] {
  const points = (store.history ?? []).filter((point) => point.engine === engine && point.mode === mode);
  if (run && !points.some((point) => point.at === run.at)) {
    points.push({
      at: run.at,
      engine,
      mode,
      checked: run.summary.checked,
      cited: run.summary.cited,
      mentioned: run.summary.mentioned,
      averagePosition: run.summary.averagePosition,
    });
  }
  return points.sort((a, b) => a.at.localeCompare(b.at));
}

/** The run before `at` in a series, for the "Prev run" comparison. */
export function previousPoint(points: AiRunPoint[], at: string) {
  return [...points].reverse().find((point) => point.at < at) ?? null;
}

/** Answered results only: a failed call says nothing about visibility. */
export const answered = (results: AiKeywordResult[]) => results.filter((result) => !result.error);

/** Cited as a source or named in the answer. */
export const isVisible = (result: AiKeywordResult) => !result.error && (result.cited || result.mentioned);

/** `2026-09-30T…` → `30 Sep 2026`. */
export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** `2026-09-30T…` → `30 Sep`. */
export function fmtShortDay(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function daysSince(iso: string, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

/**
 * A check older than this no longer describes the month being reported.
 * Answer engines change their sources week to week.
 */
export const STALE_DAYS = 35;

export const MODE_LABEL: Record<AiRunMode, string> = {
  keywords: 'Ranking keywords',
  questions: 'Buyer questions',
};
