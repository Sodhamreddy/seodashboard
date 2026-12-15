import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzFor, KzKpi, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { AI_ENGINES, sourceLeaderboard, type AiRunMode, type AiRunPoint } from '@/lib/ai-visibility';
import { loadAiSearches, type AiSearchView } from '@/lib/kleza/ai-search';
import { clientPeriod, loadClientContext, periodMonths } from '@/lib/kleza/data';
import type { Metric, MetricFormat } from '@/lib/kleza/metrics';
import { periodQuery } from '@/lib/kleza/period';
import { bareDomain, loadAiVisibility } from '@/lib/providers/aiVisibility';
import { AiResultsTable, type AiResultRow } from './AiResultsTable';
import { GscAiSearches } from './GscAiSearches';
import {
  MODE_LABEL,
  STALE_DAYS,
  answered,
  daysSince,
  engineStates,
  fmtDay,
  fmtShortDay,
  previousPoint,
  runPoints,
  type EngineState,
} from './ai-data';

export const metadata: Metadata = { title: 'AI Visibility · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };
type Figures = Pick<AiRunPoint, 'checked' | 'cited' | 'mentioned' | 'averagePosition'>;

/** One card per engine, as the canvas's platform strip: the latest run, or why there is none. */
function PlatformStrip({ engines }: { engines: EngineState[] }) {
  return (
    <div className="kstrip">
      {engines.map((engine) => (
        <div className="k" key={engine.id} title={engine.reason || undefined}>
          <div className="k-l">{engine.label}</div>
          <div className="k-v">
            {engine.run ? (
              <>
                <span className="k-n">
                  {engine.run.summary.cited} / {engine.run.summary.checked}
                </span>
                <span className={engine.run.summary.cited ? 'pill green' : 'pill gray'}>cited</span>
              </>
            ) : (
              <>
                <span className="k-n" style={{ color: '#94A3B8', fontSize: 16 }}>
                  {engine.state === 'no-run' ? 'No run yet' : <KzFor admin="Not connected" client="Not tracked" />}
                </span>
                <span className="pill gray admin-only">{engine.state === 'no-adapter' ? 'Coming later' : engine.state === 'no-run' ? 'Ready' : 'Setup needed'}</span>
              </>
            )}
          </div>
          <div className="k-f">
            <span>{engine.run ? `${engine.run.summary.mentioned} named · ${fmtDay(engine.run.at)}` : engine.reason}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default async function AiVisibilityPage({ searchParams }: { searchParams?: Search }) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  const store = await loadAiVisibility(ctx.domain);
  const domain = bareDomain(ctx.domain);
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;

  /*
   * This screen is about the terms the site already ranks for. Until such a
   * check has run, it shows the buyer-question run instead — clearly labelled —
   * rather than an empty page beside a real result.
   */
  const hasKeywordRun = AI_ENGINES.some((engine) => store[engine.id]);
  const mode: AiRunMode = hasKeywordRun ? 'keywords' : 'questions';
  const engines = engineStates(store, mode);
  const primary = engines.find((engine) => engine.run);
  const run = primary?.run;

  /*
   * The month's AI-style searches from the client's own Search Console
   * property: real figures for the chosen month, whether or not an AI check
   * has run. Search Console has no AI Overview or AI Mode filter (it counts
   * them inside web results), so this is the searches AI answers are built
   * for, not a count of AI answers — the notes say so.
   */
  let gsc: AiSearchView | null = null;
  let gscError: string | null = null;
  try {
    gsc = await loadAiSearches(ctx.domain, periodMonths(period));
  } catch (error) {
    gscError = error instanceof Error ? error.message : 'Search Console request failed';
  }
  const gscView = <GscAiSearches view={gsc} error={gscError} period={period} domain={domain} />;

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={Boolean(run || gsc)}
      month={period.month}
      compare={period.compare}
      options={period.options}
      showPeriod={Boolean(gsc)}
    />
  );

  const notes: DataNote[] = [];
  if (gsc) {
    notes.push({
      source: 'Search Console',
      text: `${period.month.label} against ${period.compare.label} from ${gsc.siteUrl}. Search Console counts AI Overviews and AI Mode inside ordinary web results and has no filter for them, so it cannot say which searches showed an AI answer. The Search Console view lists the searches AI answers are built for: assistant-style prompts, questions and searches of eight words or more.`,
    });
  }
  for (const engine of engines) if (!engine.run) notes.push({ source: engine.label, text: engine.reason });

  if (!primary || !run) {
    notes.unshift({ source: 'AI visibility', text: 'No AI visibility check is stored for this client — neither ranking keywords nor buyer questions.' });
    return (
      <>
        {bar}
        <KzScreen
          title="AI Visibility"
          subtitle="AI-style searches from Search Console, and whether AI answer engines cite this site"
          notes={notes}
          views={['Search Console', 'AI answer check']}
          panels={[
            gscView,
            <>
              <KzNotConnected title="No AI visibility check has run yet" action={{ href: '/ai-overview', label: 'Run a check' }}>
                Run a check from AI Checks: Gemini answers each prompt using Google Search, and the sources it cites are recorded.
                Results appear here with their date.
              </KzNotConnected>
              <PlatformStrip engines={engines} />
            </>,
          ]}
        />
        <KzAnalystDrawer tab="AI Visibility" query={query} />
      </>
    );
  }

  const points = runPoints(store, primary.id, mode, run);
  const prev = previousPoint(points, run.at);
  const recent = points.slice(-6);
  const ok = answered(run.results);
  const failed = run.results.length - ok.length;
  const age = daysSince(run.at);
  const stale = age > STALE_DAYS;
  const setLabel = mode === 'keywords' ? 'ranking-keyword' : 'buyer-question';

  notes.unshift(
    {
      source: primary.label,
      text: `Latest ${setLabel} run ${fmtDay(run.at)} (${age} ${age === 1 ? 'day' : 'days'} ago) with ${run.model}, answering with Google Search. ${ok.length} of ${run.results.length} prompts answered${failed ? `; ${failed} failed and are left out of the rates` : ''}.`,
    },
    { source: 'Period', text: 'AI checks are dated runs, not calendar months; the comparison is with the previous run of the same prompt set.' },
  );
  if (!hasKeywordRun) {
    notes.unshift({
      source: 'Ranking keywords',
      text: 'No ranking-keyword check has run yet, so this screen shows the buyer-question run. Run a keyword check from AI Checks.',
    });
  }

  /* ── KPIs: the latest run against the one before it ──────────────── */
  const metric = (key: string, label: string, pick: (f: Figures) => number | null, format: MetricFormat = 'int', better: 'up' | 'down' = 'up'): Metric => ({
    key,
    label,
    source: `${primary.label} with Google Search`,
    status: 'live',
    value: pick(run.summary),
    prev: prev ? pick(prev) : null,
    series: recent.map(pick),
    seriesLabels: recent.map((p) => fmtShortDay(p.at)),
    format,
    better,
    prevLabel: 'Prev. run',
  });
  const kpis = [
    metric('cited', 'Cited as a source', (f) => f.cited),
    metric('mentioned', 'Named in the answer', (f) => f.mentioned),
    metric('checked', 'Answers checked', (f) => f.checked),
    metric('avgpos', 'Avg. cited position', (f) => f.averagePosition, 'pos', 'down'),
  ];

  /* ── Chart chips ─────────────────────────────────────────────────── */
  const chips: string[] = [];
  const panels: ReactNode[] = [];

  chips.push('Trend');
  panels.push(
    <>
      <KzLineChart
        label={`${primary.label} ${setLabel} runs`}
        labels={points.map((p) => fmtShortDay(p.at))}
        series={[
          { name: 'Cited as a source', values: points.map((p) => p.cited) },
          { name: 'Named in the answer', values: points.map((p) => p.mentioned) },
          { name: 'Answers checked', values: points.map((p) => p.checked), color: '#A3B1C6' },
        ]}
      />
      <p className="foot-note" style={{ margin: '8px 0 0' }}>
        {points.length} stored {points.length === 1 ? 'run' : 'runs'} of this prompt set
        {points.length < 2 ? ' — the trend fills in with each check.' : '.'}
      </p>
    </>,
  );

  chips.push('Sources');
  const leaders = sourceLeaderboard(run, 10);
  const ownCited = ok.filter((r) => r.cited).length;
  panels.push(
    leaders.length ? (
      <>
        <KzHBars rows={leaders.map((l) => ({ label: l.domain, value: l.answers, display: `${l.answers} of ${ok.length}` }))} unit="answers" max={ok.length} />
        <p className="foot-note" style={{ margin: '12px 0 0' }}>
          Domains the answers cited, by how many answers cited them. {domain}: cited in {ownCited} of {ok.length}.
        </p>
      </>
    ) : (
      <p className="foot-note">No answer in this run cited any source.</p>
    ),
  );

  const topics = [...new Set(ok.map((r) => r.topic).filter((t): t is string => Boolean(t)))];
  if (topics.length) {
    chips.push('By topic');
    panels.push(
      <>
        <KzHBars
          color="#0F766E"
          rows={topics.map((topic) => {
            const group = ok.filter((r) => r.topic === topic);
            const visible = group.filter((r) => r.cited || r.mentioned).length;
            // As a share of the topic's answers, so 1 of 4 is a quarter of the track.
            return { label: topic, value: group.length ? (visible / group.length) * 100 : 0, display: `${visible} / ${group.length}` };
          })}
          max={100}
          unit="visible"
        />
        <p className="foot-note" style={{ margin: '12px 0 0' }}>
          Answers per topic that cited or named the site.
        </p>
      </>,
    );
  }

  /* ── Insight, from the run itself ────────────────────────────────── */
  const wins = [
    ...ok.filter((r) => r.cited).map((r) => `Cited #${r.position} for “${r.keyword}”`),
    ...ok.filter((r) => !r.cited && r.mentioned).map((r) => `Named (not cited) for “${r.keyword}”`),
  ].slice(0, 3);
  const rivals = leaders.filter((l) => l.domain !== domain && !l.domain.endsWith(`.${domain}`));
  const watch = [
    ...rivals.slice(0, 2).map((l) => `${l.domain} cited in ${l.answers} of ${ok.length} answers`),
    ...(failed ? [`${failed} ${failed === 1 ? 'check' : 'checks'} failed — re-run to complete the set`] : []),
    ...(stale ? [`The latest check is ${age} days old`] : []),
  ];
  const unconfigured = engines.filter((e) => e.state === 'not-configured' || e.state === 'no-adapter').map((e) => e.label);
  const actions = [
    ...(stale ? ['Re-run the check from AI Checks before reporting it as current'] : []),
    ...(!hasKeywordRun ? ['Run a ranking-keyword check to see citations for the terms the site already ranks for'] : []),
    ...(rivals[0] ? [`Review what ${rivals[0].domain} publishes on these topics — it was cited most often`] : []),
    ...(unconfigured.length ? [`Connect ${unconfigured.join(' and ')} to compare platforms`] : []),
  ];
  const headline = `${primary.label} cited ${domain} in ${run.summary.cited} of ${run.summary.checked} ${setLabel} answers on ${fmtDay(run.at)} and named it in ${run.summary.mentioned}.${
    prev ? ` The previous run (${fmtShortDay(prev.at)}) had ${prev.cited} of ${prev.checked}.` : ''
  }`;

  const insight = (
    <aside className="ins" aria-label="AI visibility in brief">
      <div className="ins-h">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
        </svg>
        AI visibility in brief
        <span className="pill amber admin-only" style={{ marginLeft: 'auto' }}>
          Auto draft
        </span>
      </div>
      <p>{headline}</p>
      <div className="ins-k">Working well</div>
      <ul className="ins-l">
        {(wins.length ? wins : ['Not cited or named in any answer yet']).map((line) => (
          <li key={line}>
            <span className={wins.length ? 'dotg' : 'dotb'} />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <div className="ins-k">Watch</div>
      <ul className="ins-l">
        {(watch.length ? watch : ['Nothing to flag']).map((line) => (
          <li key={line}>
            <span className={watch.length ? 'dotr' : 'dotb'} />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      {actions.length > 0 && (
        <>
          <div className="ins-k">Next actions</div>
          <ul className="ins-l">
            {actions.map((line) => (
              // Steps in the admin's own tools (re-running, connecting) are not shown to a client login.
              <li key={line} className={/AI Checks|^Connect |^Run a ranking-keyword check/.test(line) ? 'admin-only' : undefined}>
                <span className="dotb" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="ins-a">
        <KzAskButton answer="aivis" />
      </div>
    </aside>
  );

  const rows: AiResultRow[] = run.results.map((r, i) => ({
    id: `${i}`,
    prompt: r.keyword,
    topic: r.topic,
    cited: r.cited,
    position: r.position,
    mentioned: r.mentioned,
    sources: r.sources.map((s) => s.domain),
    error: r.error,
  }));

  const latest = (
    <>
      {stale && (
        <div className="dq admin-only" style={{ background: '#FEF2F2', borderColor: '#FCA5A5', padding: '10px 16px' }}>
          <div className="dq-h" style={{ color: '#7F1D1D' }}>
            Outdated · the latest check was {fmtDay(run.at)}, {age} days ago. Re-run it from <Link href="/ai-overview">AI Checks</Link> before
            reporting it as current.
          </div>
        </div>
      )}
      <div className="kstrip">
        {kpis.map((m) => (
          <KzKpi key={m.key} metric={m} compareShort="Prev. run" />
        ))}
      </div>
      <PlatformStrip engines={engines} />
      <div className="split">
        <KzChipCard title="AI visibility" sub={`${primary.label} · ${MODE_LABEL[mode]} · ${fmtDay(run.at)}`} chips={chips} panels={panels} />
        {insight}
      </div>
      <KzCard
        title={`${MODE_LABEL[mode]} · latest ${primary.label} answers`}
        sub={`${fmtDay(run.at)} · ${run.model} · answers use Google Search`}
        right={
          <Link className="btn sm admin-only" href="/ai-overview">
            Run a new check
          </Link>
        }
      >
        <AiResultsTable rows={rows} promptLabel={mode === 'keywords' ? 'Keyword' : 'Question'} domain={domain} />
      </KzCard>
    </>
  );

  /* ── Run history: every stored run's summary ─────────────────────── */
  const history = AI_ENGINES.flatMap((engine) => [
    ...runPoints(store, engine.id, 'keywords', store[engine.id]),
    ...runPoints(store, engine.id, 'questions', store.questions?.[engine.id]),
  ]).sort((a, b) => b.at.localeCompare(a.at));
  const label = (id: string) => AI_ENGINES.find((engine) => engine.id === id)?.label ?? id;

  const archive = (
    <KzCard title="Run history" sub="Every stored check, newest first">
      <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Date</th>
              <th>Platform</th>
              <th>Prompt set</th>
              <th className="num">Answers</th>
              <th className="num">Cited</th>
              <th className="num">Named</th>
              <th className="num">Cited rate</th>
              <th className="num">Avg. cited position</th>
            </tr>
          </thead>
          <tbody>
            {history.map((p) => (
              <tr key={`${p.engine}-${p.mode}-${p.at}`}>
                <td>{fmtDay(p.at)}</td>
                <td>{label(p.engine)}</td>
                <td>{MODE_LABEL[p.mode]}</td>
                <td className="num">{p.checked}</td>
                <td className="num">
                  <b>{p.cited}</b>
                </td>
                <td className="num">{p.mentioned}</td>
                <td className="num">{p.checked ? `${Math.round((p.cited / p.checked) * 100)}%` : '—'}</td>
                <td className="num">{p.averagePosition != null ? `#${p.averagePosition}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '10px 0 0' }}>
        Only the latest run of each platform and prompt set keeps its per-prompt answers; earlier runs keep their summary.
      </p>
    </KzCard>
  );

  return (
    <>
      {bar}
      <KzScreen
        title="AI Visibility"
        subtitle={`AI-style searches from Search Console, and whether AI answer engines cite ${ctx.name} · latest check ${fmtDay(run.at)}`}
        notes={notes}
        views={['Search Console', 'Latest run', 'Run history']}
        panels={[gscView, latest, archive]}
      />
      <KzAnalystDrawer tab="AI Visibility" query={query} />
    </>
  );
}
