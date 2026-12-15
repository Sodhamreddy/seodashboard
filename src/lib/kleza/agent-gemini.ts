/**
 * The AI analyst on Gemini — the same tools, prompt and answer shape as the
 * Claude engine (agent.ts), for installs that have a Gemini key
 * (GEMINI_API_KEY or GOOGLE_API_KEY) and no Anthropic key.
 *
 * Two phases, because Gemini does not combine function calling with JSON
 * output: (1) a function-calling loop where Gemini queries the client's data
 * and drafts its analysis; (2) one call in JSON mode that turns the gathered
 * figures and the draft into the answer the chat renders.
 *
 * Server-only. Model: GEMINI_MODEL, default gemini-2.5-flash.
 */
import { engineKey, geminiModel } from '@/lib/providers/aiVisibility';
import { analystSystemPrompt, analystTools, type AgentAnswer, type AgentResult, type AgentTurn } from './agent';
import type { ClientContext } from './data';

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';

export const geminiReady = () => engineKey('gemini').length > 0;

type Part = {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  thoughtSignature?: string;
};
type Content = { role: 'user' | 'model'; parts: Part[] };

export class GeminiAnalystError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** One generateContent call; also used to name post categories (post-category-ai.ts). */
export async function generate(body: Record<string, unknown>): Promise<Content> {
  const response = await fetch(`${API_ROOT}/${geminiModel()}:generateContent`, {
    // Never kept by Next's fetch cache: an old token or old figures would be served for a year.
    cache: 'no-store',
    method: 'POST',
    // Header rather than ?key=, so the key never sits in a URL or a log line.
    headers: { 'content-type': 'application/json', 'x-goog-api-key': engineKey('gemini') },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text.slice(0, 300);
    try {
      message = JSON.parse(text)?.error?.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new GeminiAnalystError(message, response.status);
  }
  const payload = JSON.parse(text) as {
    candidates?: { content?: Content; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  if (payload.promptFeedback?.blockReason) {
    throw new GeminiAnalystError(`Gemini declined the question (${payload.promptFeedback.blockReason}).`, 400);
  }
  return payload.candidates?.[0]?.content ?? { role: 'model', parts: [] };
}

/** Gemini takes an OpenAPI subset: no additionalProperties, and no empty objects. */
function toGeminiSchema(schema: unknown): Record<string, unknown> | undefined {
  if (!schema || typeof schema !== 'object') return undefined;
  const { additionalProperties: _ignored, ...rest } = schema as Record<string, unknown>;
  void _ignored;
  if (rest.type === 'object') {
    const properties = (rest.properties ?? {}) as Record<string, unknown>;
    if (Object.keys(properties).length === 0) return undefined;
    return {
      ...rest,
      properties: Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, toGeminiSchema(value)])),
    };
  }
  if (rest.type === 'array') return { ...rest, items: toGeminiSchema(rest.items) };
  return rest;
}

/** The answer's shape for Gemini's JSON mode (OpenAPI schema). */
const ANSWER_SCHEMA = {
  type: 'OBJECT',
  required: ['summary', 'insights', 'followups'],
  properties: {
    summary: { type: 'STRING' },
    insights: { type: 'ARRAY', items: { type: 'STRING' } },
    table: {
      type: 'OBJECT',
      nullable: true,
      required: ['columns', 'rows'],
      properties: {
        columns: { type: 'ARRAY', items: { type: 'STRING' } },
        rows: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'STRING' } } },
      },
    },
    chart: {
      type: 'OBJECT',
      nullable: true,
      required: ['type', 'title', 'labels', 'series'],
      properties: {
        type: { type: 'STRING', enum: ['line', 'bar'] },
        title: { type: 'STRING' },
        labels: { type: 'ARRAY', items: { type: 'STRING' } },
        series: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            required: ['name', 'values'],
            properties: {
              name: { type: 'STRING' },
              values: { type: 'ARRAY', items: { type: 'NUMBER', nullable: true } },
            },
          },
        },
      },
    },
    followups: { type: 'ARRAY', items: { type: 'STRING' } },
  },
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
};

export async function askAnalystGemini(ctx: ClientContext, question: string, history: AgentTurn[]): Promise<AgentResult> {
  const queries: AgentResult['queries'] = [];
  // Every analyst tool is a custom JSON-schema tool; read it through that shape
  // (the SDK's type also covers Anthropic's built-in tools, which lack these).
  type Spec = { name: string; description: string; input_schema: unknown; run: (input: unknown) => Promise<string | unknown[]> };
  const tools = analystTools(ctx, queries) as unknown as Spec[];
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const system = { parts: [{ text: analystSystemPrompt(ctx) }] };
  const functionDeclarations = tools.map((tool) => {
    const parameters = toGeminiSchema(tool.input_schema);
    return { name: tool.name, description: tool.description, ...(parameters ? { parameters } : {}) };
  });

  const contents: Content[] = [
    ...history.slice(-8).map((turn): Content => ({ role: turn.role === 'assistant' ? 'model' : 'user', parts: [{ text: turn.content }] })),
    { role: 'user', parts: [{ text: question }] },
  ];

  /* ── 1. Query the data ─────────────────────────────────────────────── */
  const gathered: { tool: string; input: unknown; result: unknown }[] = [];
  let draft = '';
  for (let step = 0; step < 8; step++) {
    const reply = await generate({
      systemInstruction: system,
      contents,
      tools: [{ functionDeclarations }],
      generationConfig: { temperature: 0.2 },
    });
    // Sent back exactly as received: Gemini 2.5 signs its reasoning parts.
    contents.push({ role: 'model', parts: reply.parts ?? [] });
    const calls = (reply.parts ?? []).filter((part) => part.functionCall);
    if (calls.length === 0) {
      draft = (reply.parts ?? [])
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join('\n');
      break;
    }
    const responses = await Promise.all(
      calls.map(async (part) => {
        const { name, args = {} } = part.functionCall!;
        const tool = byName.get(name);
        const output = tool ? await tool.run(args) : JSON.stringify({ error: `Unknown tool ${name}.` });
        const result = typeof output === 'string' ? parseJson(output) : output;
        gathered.push({ tool: name, input: args, result });
        return { functionResponse: { name, response: { result } } } satisfies Part;
      }),
    );
    contents.push({ role: 'user', parts: responses });
  }

  /* ── 2. Shape the answer ───────────────────────────────────────────── */
  const shaped = await generate({
    systemInstruction: system,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Question: ${question}

Figures returned by the data tools (JSON):
${JSON.stringify(gathered).slice(0, 60_000)}

Your analysis draft:
${draft || '(none)'}

Write the final answer as JSON in the required shape. Use only these figures, and quote the precomputed totals and percentage changes rather than recalculating. In text and table cells write numbers with thousands separators (27,596) and money as $8,284.98; chart values stay plain numbers. Leave table or chart null when they would not help.`,
          },
        ],
      },
    ],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: ANSWER_SCHEMA },
  });
  const text = (shaped.parts ?? []).map((part) => part.text ?? '').join('');
  const parsed = parseJson(text) as Partial<AgentAnswer> & { text?: string };
  const answer: AgentAnswer = {
    summary: parsed.summary || draft || parsed.text || 'No answer came back.',
    insights: Array.isArray(parsed.insights) ? parsed.insights : [],
    table: parsed.table && Array.isArray(parsed.table.columns) && Array.isArray(parsed.table.rows) ? parsed.table : null,
    chart:
      parsed.chart && Array.isArray(parsed.chart.labels) && Array.isArray(parsed.chart.series) && parsed.chart.series.length
        ? { ...parsed.chart, type: parsed.chart.type === 'bar' ? 'bar' : 'line' }
        : null,
    followups: Array.isArray(parsed.followups) ? parsed.followups.slice(0, 3) : [],
  };
  return { engine: 'Gemini', answer, queries };
}
