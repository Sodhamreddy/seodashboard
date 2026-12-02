import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { askAnalystAgent, claudeReady, type AgentTurn } from '@/lib/kleza/agent';
import { loadClientContext } from '@/lib/kleza/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * A free question to the AI analyst about one client (`client` = its domain,
 * else the active client). Body: `{ question, history?, client? }`.
 */
export async function POST(request: Request) {
  if (!claudeReady()) {
    return NextResponse.json(
      { error: 'The AI analyst needs ANTHROPIC_API_KEY in .env.local (then restart the app).' },
      { status: 503 },
    );
  }
  const body = (await request.json().catch(() => null)) as {
    question?: unknown;
    history?: unknown;
    client?: unknown;
  } | null;
  const question = typeof body?.question === 'string' ? body.question.trim().slice(0, 2000) : '';
  if (!question) return NextResponse.json({ error: 'Ask a question.' }, { status: 400 });

  const history: AgentTurn[] = Array.isArray(body?.history)
    ? (body.history as unknown[])
        .filter(
          (turn): turn is AgentTurn =>
            typeof turn === 'object' &&
            turn !== null &&
            ((turn as AgentTurn).role === 'user' || (turn as AgentTurn).role === 'assistant') &&
            typeof (turn as AgentTurn).content === 'string',
        )
        .map((turn) => ({ role: turn.role, content: turn.content.slice(0, 4000) }))
    : [];

  const ctx = await loadClientContext(typeof body?.client === 'string' ? body.client : null);
  try {
    return NextResponse.json(await askAnalystAgent(ctx, question, history));
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: 'The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.' }, { status: 502 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: 'The AI analyst is busy right now — try again in a moment.' }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      return NextResponse.json({ error: `AI service error ${error.status ?? ''}: ${error.message}`.slice(0, 300) }, { status: 502 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : 'The analyst could not answer.' }, { status: 500 });
  }
}
