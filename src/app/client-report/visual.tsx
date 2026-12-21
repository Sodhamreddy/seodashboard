/**
 * The building blocks of the visual client report: a big-number tile with
 * its last three months as small bars, a bar list for "where did it come
 * from" breakdowns, and plain sentences saying what moved and whether that is
 * good. Server-rendered SVG and HTML only, so the PDF needs no script to draw.
 */
import type { ReactNode } from 'react';
import { change, formatValue, type Metric } from '@/lib/kleza/metrics';
import { pageSpot } from '@/lib/kleza/position';

/** A figure as the report shows it: a Metric, or one built for the report (rankings). */
export type Fig = Pick<Metric, 'key' | 'label' | 'value' | 'prev' | 'format' | 'better'> & {
  series?: (number | null)[];
  seriesLabels?: string[];
  help?: string;
  /** A count with nothing to compare against (keywords that climbed). */
  noCompare?: boolean;
  /** A count out of this many ("51 of 120"): its change is said in searches, not per cent. */
  of?: number;
};

export const shown = (m: Fig | null | undefined): m is Fig => m != null && m.value != null;

const PROPER = /^(Google|Yelp|Business|Facebook|Instagram|LinkedIn|TikTok|YouTube|X|Meta|AI)\b/;
const inSentence = (label: string) => (PROPER.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1));
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Up · better", "Down · worse", "Up" (spend): the change in words, so colour is never the only cue. */
function verdict(m: Fig) {
  const c = change(m);
  if (!c) return null;
  if (c.direction === 'flat') return { ...c, amount: 'no change', arrow: '', word: null };
  const amount = m.of != null && m.value != null && m.prev != null ? String(Math.abs(m.value - m.prev)) : c.text.replace(/^[▲▼]\s*/, '');
  // The arrow change() chose: the number's direction, or for a Google position the climb (▲) or slip (▼).
  const arrow = c.text.startsWith('▼') ? '▼' : '▲';
  const word = c.tone === 'good' ? 'better' : c.tone === 'bad' ? 'worse' : null;
  return { ...c, amount, arrow, word };
}

/** Three bars, oldest first, the report month dark and labelled. */
function MiniBars({ fig }: { fig: Fig }) {
  const values = fig.series ?? [];
  const labels = fig.seriesLabels ?? [];
  if (values.filter((v) => v != null).length < 2) return null;
  const W = 200;
  const H = 74;
  const top = 16;
  const base = H - 16;
  const max = Math.max(...values.map((v) => v ?? 0), 0) || 1;
  const slot = W / values.length;
  const bar = Math.min(34, slot * 0.46);
  return (
    <svg className="vr-bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${fig.label}, last ${values.length} months`}>
      <line x1="0" x2={W} y1={base} y2={base} className="vr-base" />
      {values.map((v, i) => {
        const x = slot * i + (slot - bar) / 2;
        const h = v == null ? 0 : Math.max(2, ((base - top) * v) / max);
        const y = base - h;
        const last = i === values.length - 1;
        const r = Math.min(4, h / 2, bar / 2);
        return (
          <g key={i}>
            {v != null && (
              <path
                className={last ? 'vr-bar now' : 'vr-bar'}
                d={`M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + bar - r} Q${x + bar},${y} ${x + bar},${y + r} V${base} Z`}
              >
                <title>{`${labels[i] ?? ''}: ${formatValue(v, fig.format)}`}</title>
              </path>
            )}
            <text x={x + bar / 2} y={v == null ? base - 4 : y - 4} className={last ? 'vr-bv now' : 'vr-bv'} textAnchor="middle">
              {formatValue(v, fig.format)}
            </text>
            <text x={x + bar / 2} y={H - 3} className="vr-bl" textAnchor="middle">
              {labels[i] ?? ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** A headline figure: name, big number, the change in words, what it was, its last months, and what it means. */
export function Tile({ fig, prevLabel, bars = true, help = true }: { fig: Fig; prevLabel: string; bars?: boolean; help?: boolean }) {
  const v = verdict(fig);
  return (
    <div className={`vr-tile ${v ? `t-${v.tone}` : ''}`}>
      <div className="vr-tl">{fig.label}</div>
      <div className="vr-tv">
        {formatValue(fig.value, fig.format)}
        {fig.of != null && <span className="vr-of"> of {fig.of}</span>}
      </div>
      <div className="vr-tc">
        {v ? (
          <>
            <span className={`vr-chip ${v.tone}`}>
              {v.arrow ? `${v.arrow} ${v.amount}` : v.amount}
            </span>
            {v.word && <span className={`vr-word ${v.tone}`}>{v.word}</span>}
          </>
        ) : fig.noCompare ? null : (
          <span className="vr-chip flat">no earlier month</span>
        )}
      </div>
      {fig.prev != null && (
        <div className="vr-tp">
          {prevLabel}: {formatValue(fig.prev, fig.format)}
        </div>
      )}
      {bars && <MiniBars fig={fig} />}
      {help && fig.help && <p className="vr-th">{fig.help}</p>}
    </div>
  );
}

export type BarRow = {
  label: string;
  value: number;
  prev?: number | null;
  note?: string;
  /** With BarList's `months`: the row's figure in each of them, oldest first (the last is `value`). */
  series?: (number | null)[];
};

/** The months' colours, oldest lightest, the report month in the report's blue. */
const monthTones = (n: number) => (n >= 3 ? ['#CBD5E1', '#93C5FD', '#1D63D8'] : n === 2 ? ['#CBD5E1', '#1D63D8'] : ['#1D63D8']).slice(-n);

/**
 * Horizontal bars, largest first: the rows past `max` are added up as "Everything else".
 * Given `months`, each row draws a thin bar per month, oldest on top, under a key.
 */
export function BarList({
  rows,
  format,
  max = 7,
  prevLabel,
  ordered = false,
  months,
}: {
  rows: BarRow[];
  format: Fig['format'];
  max?: number;
  prevLabel?: string;
  /** Keep the rows in the order given (position bands) instead of largest first. */
  ordered?: boolean;
  /** Short month names, oldest first, for rows that carry a `series`. */
  months?: string[];
}) {
  const sorted = ordered ? rows : [...rows].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, max);
  const rest = sorted.slice(max);
  if (rest.length) {
    const prevs = rest.map((r) => r.prev).filter((p): p is number => p != null);
    const n = months?.length ?? 0;
    head.push({
      label: `Everything else (${rest.length})`,
      value: rest.reduce((a, r) => a + r.value, 0),
      prev: prevs.length ? prevs.reduce((a, b) => a + b, 0) : null,
      series: n ? Array.from({ length: n }, (_, i) => rest.reduce((a, r) => a + (r.series?.[i] ?? 0), 0)) : undefined,
    });
  }
  const byMonth = months != null && months.length > 1 && head.some((r) => r.series?.length);
  const tones = monthTones(months?.length ?? 1);
  const top = Math.max(...head.flatMap((r) => (byMonth ? (r.series ?? []).map((v) => v ?? 0) : [r.value])), 0) || 1;
  const width = (v: number) => (v > 0 ? `${Math.max(1.5, (100 * v) / top)}%` : 0);
  return (
    <div className={byMonth ? 'vr-list vr-list3' : 'vr-list'}>
      {byMonth && (
        <div className="vr-mkey">
          {months!.map((m, i) => (
            <span key={m}>
              <i style={{ background: tones[i] }} />
              {m}
            </span>
          ))}
        </div>
      )}
      {head.map((r) => (
        <div key={r.label} className="vr-row">
          <div className="vr-rl" title={r.label}>
            {r.label}
          </div>
          {byMonth ? (
            <div className="vr-tracks">
              {months!.map((m, i) => (
                <div key={m} className="vr-track3" title={`${m}: ${formatValue(r.series?.[i] ?? null, format)}`}>
                  <div className="vr-fill" style={{ width: width(r.series?.[i] ?? 0), background: tones[i] }} />
                </div>
              ))}
            </div>
          ) : (
            <div className="vr-track">
              <div className="vr-fill" style={{ width: width(r.value) }} />
            </div>
          )}
          <div className="vr-rv">{formatValue(r.value, format)}</div>
          <div className="vr-rn">
            {r.note ??
              (byMonth
                ? months!
                    .slice(0, -1)
                    .map((m, i) => `${m} ${formatValue(r.series?.[i] ?? null, format)}`)
                    .join(' · ')
                : r.prev != null && prevLabel
                  ? `${prevLabel}: ${formatValue(r.prev, format)}`
                  : '')}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One plain sentence on what a figure did and whether that is good. */
export function sentence(fig: Fig): { text: string; tone: 'good' | 'bad' | 'flat'; arrow?: string } | null {
  const v = verdict(fig);
  if (!v || fig.prev == null) return null;
  const name = capital(inSentence(fig.label));
  const now = formatValue(fig.value, fig.format);
  const before = formatValue(fig.prev, fig.format);
  if (fig.of != null) {
    // "On page 1: 84 of 120 searches, down from 86. Worth watching."
    const where = v.direction === 'flat' ? 'the same as before' : `${v.direction === 'up' ? 'up' : 'down'} from ${before}`;
    const note = v.tone === 'good' ? ' Good news.' : v.tone === 'bad' ? ' Worth watching.' : '';
    return { text: `${fig.label}: ${now} of ${fig.of} searches, ${where}.${note}`, tone: v.direction === 'flat' ? 'flat' : v.tone, arrow: v.arrow || undefined };
  }
  if (v.direction === 'flat') return { text: `${name} stayed the same at ${now}.`, tone: 'flat' };
  const moved = v.direction === 'up' ? 'went up' : 'went down';
  const tail =
    v.tone === 'good'
      ? fig.better === 'down'
        ? ' Good news: lower is better here.'
        : ' Good news.'
      : v.tone === 'bad'
        ? fig.better === 'down'
          ? ' Worth watching: lower is better here.'
          : ' Worth watching.'
        : ' This follows the budget.';
  const amount = v.amount === 'new' ? '' : ` (${v.amount})`;
  return { text: `${name} ${moved} from ${before} to ${now}${amount}.${tail}`, tone: v.tone, arrow: v.arrow || undefined };
}

/** "What this means": the sentences for a page's figures, good news first. */
export function Means({ figs, extra = [], max = 5 }: { figs: Fig[]; extra?: string[]; max?: number }) {
  const order = { good: 0, flat: 1, bad: 2 } as const;
  const lines = figs
    .map((f) => sentence(f))
    .filter((s): s is NonNullable<typeof s> => s != null)
    .slice(0, max)
    .sort((a, b) => order[a.tone] - order[b.tone]);
  if (!lines.length && !extra.length) return null;
  return (
    <ul className="vr-means">
      {lines.map((s) => (
        <li key={s.text} className={s.tone}>
          <span className="vr-dot" aria-hidden="true">
            {s.arrow ?? '•'}
          </span>
          {s.text}
        </li>
      ))}
      {extra.map((text) => (
        <li key={text} className="flat">
          <span className="vr-dot" aria-hidden="true">
            •
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Smaller figures in a compact list: name, value, change in words. */
export function MoreFigures({ figs, prevLabel }: { figs: Fig[]; prevLabel: string }) {
  if (!figs.length) return null;
  return (
    <div className="vr-more">
      {figs.map((f) => {
        const v = verdict(f);
        return (
          <div key={f.key} className="vr-mrow">
            <div className="vr-ml">
              {f.label}
              {f.help && <span className="vr-mh">{f.help}</span>}
            </div>
            <div className="vr-mv">{formatValue(f.value, f.format)}</div>
            <div className="vr-mc">
              {v ? (
                <span className={`vr-chip ${v.tone}`}>
                  {v.arrow ? `${v.arrow} ${v.amount}` : v.amount}
                </span>
              ) : null}
              {f.prev != null && (
                <span className="vr-mp">
                  {prevLabel}: {formatValue(f.prev, f.format)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A titled panel on a page. */
export function Panel({ title, sub, children, className = '' }: { title: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`vr-panel ${className}`}>
      <h3>{title}</h3>
      {sub && <p className="vr-psub">{sub}</p>}
      {children}
    </section>
  );
}

/** A small figure in one line of a strip: name, value, change. */
export function MiniStat({ fig, prevLabel }: { fig: Fig; prevLabel: string }) {
  const v = verdict(fig);
  return (
    <div className="vr-mini" title={fig.help}>
      <div className="vr-ml">{fig.label}</div>
      <div className="vr-mv">
        {formatValue(fig.value, fig.format)}
        {v && (
          <span className={`vr-chip ${v.tone}`}>
            {v.arrow ? `${v.arrow} ${v.amount}` : v.amount}
          </span>
        )}
      </div>
      {fig.prev != null && (
        <div className="vr-mp">
          {prevLabel}: {formatValue(fig.prev, fig.format)}
        </div>
      )}
    </div>
  );
}

export type KeywordCell = { location: string; keyword: string; now: number | null; before?: number | null };

/** Green in the first three, amber on the rest of page 1, red past it, grey when not found. */
const posTone = (p: number | null) => (p == null ? 'p-none' : p <= 3 ? 'p-top' : p <= 10 ? 'p-page1' : 'p-far');

/**
 * Every keyword in every city: one table a page, a row per city, the cities
 * running on over as many pages as they need. Each keyword has two columns,
 * the earlier check's position (muted) beside this one's (a coloured badge),
 * each with where that is on Google ("page 4 · 2nd").
 * Printed after the rankings page.
 */
export function KeywordPages({
  title,
  sub,
  rows,
  format,
  nowLabel,
  beforeLabel,
}: {
  title: string;
  sub: string;
  rows: KeywordCell[];
  format: 'int' | 'dec';
  /** The column headings: "Nov 11" and, when there is an earlier check, "Oct 7". */
  nowLabel: string;
  beforeLabel?: string;
}) {
  const cities = [...new Set(rows.map((r) => r.location))];
  const keywords = [...new Set(rows.map((r) => r.keyword))];
  // One table a page, city after city: more pages, but each reads straight down.
  const PER_TABLE = 15;
  const SIDE_BY_SIDE = 1;
  const COLUMNS = beforeLabel ? 4 : 6;
  const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
  const pages = chunk(keywords, COLUMNS).flatMap((kwGroup) => chunk(cities, PER_TABLE * SIDE_BY_SIDE).map((cityGroup) => ({ kwGroup, tables: chunk(cityGroup, PER_TABLE) })));
  const show = (p: number | null) => (p == null ? '—' : format === 'int' ? String(p) : p.toFixed(1));
  const cell = (city: string, keyword: string) => rows.find((r) => r.location === city && r.keyword === keyword);
  return (
    <>
      {pages.map((page, i) => (
        <div key={i} className="vr-page vr-kw" data-sec="local">
          <header className="vr-kw-head">
            <div>
              <h2>
                {title}
                {pages.length > 1 ? <span> · {i + 1} of {pages.length}</span> : null}
              </h2>
              <div className="vr-period">{sub}</div>
            </div>
            <p className="vr-kw-legend">
              <span className="vr-pos p-top">1–3</span> top 3 <span className="vr-pos p-page1">4–10</span> first page <span className="vr-pos p-far">11+</span> further down{' '}
              <span className="vr-pos p-none">—</span> not found · 10 results a page: 32 is page 4, 2nd result
            </p>
          </header>
          <div className={`vr-kwtables n${page.tables.length}`}>
            {page.tables.map((group, t) => (
              <table key={t} className="vr-kwtable">
                <thead>
                  <tr>
                    <th rowSpan={beforeLabel ? 2 : 1}>City</th>
                    {page.kwGroup.map((k) => (
                      <th key={k} colSpan={beforeLabel ? 2 : 1} className="vr-kwk">
                        {k}
                      </th>
                    ))}
                  </tr>
                  {beforeLabel && (
                    <tr className="vr-kwdates">
                      {page.kwGroup.map((k) => [
                        <th key={`${k}-b`} className="vr-was-h">
                          {beforeLabel}
                        </th>,
                        <th key={`${k}-n`}>{nowLabel}</th>,
                      ])}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {group.map((city) => (
                    <tr key={city}>
                      <td className="vr-kwcity">{city}</td>
                      {page.kwGroup.map((k) => {
                        const r = cell(city, k);
                        if (!r) return beforeLabel ? [<td key={`${k}-b`} className="vr-was" />, <td key={k} />] : <td key={k} />;
                        const spot = pageSpot(r.now);
                        const now = (
                          <td key={k}>
                            <span className={`vr-pos ${posTone(r.now)}`}>{show(r.now)}</span>
                            {spot ? <span className="vr-spot">{spot}</span> : null}
                          </td>
                        );
                        if (!beforeLabel) return now;
                        const was = r.before ?? null;
                        return [
                          <td key={`${k}-b`} className="vr-was">
                            <span className="vr-pos p-was">{show(was)}</span>
                            {pageSpot(was) ? <span className="vr-spot">{pageSpot(was)}</span> : null}
                          </td>,
                          now,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/** One section's figures for the closing tables: its name and every figure its page shows. */
export type FigureGroup = { title: string; figs: Fig[] };

/**
 * The report's last pages: every figure of every section, month by month
 * (Sep, Oct, Nov), with its change from the month before, two sections side
 * by side on as many pages as it takes. The detail behind the big numbers.
 */
export function AllFigures({ groups, months, subtitle }: { groups: FigureGroup[]; months: string[]; subtitle: string }) {
  // Fill two columns a page, a section at a time, in rows of about 25px (a section's heading and header row count as 2.5).
  const BUDGET = 22;
  const cost = (g: FigureGroup) => g.figs.length + 2.5;
  const pages: FigureGroup[][][] = [];
  let column: FigureGroup[] = [];
  let used = 0;
  const columns: FigureGroup[][] = [];
  for (const group of groups.filter((g) => g.figs.length)) {
    if (column.length && used + cost(group) > BUDGET) {
      columns.push(column);
      column = [];
      used = 0;
    }
    column.push(group);
    used += cost(group);
  }
  if (column.length) columns.push(column);
  for (let i = 0; i < columns.length; i += 2) pages.push(columns.slice(i, i + 2));
  if (!pages.length) return null;

  const at = (f: Fig, label: string, i: number) => {
    const j = f.seriesLabels?.indexOf(label) ?? -1;
    if (j >= 0) return f.series?.[j] ?? null;
    // A figure without a month-by-month series: its value and the month before, in the last two columns.
    if (i === months.length - 1) return f.value;
    if (i === months.length - 2) return f.prev;
    return null;
  };
  return (
    <>
      {pages.map((cols, p) => (
        <div key={p} className="vr-page vr-all" data-sec="all">
          <header className="vr-head">
            <span className="vr-mark" aria-hidden="true" />
            <div>
              <h2>
                All the figures{pages.length > 1 ? <span className="vr-pg"> · {p + 1} of {pages.length}</span> : null}
              </h2>
              <div className="vr-period">{subtitle}</div>
            </div>
          </header>
          <div className="vr-all-grid">
            {cols.map((col, c) => (
              <div key={c} className="vr-all-col">
                {col.map((g) => (
                  <table key={g.title} className="vr-alltbl">
                    <thead>
                      <tr>
                        <th className="vr-all-t" colSpan={months.length + 2}>
                          {g.title}
                        </th>
                      </tr>
                      <tr>
                        <th>Figure</th>
                        {months.map((m, i) => (
                          <th key={m} className={i === months.length - 1 ? 'num now' : 'num'}>
                            {m}
                          </th>
                        ))}
                        <th className="num">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.figs.map((f) => {
                        const v = verdict(f);
                        return (
                          <tr key={f.key}>
                            <td>{f.label}</td>
                            {months.map((m, i) => (
                              <td key={m} className={i === months.length - 1 ? 'num now' : 'num'}>
                                {formatValue(at(f, m, i), f.format)}
                              </td>
                            ))}
                            <td className="num">
                              {v ? <span className={`vr-chip ${v.tone}`}>{v.arrow ? `${v.arrow} ${v.amount}` : v.amount}</span> : <span className="vr-none">—</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
