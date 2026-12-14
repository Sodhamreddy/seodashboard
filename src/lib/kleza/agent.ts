/**
 * The AI analyst for free questions — "this year against last year", "which
 * campaign wasted money in March", "why did traffic drop" — answered by Claude
 * querying the client's real data with tools, then replying in a fixed shape
 * the chat renders: a summary, insight bullets, and optionally a table and a
 * chart.
 *
 * The loop runs in this app (the SDK's tool runner over the Messages API).
 * Every number comes from a tool call against the same providers the screens
 * use — GA4, Google Ads, Search Console / SERP Agent, stored AI checks — and
 * the tools read through the disk cache, so repeat questions are quick.
 *
 * Needs ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN). Server-only.
 */
import { cityRankingGroups, cityRankingSummary } from './imported-metrics';
import { loadImported } from './imports';
import { aiSerpStale } from './workbook';
import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { sourceLeaderboard } from '@/lib/ai-visibility';
import { getAdsMonthly } from '@/lib/providers/ads';
import { getGa4Monthly, ga4FailureReason, isGa4Failure } from '@/lib/providers/ga4';
import { getKeywordReport } from '@/lib/providers/keywords';
import { diskCached, monthTtl } from './cache';
import { loadAds, loadAi, loadPositions, loadSocial, loadTraffic, type ClientContext } from './data';
import { lastFullMonth, monthOf } from './period';

const MODEL = 'claude-opus-5-5';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function claudeReady() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
}

export type AgentChart = {
  type: 'line' | 'bar';
  title: string;
  labels: string[];
  series: { name: string; values: (number | null)[] }[];
};

export type AgentAnswer = {
  summary: string;
  insights: string[];
  table: { columns: string[]; rows: string[][] } | null;
  chart: AgentChart | null;
  followups: string[];
};

export type AgentResult = {
  /** Which model answered, for the chat's source line. */
  engine: 'Claude' | 'Gemini';
  answer: AgentAnswer;
  /** What was queried, so the chat can say where the numbers came from. */
  queries: { tool: string; input: Record<string, unknown> }[];
};

export type AgentTurn = { role: 'user' | 'assistant'; content: string };

/** The answer's shape, enforced by structured outputs. */
const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'insights', 'table', 'chart', 'followups'],
  properties: {
    summary: { type: 'string', description: '2–4 plain sentences for a business owner.' },
    insights: { type: 'array', items: { type: 'string' }, description: '2–5 bullets, each with concrete numbers.' },
    table: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['columns', 'rows'],
          properties: {
            columns: { type: 'array', items: { type: 'string' } },
            rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          },
        },
      ],
    },
    chart: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'title', 'labels', 'series'],
          properties: {
            type: { type: 'string', enum: ['line', 'bar'] },
            title: { type: 'string' },
            labels: { type: 'array', items: { type: 'string' } },
            series: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'values'],
                properties: {
                  name: { type: 'string' },
                  values: { type: 'array', items: { anyOf: [{ type: 'number' }, { type: 'null' }] } },
                },
              },
            },
          },
        },
      ],
    },
    followups: { type: 'array', items: { type: 'string' }, description: '2–3 short next questions.' },
  },
} as const;

/** First and last day covered by a month range; the current month is month-to-date. */
function rangeDates(fromMonth: string, toMonth: string) {
  const today = new Date().toISOString().slice(0, 10);
  const end = monthOf(toMonth).to;
  return { from: monthOf(fromMonth).from, to: end > today ? today : end };
}

function monthsBetween(fromMonth: string, toMonth: string) {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/* ── Totals the tools compute, so no model does the arithmetic ─────────── */

type Ga4Row = Exclude<Awaited<ReturnType<typeof getGa4Monthly>>, { kind: string }>[number];
type AdsRow = { month: string; impressions: number; clicks: number; spend: number; conversions: number };

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/** Sums of additive metrics (and rates derived from them) over a set of rows. */
function totalsOf(ga4: Ga4Row[], ads: AdsRow[]) {
  const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const sessions = sum(ga4, (r) => r.sessions);
  const channels: Record<string, number> = {};
  for (const row of ga4) for (const [name, value] of Object.entries(row.channels)) channels[name] = (channels[name] ?? 0) + value;
  const clicks = sum(ads, (r) => r.clicks);
  const impressions = sum(ads, (r) => r.impressions);
  const spend = sum(ads, (r) => r.spend);
  const conversions = sum(ads, (r) => r.conversions);
  return {
    months: ga4.length ? ga4.map((r) => r.month) : ads.map((r) => r.month),
    ga4: ga4.length
      ? {
          users_summed_monthly: sum(ga4, (r) => r.users),
          new_users: sum(ga4, (r) => r.newUsers),
          sessions,
          pageviews: sum(ga4, (r) => r.pageviews),
          bounce_rate_pct: sessions ? round(sum(ga4, (r) => r.bounceRate * r.sessions) / sessions, 1) : null,
          avg_session_seconds: sessions ? Math.round(sum(ga4, (r) => r.avgSessionSeconds * r.sessions) / sessions) : null,
          sessions_by_channel: channels,
        }
      : null,
    google_ads: ads.length
      ? {
          impressions,
          clicks,
          spend: round(spend),
          conversions: round(conversions),
          ctr_pct: impressions ? round((clicks / impressions) * 100) : null,
          cpc: clicks ? round(spend / clicks) : null,
          cost_per_conversion: conversions ? round(spend / conversions) : null,
        }
      : null,
  };
}

/** Totals per calendar year, over the months of each year inside the range. */
function yearTotals(ga4: Ga4Row[] | null, ads: AdsRow[] | null, onlyMonths: Set<string> | null) {
  const years = new Set([...(ga4 ?? []), ...(ads ?? [])].map((r) => r.month.slice(0, 4)));
  const keep = (month: string, year: string) => month.startsWith(year) && (!onlyMonths || onlyMonths.has(month.slice(5)));
  return Object.fromEntries(
    [...years].sort().map((year) => [
      year,
      totalsOf((ga4 ?? []).filter((r) => keep(r.month, year)), (ads ?? []).filter((r) => keep(r.month, year))),
    ]),
  );
}

/**
 * Each year limited to the months of the year that every year in the range
 * has — Jan–Nov against Jan–Nov — which is what "this year vs last year" means.
 */
function likeForLike(ga4: Ga4Row[] | null, ads: AdsRow[] | null) {
  const rows = [...(ga4 ?? []), ...(ads ?? [])];
  const years = [...new Set(rows.map((r) => r.month.slice(0, 4)))];
  if (years.length < 2) return null;
  const monthsOf = (year: string) => new Set(rows.filter((r) => r.month.startsWith(year)).map((r) => r.month.slice(5)));
  const shared = [...monthsOf(years[0])].filter((m) => years.every((year) => monthsOf(year).has(m)));
  if (!shared.length) return null;
  const byYear = yearTotals(ga4, ads, new Set(shared));
  // % change between the two most recent years, for the headline metrics.
  const [prevYear, lastYear] = years.sort().slice(-2);
  const a = byYear[prevYear];
  const b = byYear[lastYear];
  const pct = (x: number | null | undefined, y: number | null | undefined) =>
    x != null && y != null && x !== 0 ? round(((y - x) / x) * 100, 1) : null;
  const change_pct = {
    users_summed_monthly: pct(a.ga4?.users_summed_monthly, b.ga4?.users_summed_monthly),
    sessions: pct(a.ga4?.sessions, b.ga4?.sessions),
    new_users: pct(a.ga4?.new_users, b.ga4?.new_users),
    pageviews: pct(a.ga4?.pageviews, b.ga4?.pageviews),
    organic_search_sessions: pct(a.ga4?.sessions_by_channel['Organic Search'], b.ga4?.sessions_by_channel['Organic Search']),
    ads_clicks: pct(a.google_ads?.clicks, b.google_ads?.clicks),
    ads_spend: pct(a.google_ads?.spend, b.google_ads?.spend),
    ads_conversions: pct(a.google_ads?.conversions, b.google_ads?.conversions),
    ads_cost_per_conversion: pct(a.google_ads?.cost_per_conversion, b.google_ads?.cost_per_conversion),
  };
  return { months_of_year: shared.sort(), by_year: byYear, [`change_pct_${prevYear}_to_${lastYear}`]: change_pct };
}

/**
 * The analyst's data tools, shared by the Claude and Gemini engines: each has
 * a name, a description, a JSON-schema input and a `run` that returns JSON.
 */
export function analystTools(ctx: ClientContext, log: AgentResult['queries']) {
  const domain = ctx.domain;
  const record = (tool: string, input: Record<string, unknown>) => log.push({ tool, input });

  const getMonthlyMetrics = betaTool({
    name: 'get_monthly_metrics',
    description:
      'Website (GA4) and Google Ads totals for every month in a range, for this client. Use it for any trend or period comparison: this year vs last year, quarter vs quarter, month vs month. Returns one value per month for: users, newUsers, sessions, pageviews, bounceRate (%), avgSessionSeconds, sessions by channel, and Ads impressions, clicks, spend, conversions. A month in progress is month-to-date. Ranges up to 36 months.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['from_month', 'to_month'],
      properties: {
        from_month: { type: 'string', description: 'First month, YYYY-MM.' },
        to_month: { type: 'string', description: 'Last month, YYYY-MM.' },
      },
    },
    run: async ({ from_month, to_month }) => {
      record('get_monthly_metrics', { from_month, to_month });
      if (!MONTH.test(from_month) || !MONTH.test(to_month) || from_month > to_month) {
        return JSON.stringify({ error: 'Months must be YYYY-MM with from_month <= to_month.' });
      }
      if (monthsBetween(from_month, to_month) > 36) return JSON.stringify({ error: 'At most 36 months per call.' });
      const { from, to } = rangeDates(from_month, to_month);
      const ttl = monthTtl(to_month > lastFullMonth() ? lastFullMonth() : to_month);
      const [ga4, ads] = await Promise.all([
        diskCached(`ga4m:${domain}:${from}:${to}`, ttl, () => getGa4Monthly(domain, from, to), (r) => !isGa4Failure(r)),
        diskCached(`adsm:${domain}:${from}:${to}`, ttl, () => getAdsMonthly(domain, from, to), (r) => r.ok),
      ]);
      const ga4Rows = isGa4Failure(ga4) ? null : ga4;
      const adsRows = ads.ok ? ads.rows : null;
      return JSON.stringify({
        range: { from, to },
        // Computed here, not left to the model: a model adding up eleven
        // months got the year's sessions wrong by ~1,500 in testing.
        totals_by_year: yearTotals(ga4Rows, adsRows, null),
        like_for_like: likeForLike(ga4Rows, adsRows),
        ga4_by_month: ga4Rows ?? { not_connected: isGa4Failure(ga4) ? ga4FailureReason(ga4) : '' },
        google_ads_by_month: adsRows ?? { not_connected: ads.ok ? '' : ads.note },
      });
    },
  });

  const getMonthDetail = betaTool({
    name: 'get_month_detail',
    description:
      'Breakdown of one month for this client: website channels (sessions by channel), top landing pages, Google Ads campaigns (spend, clicks, CTR, CPC, conversions), Ads search terms, or Ads devices.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['month', 'detail'],
      properties: {
        month: { type: 'string', description: 'YYYY-MM.' },
        detail: { type: 'string', enum: ['channels', 'landing_pages', 'campaigns', 'search_terms', 'devices'] },
      },
    },
    run: async ({ month, detail }) => {
      record('get_month_detail', { month, detail });
      if (!MONTH.test(month)) return JSON.stringify({ error: 'month must be YYYY-MM.' });
      const m = monthOf(month);
      if (detail === 'channels' || detail === 'landing_pages') {
        const traffic = await loadTraffic(domain, [m]);
        const report = traffic.byKey[month];
        if (!report) return JSON.stringify({ not_connected: traffic.note || `No GA4 data for ${m.label}.` });
        return JSON.stringify(detail === 'channels' ? report.channels : report.pages.slice(0, 15));
      }
      const ads = await loadAds(domain, [m]);
      const report = ads.byKey[month];
      if (!report) return JSON.stringify({ not_connected: ads.note || `No Google Ads data for ${m.label}.` });
      if (detail === 'campaigns') {
        return JSON.stringify(
          report.campaigns.map((c) => ({
            name: c.name,
            type: c.channel,
            status: c.status,
            spend: c.spend,
            clicks: c.clicks,
            impressions: c.impressions,
            ctr: c.ctr,
            cpc: c.cpc,
            conversions: c.conversions,
          })),
        );
      }
      return JSON.stringify(detail === 'search_terms' ? report.searchTerms.slice(0, 25) : report.devices);
    },
  });

  const getRankings = betaTool({
    name: 'get_rankings',
    description:
      "This client's Google rankings: average position, top-3 / top-10 counts and keyword rows with current and previous position (SERP Agent runs, else Search Console's last 28 days vs the 28 before). Lower position is better.",
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    run: async () => {
      record('get_rankings', {});
      const positions = await loadPositions(domain);
      if (positions.status !== 'live') return JSON.stringify({ not_connected: positions.note });
      if (positions.source === 'SERP Agent') {
        return JSON.stringify({
          source: 'SERP Agent',
          latest_run: positions.at,
          summary: positions.summary,
          keywords: positions.rows.slice(0, 40).map((r) => ({ keyword: r.keyword, position: r.position, previous: r.before })),
        });
      }
      const report = await getKeywordReport(domain).catch(() => null);
      return JSON.stringify({
        source: 'Search Console',
        average_position: positions.value,
        previous_average: positions.prev,
        top3: positions.top3,
        top10: positions.top10,
        keywords: (report?.keywords ?? [])
          .slice()
          .sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0))
          .slice(0, 40)
          .map((k) => ({ keyword: k.keyword, position: k.position, previous: k.previousPosition, clicks: k.clicks, impressions: k.impressions })),
      });
    },
  });

  const getAiVisibility = betaTool({
    name: 'get_ai_visibility',
    description:
      'Whether AI assistants (Gemini, grounded in Google Search) cite or name this client when buyers ask about its services: latest check per question, and which other sites they cite instead.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    run: async () => {
      record('get_ai_visibility', {});
      const ai = await loadAi(domain);
      if (ai.status !== 'live') return JSON.stringify({ not_connected: ai.note });
      const run = ai.store.questions?.gemini ?? ai.store.gemini;
      return JSON.stringify({
        checked_at: ai.at,
        summary: run?.summary,
        results: (run?.results ?? []).map((r) => ({ prompt: r.keyword, cited: r.cited, position: r.position, named: r.mentioned })),
        cited_instead: sourceLeaderboard(run, 8),
      });
    },
  });

  const getSocialMetrics = betaTool({
    name: 'get_social_metrics',
    description:
      "This client's Facebook Page and Instagram Business figures per month: Facebook post engagements, views, page visits, reactions, video views, new follows, followers; Instagram reach, views, accounts engaged, interactions, likes, comments, shares, saves, profile views; and the month's top posts. Up to 12 months per call.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['from_month', 'to_month'],
      properties: {
        from_month: { type: 'string', description: 'First month, YYYY-MM.' },
        to_month: { type: 'string', description: 'Last month, YYYY-MM.' },
      },
    },
    run: async ({ from_month, to_month }) => {
      record('get_social_metrics', { from_month, to_month });
      if (!MONTH.test(from_month) || !MONTH.test(to_month) || from_month > to_month) {
        return JSON.stringify({ error: 'Months must be YYYY-MM with from_month <= to_month.' });
      }
      if (monthsBetween(from_month, to_month) > 12) return JSON.stringify({ error: 'At most 12 months per call.' });
      const months = Array.from({ length: monthsBetween(from_month, to_month) }, (_, i) => {
        const [y, m] = from_month.split('-').map(Number);
        const date = new Date(Date.UTC(y, m - 1 + i, 1));
        return monthOf(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
      });
      const social = await loadSocial(domain, months);
      if (social.status !== 'live') return JSON.stringify({ not_connected: social.note });
      return JSON.stringify({
        page: social.page?.name,
        instagram: social.page?.instagram?.username ?? null,
        months: months.map((m) => {
          const r = social.byKey[m.key];
          return r ? { month: m.key, facebook: r.facebook, instagram: r.instagram, top_posts: r.posts.slice(0, 5) } : { month: m.key, no_data: true };
        }),
      });
    },
  });

  const getImportedWorkbook = betaTool({
    name: 'get_imported_workbook',
    description:
      "Figures from this client's imported monthly Excel workbook (the agency's own report), per month, with Yelp Ads and Business Profile months entered by hand on Data Import where there are any, and Google's own Business Profile figures for months with nothing saved: Google Business Profile (GMB) phone calls and website visits per location (plus direction requests and profile views where the figures are Google's); Yelp Ads impressions, clicks, CPC, spend, leads, calls and average call length (from Yelp's call log); social media for every platform in the workbook — Facebook, Instagram, X (Twitter), LinkedIn, TikTok, YouTube — with followers, posts, reach or impressions, engagements, engagement rate, top posts by category, and boosted posts; city-by-city local keyword positions from dated SERP scans (plain Google positions, lower is better); and AI assistant answers (ChatGPT, Perplexity, Gemini) with their check date. Use it for any Yelp, GMB / Business Profile, X, LinkedIn, TikTok, YouTube or city-ranking question. Up to 12 months per call.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['from_month', 'to_month'],
      properties: {
        from_month: { type: 'string', description: 'First month, YYYY-MM.' },
        to_month: { type: 'string', description: 'Last month, YYYY-MM.' },
      },
    },
    run: async ({ from_month, to_month }) => {
      record('get_imported_workbook', { from_month, to_month });
      if (!MONTH.test(from_month) || !MONTH.test(to_month) || from_month > to_month) {
        return JSON.stringify({ error: 'Months must be YYYY-MM with from_month <= to_month.' });
      }
      if (monthsBetween(from_month, to_month) > 12) return JSON.stringify({ error: 'At most 12 months per call.' });
      const view = await loadImported(domain, { liveGbp: true });
      if (!view.months.length && !Object.keys(view.gbp).length && !view.serp && !view.aiSerp) {
        return JSON.stringify({ not_imported: 'No monthly workbook has been imported for this client (Data Import).' });
      }
      const keys = Array.from({ length: monthsBetween(from_month, to_month) }, (_, i) => {
        const [y, m] = from_month.split('-').map(Number);
        const date = new Date(Date.UTC(y, m - 1 + i, 1));
        return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      });
      const serpSummary = view.serp
        ? (() => {
            const s = cityRankingSummary(view.serp, { month: monthOf(to_month) });
            if (!s) return { note: `No scan on or before ${to_month}.` };
            const groups = cityRankingGroups(view.serp, s.latest, s.prev);
            return {
              scan: view.serp.scans[s.latest],
              previous_scan: s.prev >= 0 ? view.serp.scans[s.prev] : null,
              keywords_tracked: s.tracked,
              locations: s.locations,
              improved: s.improved,
              declined: s.declined,
              unchanged: s.unchanged,
              average_position: s.average,
              previous_average_position: s.prevAverage,
              by_keyword: groups.keywords,
              by_city_best_first: groups.cities,
              notation: 'Plain Google positions: 1 is the first result, 10 results a page, so 13 is page 2, 3rd. The sheet writes them page.place (1.3 = position 3) and they are converted on loading. Lower is better; averages are over the keywords found.',
            };
          })()
        : null;
      return JSON.stringify({
        imported_months: view.months,
        business_profile_google: view.gbpLive?.state === 'live' ? `connected, ${view.gbpLive.listings} listing(s)` : (view.gbpLive?.reason ?? null),
        latest_upload: view.latest ? { file: view.latest.file, uploaded: view.latest.uploadedAt.slice(0, 10) } : null,
        months: keys.map((key) => {
          const social = view.social[key];
          return {
            month: key,
            business_profile: view.gbp[key]?.locations ?? null,
            business_profile_source: view.from.gbp?.[key]
              ? view.from.gbp[key].live
                ? 'Google Business Profile (live)'
                : view.from.gbp[key].entered
                  ? 'entered on Data Import'
                  : 'workbook'
              : null,
            yelp: view.yelp[key] ?? null,
            yelp_calls_logged: view.yelpCalls[key]?.length ?? null,
            social: social
              ? {
                  platforms: social.platforms.map((p) => ({
                    platform: p.platform,
                    followers: p.followers,
                    posts: p.posts.length,
                    [p.measure]: p.reach,
                    engagements: p.engagements,
                    engagement_rate_pct: p.rate,
                    top_posts: [...p.posts].sort((a, b) => (b.engagements ?? 0) - (a.engagements ?? 0)).slice(0, 3),
                  })),
                  boosted_posts: social.boosted,
                  facebook_ads: social.fbAds,
                }
              : null,
          };
        }),
        city_rankings: serpSummary,
        ai_answers: view.aiSerp
          ? { checked: view.aiSerp.date, stale: aiSerpStale(view.aiSerp, to_month), questions: view.aiSerp.rows.length, rows: view.aiSerp.rows.slice(0, 40) }
          : null,
      });
    },
  });

  return [getMonthlyMetrics, getMonthDetail, getRankings, getAiVisibility, getSocialMetrics, getImportedWorkbook];
}

export function analystSystemPrompt(ctx: ClientContext) {
  const today = new Date().toISOString().slice(0, 10);
  const latest = monthOf(lastFullMonth());
  return `You are the AI marketing analyst in Kleza Reports, an agency's client-reporting dashboard. You answer questions about one client: ${ctx.name} (${ctx.domain}).

Today is ${today}. The latest complete month is ${latest.label} (${latest.key}); the current month is still in progress.

Get every figure from the tools. Never estimate or invent a number; if a source says it is not connected, say so plainly. Totals, like-for-like comparisons and rates are already computed in the tool results (totals_by_year, like_for_like) — quote those and never add up monthly values yourself. "users_summed_monthly" is the sum of each month's users, not unique people; call it "monthly users added up" if you use it. For "this year vs last year", compare the same months: January to the latest complete month this year against the same months last year (one get_monthly_metrics call can cover both years), and give totals plus the month-by-month pattern. Call several tools when the question needs them.

Write for a business owner, not an analyst. The summary is 2–4 sentences. Insights are 2–5 short bullets, each with the concrete numbers and the change. Add a table when you compare several metrics or periods (formatted values as strings, first column the label). Add a chart when a trend over months or a comparison helps: a line chart for months on the x-axis (labels like "Jan"), a bar chart for categories; values are plain numbers. Leave table or chart null when they would not help. Followups are 2–3 short questions the user might ask next. Reply in the language of the question.`;
}

/** Answers one question about one client, with the conversation so far. */
export async function askAnalystAgent(ctx: ClientContext, question: string, history: AgentTurn[]): Promise<AgentResult> {
  const client = new Anthropic();
  const queries: AgentResult['queries'] = [];
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...history.slice(-8).map((turn) => ({ role: turn.role, content: turn.content })),
    { role: 'user', content: question },
  ];

  const final = await client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 16000,
    system: analystSystemPrompt(ctx),
    tools: analystTools(ctx, queries),
    messages,
    // A chat reply: low effort keeps it quick; the tools carry the analysis.
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA as unknown as Record<string, unknown> } },
    // On a policy decline the API retries on a fallback model in the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    max_iterations: 10,
  });

  if (final.stop_reason === 'refusal') {
    throw new Error('The model declined to answer that question.');
  }
  const text = final.content
    .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
  let answer: AgentAnswer;
  try {
    answer = JSON.parse(text) as AgentAnswer;
  } catch {
    answer = { summary: text || 'No answer came back.', insights: [], table: null, chart: null, followups: [] };
  }
  return { engine: 'Claude', answer, queries };
}
