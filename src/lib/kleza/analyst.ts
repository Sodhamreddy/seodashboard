/**
 * The AI analyst's answers, computed from the client's real figures.
 *
 * On the canvas the analyst replied from answers prepared for one sample
 * client. Here every answer is derived from the same OverviewData the screens
 * show — so it can only ever say what the numbers say — and a topic with no
 * connected source gets a plain "not connected" reply instead of an invention.
 */
import type { OverviewData } from './data';
import { NOT_CONNECTED } from './data';
import { gbpGap, gbpMetrics, yelpMetrics } from './imported-metrics';
import { change, fmt, fmtPrev, isLive, movement, type Metric } from './metrics';
import { campaignMonth } from './sheets';

export type AnswerRow = { m: string; c: string; p: string; t: string; cls: string };

export type Answer = {
  q: string;
  summary: string;
  rows: AnswerRow[];
  /** `w` is the bar's width as a percentage of the longest, e.g. "68.8%". */
  bars: { l: string; v: string; w: string }[];
  barsTitle: string;
  wins: string[];
  concerns: string[];
  insights: string;
  recs: string[];
  source: string;
  /** No data to answer from; `summary` says why. Rendered as a plain reply. */
  none?: boolean;
};

export type AnalystPack = {
  client: string;
  /** The client's domain, so free questions go to the right client. */
  domain: string;
  /** Free questions go to an AI model (an Anthropic or Gemini key is set). */
  llm: boolean;
  month: string;
  curShort: string;
  prevShort: string;
  /** Suggested questions, in the order offered. */
  order: string[];
  answers: Record<string, Answer>;
  /** Typed-question routing: answer key → phrases that select it. */
  routes: [string, string[]][];
};

function row(metric: Metric): AnswerRow {
  const delta = change(metric);
  return {
    m: metric.label,
    c: fmt(metric),
    p: fmtPrev(metric),
    t: delta?.text ?? '—',
    cls: `chg ${delta?.tone ?? 'flat'}`,
  };
}

function bars(items: { label: string; value: number; display: string }[]) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return items.map((item) => ({
    l: item.label,
    v: item.display,
    w: `${((item.value / max) * 100).toFixed(1)}%`,
  }));
}

const blank = (q: string, source: string): Answer => ({
  q,
  summary: '',
  rows: [],
  bars: [],
  barsTitle: '',
  wins: [],
  concerns: [],
  insights: '',
  recs: [],
  source,
});

function notConnected(q: string, metric: Metric): Answer {
  return { ...blank(q, metric.source), none: true, summary: `${metric.note} Once it is, I can answer this from ${metric.source} data.` };
}

/** Recommendations that follow from the movements, not generic advice. */
function recommendations(data: OverviewData, byKey: Record<string, Metric>): string[] {
  const recs: string[] = [];
  const tone = (key: string) => (byKey[key] && isLive(byKey[key]) ? change(byKey[key])?.tone : undefined);

  if (tone('users') === 'bad') {
    const falling = data.channels
      .filter((c) => c.prev != null && c.cur < c.prev)
      .sort((a, b) => b.prev! - b.cur - (a.prev! - a.cur))[0];
    recs.push(
      falling
        ? `Find out why ${falling.channel} fell (${falling.prev!.toLocaleString('en-US')} → ${falling.cur.toLocaleString('en-US')} sessions) — it is the biggest drop.`
        : 'Check which landing pages lost visitors this month.',
    );
  }
  if (tone('organic') === 'bad') recs.push('Refresh the top organic landing pages and check Search Console for lost queries.');
  if (tone('position') === 'bad') recs.push('Review the keywords that dropped in the latest SERP run and update their pages.');
  if (tone('cpc') === 'bad') recs.push('CPC rose: review search terms and add negatives for low-intent queries.');
  if (tone('conversions') === 'bad') recs.push('Conversions fell: verify conversion tracking, then landing-page speed and forms.');
  if (tone('clicks') === 'good' && tone('conversions') !== 'bad') recs.push('Google Ads clicks grew without losing conversions — consider shifting budget to the best campaign.');
  if (data.ai.status === 'live' && data.ai.cited === 0) recs.push('AI assistants do not cite the site yet: add clear, quotable answers to the buyer questions on key pages.');
  if (data.ai.status !== 'live') recs.push('Run an AI visibility check so next month’s report includes AI search.');
  if (!data.adsSource) recs.push('Connect Google Ads for this client to report paid performance.');
  if (!data.gaSource) recs.push('Connect Google Analytics for this client — traffic is the base of the report.');
  return recs.slice(0, 5);
}

export function buildAnalyst(data: OverviewData): AnalystPack {
  const { period } = data;
  const byKey = Object.fromEntries(data.metrics.map((metric) => [metric.key, metric]));
  const live = data.metrics.filter(isLive);
  const M = period.month.label;
  const C = period.compare.label;
  const recs = recommendations(data, byKey);
  const answers: Record<string, Answer> = {};

  const headline = ['users', 'sessions', 'organic', 'clicks', 'conversions', 'spend', 'position']
    .map((key) => byKey[key])
    .filter((metric) => metric && isLive(metric));

  answers.summary = {
    ...blank(`Give me an overall ${M} performance summary.`, 'GA4, Google Ads, rankings'),
    summary: data.brief.text,
    rows: headline.map(row),
    wins: data.brief.good,
    concerns: data.brief.watch,
    recs,
  };

  answers.compare = {
    ...blank(`Compare ${M} with ${C}.`, 'GA4, Google Ads, rankings'),
    summary: live.length
      ? `${live.length} metrics are comparable between ${M} and ${C}.`
      : `There is nothing comparable between ${M} and ${C} yet.`,
    rows: live.map(row),
  };

  answers.wins = {
    ...blank('What were our biggest wins this month?', 'GA4, Google Ads, rankings'),
    summary: data.brief.good.length ? `The strongest gains in ${M} versus ${C}:` : `No metric improved on ${C}.`,
    wins: data.brief.good,
  };

  answers.concerns = {
    ...blank('What are our biggest concerns?', 'GA4, Google Ads, rankings'),
    summary: data.brief.watch.length ? `What moved the wrong way in ${M}:` : `Nothing moved the wrong way against ${C}.`,
    concerns: data.brief.watch,
  };

  answers.next = {
    ...blank('What should we do next month?', 'GA4, Google Ads, rankings'),
    summary: `Based on how ${M} compared with ${C}:`,
    recs,
  };

  // Traffic
  if (data.gaSource) {
    // A month from the workbook has no new users, pageviews or session length.
    const trafficRows = ['users', 'newUsers', 'sessions', 'pageviews', 'bounce', 'engagement', 'avgSession', 'organic', 'paid', 'direct', 'socialSessions']
      .map((key) => byKey[key])
      .filter((metric): metric is Metric => metric != null && isLive(metric));
    const gaLabel = data.gaSource === 'workbook' ? 'Google Analytics (workbook)' : data.traffic.provider;
    const users = byKey.users;
    answers.traffic = {
      ...blank('How did website traffic do?', gaLabel),
      summary: isLive(users)
        ? `Website users went ${movement(users)} (${change(users)?.text ?? 'no change'}) in ${M}.`
        : `Google Analytics has no users for ${M}.`,
      rows: trafficRows.map(row),
      barsTitle: `Sessions by channel · ${period.month.short}`,
      bars: bars(data.channels.slice(0, 6).map((c) => ({ label: c.channel, value: c.cur, display: c.cur.toLocaleString('en-US') }))),
    };
    const top = data.channels[0];
    answers.topchannel = {
      ...blank('Which channel brought the most visitors?', gaLabel),
      summary: top
        ? `${top.channel} brought the most sessions in ${M}: ${top.cur.toLocaleString('en-US')}${top.prev != null ? ` (vs ${top.prev.toLocaleString('en-US')} in ${C})` : ''}.`
        : `No channel data for ${M}.`,
      barsTitle: `Sessions by channel · ${period.month.short}`,
      bars: bars(data.channels.slice(0, 8).map((c) => ({ label: c.channel, value: c.cur, display: c.cur.toLocaleString('en-US') }))),
    };
  } else {
    answers.traffic = { ...blank('How did website traffic do?', 'GA4'), none: true, summary: `${data.traffic.note}` };
    answers.topchannel = { ...answers.traffic, q: 'Which channel brought the most visitors?' };
  }

  // Google Ads: the workbook's tab for a month it covers, else the live account.
  if (data.adsSource) {
    const adsLabel = data.adsSource === 'workbook' ? 'Google Ads (workbook)' : data.ads.provider;
    const adsRows = ['impressions', 'clicks', 'ctr', 'cpc', 'spend', 'conversions', 'cpa', 'adsCalls'].map((key) => byKey[key]).filter((m): m is Metric => m != null && isLive(m));
    const table = campaignMonth(data.ads, data.imported, period.month, data.adsSource);
    const lines = table?.campaigns ?? [];
    const campaigns = lines.filter((c) => (c.clicks ?? 0) > 0).sort((a, b) => (b.clicks ?? 0) - (a.clicks ?? 0)).slice(0, 6);
    const per = data.adsSource === 'workbook' ? 'average cost across campaigns' : 'per click';
    answers.ads = {
      ...blank('How did Google Ads perform?', adsLabel),
      summary: isLive(byKey.clicks)
        ? `Google Ads delivered ${fmt(byKey.clicks)} clicks in ${M} (${change(byKey.clicks)?.text ?? 'no change'})${isLive(byKey.cpc) ? ` at ${fmt(byKey.cpc)} ${per}` : ''}.`
        : `No Google Ads activity in ${M}.`,
      rows: adsRows.map(row),
      barsTitle: `Clicks by campaign · ${period.month.short}`,
      bars: bars(campaigns.map((c) => ({ label: c.name, value: c.clicks ?? 0, display: (c.clicks ?? 0).toLocaleString('en-US') }))),
    };
    answers.adspend = {
      ...blank('How much did we spend on Google Ads?', adsLabel),
      summary: isLive(byKey.spend) ? `Spend was ${fmt(byKey.spend)} in ${M}, against ${fmtPrev(byKey.spend)} in ${C}.` : `No spend recorded in ${M}.`,
      rows: ['spend', 'cpc', 'cpa', 'conversions'].map((key) => byKey[key]).filter((m): m is Metric => m != null && isLive(m)).map(row),
      barsTitle: `Spend by campaign · ${period.month.short}`,
      bars: bars(
        lines
          .filter((c) => (c.cost ?? 0) > 0)
          .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0))
          .slice(0, 6)
          .map((c) => ({ label: c.name, value: c.cost ?? 0, display: `$${(c.cost ?? 0).toFixed(2)}` })),
      ),
    };
  } else {
    answers.ads = { ...blank('How did Google Ads perform?', 'Google Ads'), none: true, summary: data.ads.note };
    answers.adspend = { ...answers.ads, q: 'How much did we spend on Google Ads?' };
  }

  // Rankings
  // City searches on page 1 of Google when the client has city keywords, else the average position.
  const pos = byKey.serpTop10 ?? byKey.position;
  if (pos && isLive(pos)) {
    const s = data.positions.summary;
    answers.rankings = {
      ...blank('How are our Google rankings?', pos.key === 'serpTop10' ? pos.source : data.positions.source),
      summary:
        pos.key === 'serpTop10'
          ? `The website is on page 1 of Google for ${fmt(pos)} of the city searches${pos.prev != null ? ` (${pos.prevLabel ?? 'before'}: ${fmtPrev(pos)})` : ''}.`
          : `Average Google position is ${fmt(pos)}${pos.prev != null ? ` (${pos.prevLabel?.toLowerCase() ?? 'before'}: ${fmtPrev(pos)})` : ''}, from the ${data.positions.source}.`,
      rows: [row(pos)],
      barsTitle: s ? 'Keywords in the latest run' : '',
      bars: s
        ? bars([
            { label: 'Improved', value: s.improved, display: String(s.improved) },
            { label: 'Declined', value: s.declined, display: String(s.declined) },
            { label: 'Top 3', value: s.top3, display: String(s.top3) },
            { label: 'Top 10', value: s.top10, display: String(s.top10) },
          ])
        : [],
      insights:
        data.positions.top3 != null ? `${data.positions.top3} keywords rank in the top 3 and ${data.positions.top10} in the top 10.` : '',
    };
  } else {
    answers.rankings = { ...blank('How are our Google rankings?', 'SERP Agent'), none: true, summary: data.positions.note };
  }

  // AI visibility
  if (data.ai.status === 'live') {
    answers.aivis = {
      ...blank('Are AI assistants recommending us?', 'Gemini with Google Search'),
      summary: `In the latest Gemini check, the site was cited in ${data.ai.cited} of ${data.ai.checked} answers and named in ${data.ai.mentioned}.`,
      bars: bars([
        { label: 'Cited as a source', value: data.ai.cited, display: String(data.ai.cited) },
        { label: 'Named in the answer', value: data.ai.mentioned, display: String(data.ai.mentioned) },
        { label: 'Answers checked', value: data.ai.checked, display: String(data.ai.checked) },
      ]),
      barsTitle: 'Latest Gemini check',
    };
  } else {
    answers.aivis = { ...blank('Are AI assistants recommending us?', 'Gemini'), none: true, summary: data.ai.note };
  }

  // Yelp and Business Profile: the imported monthly workbook, when it has this month.
  const yelpRows = Object.values(yelpMetrics(data.imported, period)).filter(isLive);
  if (yelpRows.length) {
    const leads = yelpMetrics(data.imported, period).leads;
    answers.yelp = {
      ...blank('How did Yelp do?', 'Yelp Ads (imported)'),
      summary: isLive(leads)
        ? `Yelp ads brought ${fmt(leads)} leads in ${M} (${change(leads)?.text ?? 'no change'} on ${C}).`
        : `Yelp figures for ${M}.`,
      rows: yelpRows.map(row),
    };
  } else {
    const leads = yelpMetrics(data.imported, period).leads;
    answers.yelp = notConnected('How did Yelp do?', Object.keys(data.imported.yelp).length ? leads : NOT_CONNECTED.yelp);
  }
  const socialRows = ['socialEng', 'socialViews', 'igReach', 'fbNewFollows', 'socialVisits'].map((key) => byKey[key]).filter((m) => m && isLive(m));
  if (data.social.status === 'live' && socialRows.length) {
    const month = data.social.byKey[period.month.key];
    const top = (month?.posts ?? []).slice(0, 5);
    answers.social = {
      ...blank('How did social media do?', 'Facebook + Instagram'),
      summary: isLive(byKey.socialEng)
        ? `Facebook and Instagram drew ${fmt(byKey.socialEng)} engagements in ${M} (${change(byKey.socialEng)?.text ?? 'no change'} on ${C}).`
        : `Social figures for ${M}.`,
      rows: socialRows.map(row),
      barsTitle: top.length ? `Top posts · ${period.month.short}` : '',
      bars: bars(top.map((p) => ({ label: `${p.platform} ${p.date.slice(5)} ${p.text.slice(0, 28) || p.type}`, value: p.engagement, display: String(p.engagement) }))),
    };
  } else {
    answers.social = notConnected('How did social media do?', { ...NOT_CONNECTED.social, note: data.social.note });
  }
  const g = gbpMetrics(data.imported, period);
  const gbpRows = [g.calls, g.visits, g.directions, g.views, g.actions].filter(isLive);
  if (gbpRows.length) {
    answers.gmb = {
      ...blank('How did our Google Business Profile do?', data.imported.from.gbp?.[period.month.key]?.live ? 'Business Profile (Google)' : 'Business Profile (imported)'),
      summary: isLive(g.calls)
        ? `The listing drew ${fmt(g.calls)} phone calls${isLive(g.visits) ? ` and ${fmt(g.visits)} website visits` : ''} in ${M}.`
        : `Business Profile figures for ${M}.`,
      rows: gbpRows.map(row),
    };
  } else {
    answers.gmb = notConnected(
      'How did our Google Business Profile do?',
      Object.keys(data.imported.gbp).length ? g.calls : { ...NOT_CONNECTED.gbp, note: gbpGap(data.imported, period.month) },
    );
  }

  return {
    client: data.ctx.name,
    domain: data.ctx.domain,
    // Free questions go to Claude, or to Gemini when only a Gemini key is set.
    llm: Boolean(
      process.env.ANTHROPIC_API_KEY?.trim() ||
        process.env.ANTHROPIC_AUTH_TOKEN?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_API_KEY?.trim(),
    ),
    month: M,
    curShort: period.month.short,
    prevShort: period.compare.short,
    order: ['summary', 'compare', 'wins', 'concerns', 'next', 'traffic', 'topchannel', 'ads', 'adspend', 'rankings', 'aivis', ...(data.social.status === 'live' ? ['social'] : [])],
    answers,
    routes: [
      ['compare', ['compare', ' vs ', 'versus', 'last month']],
      ['wins', ['win', 'went well', 'improved']],
      ['concerns', ['concern', 'worr', 'declin', 'went wrong', 'problem']],
      ['next', ['next', 'recommend', 'should we', 'plan']],
      ['adspend', ['spend', 'how much', 'budget', 'cost']],
      ['ads', ['google ads', 'campaign', 'cpc', ' ads', 'ppc', 'paid']],
      ['topchannel', ['channel', 'source', 'where do']],
      ['traffic', ['traffic', 'visitor', 'users', 'session', 'analytics', 'organic', 'website']],
      ['rankings', ['rank', 'position', 'serp', 'keyword', 'seo']],
      ['aivis', ['ai ', 'chatgpt', 'gemini', 'perplexity', 'assistant', 'llm']],
      ['yelp', ['yelp', 'lead']],
      ['social', ['social', 'facebook', 'instagram', 'linkedin']],
      ['gmb', ['business profile', 'gbp', 'gmb', 'google maps', 'calls']],
      ['summary', ['summary', 'overall', 'how did we do', 'overview', 'report']],
    ],
  };
}
