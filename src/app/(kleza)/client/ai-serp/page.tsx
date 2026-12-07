import type { Metadata } from 'next';
import Link from 'next/link';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzKpi, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { sourceLeaderboard } from '@/lib/ai-visibility';
import { clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { loadImported } from '@/lib/kleza/imports';
import { missing, type Metric } from '@/lib/kleza/metrics';
import { periodQuery } from '@/lib/kleza/period';
import { bareDomain, loadAiVisibility } from '@/lib/providers/aiVisibility';
import { loadQuestions } from '@/lib/providers/aiQuestions';
import { AiResultsTable, type AiResultRow } from '../ai-visibility/AiResultsTable';
import { ImportedAiSerp } from './ImportedAiSerp';
import {
  STALE_DAYS,
  answered,
  daysSince,
  engineStates,
  fmtDay,
  fmtShortDay,
  isVisible,
  previousPoint,
  runPoints,
} from '../ai-visibility/ai-data';

export const metadata: Metadata = { title: 'AI SERP · Kleza Reports' };
export const dynamic = 'force-dynamic';

/**
 * AI SERP: the questions a buyer would ask an AI assistant about this
 * client's services, and whether the assistant's answer cites or names the
 * client. Reads the stored buyer-question runs; checks are started from the
 * AI Overview page, which owns the background job.
 */
export default async function AiSerpPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  const [store, questionSet, imported] = await Promise.all([loadAiVisibility(ctx.domain), loadQuestions(ctx.domain), loadImported(ctx.domain)]);
  const importedView = imported.aiSerp ? <ImportedAiSerp view={imported} period={period} domain={ctx.domain} /> : null;
  const engines = engineStates(store, 'questions');
  const withRuns = engines.filter((engine) => engine.state === 'run' && engine.run);
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  const site = bareDomain(ctx.domain);

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={withRuns.length > 0}
      month={period.month}
      compare={period.compare}
      options={period.options}
      showPeriod={false}
    />
  );

  if (!withRuns.length) {
    return (
      <>
        {bar}
        <KzScreen
          title="AI SERP"
          subtitle="Buyer questions answered by AI assistants"
          notes={engines.map((engine) => ({ source: engine.label, text: engine.reason }))}
          views={importedView ? ['Imported answers', 'Live check'] : undefined}
          panels={[
            ...(importedView ? [importedView] : []),
            <KzNotConnected key="none" title="No buyer-question check has run yet" action={{ href: '/ai-overview', label: 'Run a check' }}>
              {questionSet
                ? `${questionSet.questions.length} buyer questions are ready for ${ctx.name}. Run them on Gemini from AI Checks and the results appear here.`
                : `Generate the buyer questions for ${ctx.name} in AI Checks, then run them — the answers and who they cite appear here.`}
            </KzNotConnected>,
          ]}
        />
        <KzAnalystDrawer tab="AI SERP" query={query} />
      </>
    );
  }

  /* ── KPI cards: one per engine, then freshness ───────────────────── */
  const kpis: Metric[] = engines.map((engine) => {
    if (engine.state !== 'run' || !engine.run) {
      return missing(`ai-${engine.id}`, `${engine.label} citations`, engine.label, engine.reason);
    }
    const points = runPoints(store, engine.id, 'questions', engine.run);
    const prev = previousPoint(points, engine.run.at);
    return {
      key: `ai-${engine.id}`,
      label: `${engine.label} citations`,
      source: `${engine.label} with Google Search`,
      status: 'live',
      value: engine.run.summary.cited,
      prev: prev?.cited ?? null,
      prevLabel: 'Prev. run',
      series: points.slice(-3).map((point) => point.cited),
      seriesLabels: points.slice(-3).map((point) => fmtShortDay(point.at)),
      format: 'int',
      better: 'up',
    };
  });

  const latest = withRuns.map((engine) => engine.run!).sort((a, b) => b.at.localeCompare(a.at))[0];
  const age = daysSince(latest.at);

  /* ── Visibility breakdowns ───────────────────────────────────────── */
  const byPlatform = withRuns.map((engine) => {
    const ok = answered(engine.run!.results);
    const visible = ok.filter(isVisible).length;
    // Share of answered questions, so 1 of 12 draws as a twelfth of the track.
    return { label: engine.label, value: ok.length ? (visible / ok.length) * 100 : 0, display: `${visible} / ${ok.length}` };
  });

  const topics = new Map<string, { total: number; visible: number }>();
  for (const engine of withRuns) {
    for (const result of answered(engine.run!.results)) {
      const key = result.topic || 'Other';
      const entry = topics.get(key) ?? { total: 0, visible: 0 };
      entry.total += 1;
      if (isVisible(result)) entry.visible += 1;
      topics.set(key, entry);
    }
  }
  const byTopic = [...topics.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([label, t]) => ({ label, value: t.total ? (t.visible / t.total) * 100 : 0, display: `${t.visible} / ${t.total}` }));

  const leaders = sourceLeaderboard(latest, 8);

  /* ── Insight ─────────────────────────────────────────────────────── */
  const gemini = withRuns[0].run!;
  const ok = answered(gemini.results);
  const visibleQs = ok.filter(isVisible);
  const rivals = leaders.filter((leader) => !leader.domain.endsWith(site)).slice(0, 3);
  const insight = (
    <aside className="ins" aria-label="AI insight">
      <div className="ins-h">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
        </svg>
        AI insight
        <span className={`pill ${age > STALE_DAYS ? 'amber' : 'gray'}`} style={{ marginLeft: 'auto' }}>
          {age > STALE_DAYS ? `${age} days old` : `Checked ${fmtShortDay(gemini.at)}`}
        </span>
      </div>
      <p>
        {withRuns[0].label} cited {ctx.name} in {gemini.summary.cited} of {ok.length} buyer questions and named it in{' '}
        {gemini.summary.mentioned}
        {gemini.summary.averagePosition != null ? `, at an average source position of ${gemini.summary.averagePosition}` : ''}.
      </p>
      <div className="ins-k">Questions where {ctx.name} appears</div>
      <ul className="ins-l">
        {(visibleQs.length ? visibleQs.slice(0, 4) : []).map((result) => (
          <li key={result.keyword}>
            <span className="dotg" />
            <span>{result.keyword}</span>
          </li>
        ))}
        {!visibleQs.length && (
          <li>
            <span className="dotr" />
            <span>None yet — the answers cite other sites.</span>
          </li>
        )}
      </ul>
      {rivals.length > 0 && (
        <>
          <div className="ins-k">Cited most instead</div>
          <ul className="ins-l">
            {rivals.map((rival) => (
              <li key={rival.domain}>
                <span className="dotr" />
                <span>
                  {rival.domain} — {rival.answers} answers
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="ins-a">
        <KzAskButton answer="aivis" />
        <Link className="btn sm" href="/ai-overview">
          Run a new check
        </Link>
      </div>
    </aside>
  );

  const summary = (
    <>
      <div className="kstrip">
        {kpis.map((metric) => (
          <KzKpi key={metric.key} metric={metric} compareShort="Prev. run" />
        ))}
        <div className="k">
          <div className="k-l">Last checked</div>
          <div className="k-v">
            <span className="k-n" style={{ fontSize: 20 }}>
              {fmtDay(latest.at)}
            </span>
          </div>
          <div className="k-f">
            <span className={age > STALE_DAYS ? 'bad' : undefined}>{age === 0 ? 'Today' : `${age} days ago`}</span>
          </div>
        </div>
      </div>

      <div className="split">
        <KzChipCard
          title="Visibility"
          sub={`Out of ${ok.length} buyer questions · ${fmtDay(gemini.at)}`}
          chips={['By platform', 'By topic', 'Sources cited']}
          panels={[
            <KzHBars key="p" rows={byPlatform} unit="questions" max={100} />,
            byTopic.length ? (
              <KzHBars key="t" rows={byTopic} unit="visible" max={100} />
            ) : (
              <p key="t" className="foot-note">
                These questions carry no topics.
              </p>
            ),
            <KzHBars
              key="s"
              color="#0F766E"
              rows={leaders.map((leader) => ({
                label: leader.domain.endsWith(site) ? `${leader.domain} (this site)` : leader.domain,
                value: leader.answers,
                display: String(leader.answers),
              }))}
              unit="answers"
            />,
          ]}
        />
        {insight}
      </div>
    </>
  );

  const questions = (
    <div className="grid" style={{ gap: 16 }}>
      {withRuns.map((engine) => {
        const rows: AiResultRow[] = engine.run!.results.map((result, i) => ({
          id: `${engine.id}-${i}`,
          prompt: result.keyword,
          topic: result.topic,
          cited: result.cited,
          position: result.position,
          mentioned: result.mentioned,
          sources: result.sources.map((source) => source.domain),
          error: result.error,
        }));
        return (
          <KzCard
            key={engine.id}
            title={`AI search query tracking · ${engine.label}`}
            sub={`${rows.length} questions${questionSet?.location ? ` · ${questionSet.location}` : ''} · checked ${fmtDay(engine.run!.at)}`}
          >
            <AiResultsTable rows={rows} promptLabel="Question" domain={site} />
          </KzCard>
        );
      })}
    </div>
  );

  const notes: DataNote[] = [
    ...engines.map((engine) => ({
      source: engine.label,
      text: engine.state === 'run' ? `Latest buyer-question run ${fmtDay(engine.run!.at)}.` : engine.reason,
    })),
    ...(age > STALE_DAYS ? [{ source: 'Freshness', text: `The latest check is ${age} days old; AI answers change week to week.` }] : []),
    ...(questionSet
      ? [
          {
            source: 'Questions',
            text: `${questionSet.questions.length} buyer questions written from ${ctx.name}'s website${questionSet.location ? ` for ${questionSet.location}` : ''}.${
              questionSet.business ? ` The site was read as: “${questionSet.business.replace(/\.\s*$/, '')}”.` : ''
            }`,
          },
        ]
      : []),
  ];

  return (
    <>
      {bar}
      <KzScreen
        title="AI SERP"
        subtitle={`Buyer questions answered by AI assistants${questionSet?.location ? ` · ${questionSet.location}` : ''}`}
        notes={notes}
        views={importedView ? ['Summary', 'Questions', 'Imported answers'] : ['Summary', 'Questions']}
        panels={importedView ? [summary, questions, importedView] : [summary, questions]}
      />
      <KzAnalystDrawer tab="AI SERP" query={query} />
    </>
  );
}
