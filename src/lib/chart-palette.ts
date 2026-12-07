/**
 * Chart colour slots.
 *
 * This module is deliberately NOT a client module: server components read these
 * values to configure charts, and anything exported from a `'use client'` file
 * crosses the boundary as an opaque client reference rather than a plain value.
 *
 * The three categorical slots are the validated palette's first three, in fixed
 * order. They pass the lightness band, chroma floor, CVD separation,
 * normal-vision and contrast checks in both light and dark mode. Charts cap at
 * three series for that reason — a fourth folds into "Other" or becomes its own
 * chart. Never generate a hue to add a series.
 */
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'] as const;
