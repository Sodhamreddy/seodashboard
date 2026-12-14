import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { KzAnalystDrawer } from '@/components/kleza/KzAnalyst';
import { KzCard, KzChange, KzKpi, KzNotConnected, KzHelp } from '@/components/kleza/KzBlocks';
import { KZ_COLORS, KzBarChart, KzHBars, KzLineChart } from '@/components/kleza/KzCharts';
import { KzClientBar } from '@/components/kleza/KzClientBar';
import { KzAskButton, KzChipCard, KzScreen, type DataNote } from '@/components/kleza/KzScreen';
import { clientPeriod, loadClientContext } from '@/lib/kleza/data';
import { cityRankingSummary, provenance, workbookChecks } from '@/lib/kleza/imported-metrics';
import { loadImported } from '@/lib/kleza/imports';
import type { Metric } from '@/lib/kleza/metrics';
import { periodQuery } from '@/lib/kleza/period';
import { ImportedRankings } from './ImportedRankings';
import { RankingsTable } from './RankingsTable';
import { CityLocations, SearchRankings } from './SearchRankings';
import { cityKeywords, loadCitySerp, cityHistory, cityPageOneMetric, citySeries } from '@/lib/kleza/city-serp';
import { serperConfigured } from '@/lib/free-serp';
import { byKeyword, byLocation, formatPos, loadRankings, shortDay, summarize, type RankRow, type Rankings } from './rankings';

export const metadata: Metadata = { title: 'Local Rankings · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

/** A position metric for KzKpi / KzChange: lower is better. */
function posMetric(key: string, label: string, source: string, value: number | null, prev: number | null, extra: Partial<Metric> = {}): Metric {
  return { key, label, source, status: 'live', value, prev, series: [prev, value], format: 'pos', better: 'down', ...extra };
}

/** "Detroit, MI “home care” 4 → 2", without the location when there is only one. */
function moveLine(row: RankRow, withLocation: boolean) {
  const where = withLocation ? `${row.location} ` : '';
  if (row.status === 'Lost') return `${where}“${row.keyword}” dropped out (was ${formatPos(row.previous)})`;
  return `${where}“${row.keyword}” ${formatPos(row.previous)} → ${formatPos(row.position)}`;
}

function notes(data: Rankings, tracked: number): DataNote[] {
  const out: DataNote[] = [];
  if (data.status !== 'live') {
    out.push({ source: 'Rankings', text: data.note });
    return out;
  }
  if (data.source === 'SERP Agent') {
    out.push({
      source: 'SERP Agent',
      text: `${data.runs} stored ${data.runs === 1 ? 'run' : 'runs'}; latest ${shortDay(data.at ?? '')}. Each run searches from one location, so a keyword's change compares it with the previous run for the same location and device — not by calendar month.`,
    });
    if (data.unchecked > 0) {
      out.push({
        source: 'Tracked keywords',
        text: `${data.unchecked} of ${tracked} keywords tracked in Settings have not been checked by any run yet. Run them from Rank Checks.`,
      });
    }
  } else {
    out.push({
      source: 'Search Console',
      text: 'Positions are Search Console averages over the last 28 days against the 28 days before — averaged across every searcher, so not exact ranks and not split by location. Not tied to the reporting month.',
    });
    out.push({
      source: 'SERP Agent',
      text:
        tracked > 0
          ? `${tracked} keywords are tracked in Settings but the SERP Agent has not reported a run yet. Once it does, this screen switches to its exact, per-location ranks.`
          : 'The SERP Agent has not reported for this client. Add tracked keywords (Location | Keyword) in Settings and run them from Rank Checks for exact, per-location ranks.',
    });
  }
  return out;
}

export default async function LocalRankingsPage({ searchParams }: { searchParams?: Search }) {
  const period = await clientPeriod(searchParams);
  const ctx = await loadClientContext();
  const tracked = ctx.client?.keywords ?? [];
  const [data, imported, citySerp, cityList] = await Promise.all([
    loadRankings(ctx.domain, tracked),
    loadImported(ctx.domain),
    loadCitySerp(ctx.domain),
    cityKeywords(ctx.domain),
  ]);
  // Google search positions of the city keywords, checked on demand through Serper, after the workbook's own scans.
  const history = cityHistory(citySerp, imported.serp);
  const searchView = cityList.keywords.length || citySerp.scans.length ? (
    <SearchRankings serp={history} keywords={cityList.keywords} from={cityList.from} domain={ctx.domain} ready={serperConfigured()} />
  ) : null;
  const query = `client=${encodeURIComponent(ctx.domain)}&${periodQuery(period)}`;
  const cityView = imported.serp ? <ImportedRankings view={imported} period={period} domain={ctx.domain} checks={history} /> : null;
  // The workbook's SERP tab, as the client was sent it, opens first when it has a scan for the month.
  const cityFirst = Boolean(imported.serp && cityRankingSummary(imported.serp, period));
  const cityNotes = imported.serp
    ? [
        { source: 'City keywords', text: `The imported workbook’s SERP tab (${provenance(imported.from.serp?.[''])}).` },
        ...workbookChecks(imported, 'serp', ''),
      ]
    : [];

  const bar = (
    <KzClientBar
      clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
      domain={ctx.domain}
      name={ctx.name}
      live={data.status === 'live' || Boolean(imported.serp)}
      month={period.month}
      compare={period.compare}
      options={period.options}
    />
  );

  if (data.status !== 'live') {
    return (
      <>
        {bar}
        <KzScreen
          title="Local Rankings"
          subtitle="Google positions for the keywords tracked for this client"
          notes={[...cityNotes, ...notes(data, tracked.length)]}
          views={cityView || searchView ? [...(cityView ? ['City keywords'] : []), ...(searchView ? ['Google search'] : []), 'Rank checks'] : undefined}
          panels={[
            ...(cityView ? [cityView] : []),
            ...(searchView ? [searchView] : []),
            <KzNotConnected key="none" title="No rankings yet" action={{ href: '/serp', label: 'Run a rank check' }}>
              {data.note}
            </KzNotConnected>,
          ]}
        />
        <KzAnalystDrawer tab="Local Rankings" query={query} />
      </>
    );
  }

  const isSerp = data.source === 'SERP Agent';
  const s = summarize(data.rows);
  const locations = byLocation(data.rows);
  const multiLocation = data.locations.length > 1;
  // Short, so the card's footer stays on one line; the subtitle says the 28 days.
  const prevShort = isSerp ? 'Prev. run' : 'Prev.';

  /* ── KPIs ────────────────────────────────────────────────────────── */
  const cities = citySeries(citySerp, imported.serp);
  const pageOne = cityPageOneMetric(cities);
  const trendPoints = data.trend.slice(-6);
  const average = posMetric('avg', 'Average position', data.source, s.average, s.prevAverage, {
    prevLabel: prevShort,
    series: trendPoints.length > 1 ? trendPoints.map((p) => p.average) : [s.prevAverage, s.average],
    seriesLabels: trendPoints.map((p) => p.label),
  });
  const count = (key: string, label: string, value: number, prev: number | null): Metric => ({
    key,
    label,
    source: data.source,
    status: 'live',
    value,
    prev,
    series: [prev, value],
    format: 'int',
    better: 'up',
    prevLabel: prevShort,
  });

  const kpis = (
    <div className="kstrip">
      <div className="k">
        <div className="k-l">
          Tracked keywords{' '}
          <KzHelp
            label="Tracked keywords"
            text={isSerp ? 'The keyword and city pairs checked on Google.' : 'Searches the website showed up for on Google in the last 28 days, as Google Search Console reports them (the busiest 100). “Ranking” means it had a position.'}
          />
        </div>
        <div className="k-v">
          <span className="k-n">{s.tracked.toLocaleString('en-US')}</span>
        </div>
        <div className="k-f">
          <span>
            {multiLocation ? `${data.locations.length} locations · ` : ''}
            {s.ranking} ranking
          </span>
        </div>
      </div>
      <KzKpi metric={count('top3', 'In the top 3', s.top3, s.prevTop3)} compareShort={prevShort} />
      <KzKpi metric={count('top10', 'In the top 10', s.top10, s.prevTop10)} compareShort={prevShort} />
      {/* The city searches on page 1 of Google, from the latest check; an average Search Console position (37.0) says little. */}
      {pageOne ? (
        <KzKpi metric={{ ...pageOne, prevLabel: pageOne.prevLabel?.replace(' (workbook)', '') }} compareShort={pageOne.prevLabel?.replace(' (workbook)', '') ?? 'Prev.'} />
      ) : isSerp ? <KzKpi metric={average} compareShort={prevShort} /> : null}
      <div className="k">
        <div className="k-l">
          Improved <KzHelp label="Improved" text="Keywords whose position got better (a smaller number, closer to 1) than the period before. “New” means it had no position before." />
        </div>
        <div className="k-v">
          <span className="k-n good">{s.improved}</span>
        </div>
        <div className="k-f">
          <span>
            {s.unchanged} unchanged · {s.added} new
          </span>
        </div>
      </div>
      <div className="k">
        <div className="k-l">
          Declined <KzHelp label="Declined" text="Keywords whose position got worse (a bigger number) than the period before. “Dropped out” means it had a position before and has none now." />
        </div>
        <div className="k-v">
          <span className="k-n bad">{s.declined}</span>
        </div>
        <div className="k-f">
          <span>{s.lost} dropped out</span>
        </div>
      </div>
    </div>
  );

  /* ── Chart chips ─────────────────────────────────────────────────── */
  const chips: string[] = [];
  const panels: ReactNode[] = [];

  chips.push('Trend');
  const plotted = data.trend.filter((p) => p.average != null);
  panels.push(
    plotted.length ? (
      <>
        <KzLineChart
          label={isSerp ? 'Average position by SERP run' : 'Average Search Console position by week'}
          invert
          labels={data.trend.map((p) => p.label)}
          series={[{ name: isSerp ? 'Average position by run day' : 'Average position by week', values: data.trend.map((p) => p.average) }]}
        />
        <p className="foot-note" style={{ margin: '8px 0 0' }}>
          Higher on the chart is better: it means closer to position 1.
          {plotted.length < 2 ? ' One run so far — the trend fills in with each run.' : ''}
          {!isSerp ? ' Each point is the average position of the week’s searches.' : ''}
        </p>
      </>
    ) : (
      <p className="foot-note">No ranking positions to plot yet.</p>
    ),
  );

  chips.push('Distribution');
  const showMissing = data.buckets.some((b) => b.missing > 0);
  panels.push(
    <>
      <KzBarChart
        keep="column"
        label="Keywords by position band"
        categories={data.buckets.map((b) => b.label)}
        series={[
          { name: 'Top 3', values: data.buckets.map((b) => b.top3), color: '#15803D' },
          { name: '4–10', values: data.buckets.map((b) => b.top10), color: '#D97706' },
          { name: '11+', values: data.buckets.map((b) => b.beyond), color: '#B91C1C' },
          ...(showMissing ? [{ name: 'Not found', values: data.buckets.map((b) => b.missing), color: '#94A3B8' }] : []),
        ]}
      />
      {!isSerp && (
        <p className="foot-note" style={{ margin: '8px 0 0' }}>
          The earlier window counts only the queries that also appeared then.
        </p>
      )}
    </>,
  );

  chips.push('By keyword');
  const keywords = byKeyword(data.rows);
  // Search Console rows arrive by impressions, so its first twelve are the busiest queries.
  const keywordBars = (isSerp ? [...keywords].sort((a, b) => (a.average ?? Infinity) - (b.average ?? Infinity)) : keywords).slice(0, 12);
  panels.push(
    <>
      <KzHBars
        rows={keywordBars.map((k) => ({
          label: k.keyword,
          value: k.average ?? 0,
          display:
            k.average == null
              ? 'Not ranking'
              : `${formatPos(k.average)}${k.prevAverage != null ? ` · was ${formatPos(k.prevAverage)}` : ''}`,
        }))}
      />
      <p className="foot-note" style={{ margin: '12px 0 0' }}>
        {isSerp
          ? `Average position across ${multiLocation ? 'locations' : 'runs'}, best first${keywords.length > 12 ? ` · top 12 of ${keywords.length}` : ''}. Shorter bar is better.`
          : `Top ${keywordBars.length} queries by impressions. Shorter bar is better.`}
      </p>
    </>,
  );

  if (multiLocation) {
    chips.push('Best & worst locations');
    const ranked = locations.filter((l) => l.average != null);
    const shown = ranked.length <= 10 ? ranked : [...ranked.slice(0, 5), ...ranked.slice(-5)];
    panels.push(
      <>
        <KzHBars
          color={KZ_COLORS[3]}
          rows={shown.map((l) => ({ label: l.location, value: l.average ?? 0, display: `${formatPos(l.average)} · ${l.top3}/${l.tracked} top 3` }))}
        />
        <p className="foot-note" style={{ margin: '12px 0 0' }}>
          Average position per location{ranked.length > 10 ? ', five best and five worst' : ''}. Shorter bar is better.
        </p>
      </>,
    );
  }

  /* ── Insight, from the rows themselves ───────────────────────────── */
  const gains = data.rows.filter((r) => (r.gain ?? 0) > 0).sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0));
  const drops = data.rows
    .filter((r) => (r.gain ?? 0) < 0 || r.status === 'Lost')
    .sort((a, b) => (a.status === 'Lost' ? -1 : 0) - (b.status === 'Lost' ? -1 : 0) || (a.gain ?? 0) - (b.gain ?? 0));
  const good = gains.slice(0, 3).map((r) => moveLine(r, multiLocation));
  if (multiLocation && locations[0]?.average != null) good.push(`${locations[0].location} is the strongest location (average ${formatPos(locations[0].average)})`);
  const watch = drops.slice(0, 3).map((r) => moveLine(r, multiLocation));

  const near = data.rows.filter((r) => r.position != null && r.position > 3 && r.position <= 10).length;
  const page2 = data.rows.filter((r) => r.position != null && r.position > 10 && r.position <= 20).length;
  const absent = data.rows.filter((r) => r.position == null).length;
  const actions: string[] = [];
  if (near) actions.push(`${near} ${near === 1 ? 'keyword is' : 'keywords are'} on page 1 at positions 4–10, the closest to the top 3`);
  if (page2) actions.push(`${page2} ${page2 === 1 ? 'keyword is' : 'keywords are'} on page 2 (positions 11–20): improving those pages can bring them to page 1`);
  if (absent) actions.push(`${absent} ${absent === 1 ? 'keyword is' : 'keywords are'} not ranking in the latest run — check the target pages`);
  if (!isSerp && searchView) actions.push('For each city’s exact position, open the Google search tab');

  const headline =
    s.prevAverage != null && s.average != null
      ? `${s.improved} ${s.improved === 1 ? 'keyword' : 'keywords'} moved up and ${s.declined} slipped ${isSerp ? 'since the previous run' : 'against the previous 28 days'}; ${s.top10} ${s.top10 === 1 ? 'is' : 'are'} on page 1 of Google${s.prevTop10 != null ? ` (${s.prevTop10} before)` : ''}.${pageOne ? ` In the ${cities?.rows.length ?? 0} city searches, the website is on page 1 for ${pageOne.value}.` : ''}`
      : `${s.ranking} of ${s.tracked} keywords rank, ${s.top3} in the top 3 and ${s.top10} in the top 10. Movement shows once a second run is in.`;

  const insight = (
    <aside className="ins" aria-label="Rankings in brief">
      <div className="ins-h">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
        </svg>
        Rankings in brief
        <span className="pill amber" style={{ marginLeft: 'auto' }}>
          Auto draft
        </span>
      </div>
      <p>{headline}</p>
      <div className="ins-k">Working well</div>
      <ul className="ins-l">
        {(good.length ? good : ['No keyword moved up']).map((line) => (
          <li key={line}>
            <span className={good.length ? 'dotg' : 'dotb'} />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <div className="ins-k">Watch</div>
      <ul className="ins-l">
        {(watch.length ? watch : ['No keyword slipped']).map((line) => (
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
              <li key={line}>
                <span className="dotb" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="ins-a">
        <KzAskButton answer="rankings" />
      </div>
    </aside>
  );

  const summary = (
    <>
      {kpis}
      <div className="split">
        <KzChipCard
          title="Rankings"
          sub={isSerp ? `${data.runs} SERP ${data.runs === 1 ? 'run' : 'runs'} · latest ${shortDay(data.at ?? '')} · lower position is better` : 'From Google Search Console: every search the website showed up for, last 28 days · 1 is the first result, lower is better'}
          chips={chips}
          panels={panels}
        />
        {insight}
      </div>
    </>
  );

  /* ── Keywords ────────────────────────────────────────────────────── */
  const keywordView = (
    <KzCard
      title="Keyword rankings"
      sub={isSerp ? `Latest run per location against the run before it` : 'Search Console · last 28 days against the 28 days before'}
      right={
        isSerp ? (
          <Link className="btn sm" href="/serp">
            Run a rank check
          </Link>
        ) : undefined
      }
    >
      {!isSerp && (
        <p className="lr-explain">
          <b>How to read it:</b> “Prev.” is the keyword’s average Google position in the 28 days before, and “Last 28 days” is its average now. Under each number is
          where that is on Google: 10 results a page, so <b>29.8</b> is about page 3, 10th. Lower is better, so ▲ green means it climbed. Clicks are visits from that
          search; impressions are how many times the website was shown for it. These are averages over every searcher, so they have decimals; the Google search tab
          has each city’s exact position.
        </p>
      )}
      <RankingsTable rows={data.rows} locations={data.locations} prevLabel={data.prevLabel} curLabel={data.curLabel} searchConsole={!isSerp} />
    </KzCard>
  );

  /* ── Locations ───────────────────────────────────────────────────── */
  const locationView = isSerp ? (
    <KzCard title="Location comparison" sub="Average position of each location's keywords, best first">
      <div className="tbl-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Location</th>
              <th className="num">Keywords</th>
              <th className="num">Ranking</th>
              <th className="num">Avg. position</th>
              <th className="num">Prev. avg.</th>
              <th className="num">Change</th>
              <th className="num">Top 3</th>
              <th className="num">Top 10</th>
              <th className="num">Up</th>
              <th className="num">Down</th>
            </tr>
          </thead>
          <tbody>
            {locations.map((l) => (
              <tr key={l.location}>
                <td>
                  <b>{l.location}</b>
                </td>
                <td className="num">{l.tracked}</td>
                <td className="num">{l.ranking}</td>
                <td className="num">{formatPos(l.average)}</td>
                <td className="num">{formatPos(l.prevAverage)}</td>
                <td className="num">
                  <KzChange metric={posMetric(l.location, l.location, data.source, l.average, l.prevAverage)} />
                </td>
                <td className="num">{l.top3}</td>
                <td className="num">{l.top10}</td>
                <td className="num">{l.improved}</td>
                <td className="num">{l.declined + l.lost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="foot-note" style={{ margin: '10px 0 0' }}>
        Averages cover ranking keywords only; ▲ on position means it climbed (a lower number).
      </p>
    </KzCard>
  ) : cityList.keywords.length || citySerp.scans.length ? (
    // Search Console has one average across every searcher; the Google search check has each city.
    <CityLocations serp={history} keywords={cityList.keywords} domain={ctx.domain} ready={serperConfigured()} />
  ) : null;

  return (
    <>
      {bar}
      <KzScreen
        title="Local Rankings"
        subtitle={
          isSerp
            ? `${s.tracked} keyword positions across ${data.locations.length} ${data.locations.length === 1 ? 'location' : 'locations'} · latest run ${shortDay(data.at ?? '')}`
            : `${s.tracked} Search Console queries · last 28 days`
        }
        notes={[...cityNotes, ...notes(data, tracked.length)]}
        views={[
          ...(cityView ? (cityFirst ? ['City keywords'] : []) : []),
          ...(searchView ? ['Google search'] : []),
          'Summary',
          'Keywords',
          ...(locationView ? ['Locations'] : []),
          ...(cityView && !cityFirst ? ['City keywords'] : []),
        ]}
        panels={[
          ...(cityView && cityFirst ? [cityView] : []),
          ...(searchView ? [searchView] : []),
          summary,
          keywordView,
          ...(locationView ? [locationView] : []),
          ...(cityView && !cityFirst ? [cityView] : []),
        ]}
      />
      <KzAnalystDrawer tab="Local Rankings" query={query} />
    </>
  );
}
