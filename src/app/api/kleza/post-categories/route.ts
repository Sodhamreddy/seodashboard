import Anthropic from '@anthropic-ai/sdk';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { GeminiAnalystError } from '@/lib/kleza/agent-gemini';
import { loadClientContext, loadSocial } from '@/lib/kleza/data';
import { loadImported } from '@/lib/kleza/imports';
import { isPeriodKey, monthOf, periodOf, previousPeriod } from '@/lib/kleza/period';
import { aiCategoriesReady, cleanName, pickCategories, savedCategories, setCategory } from '@/lib/kleza/post-category-ai';
import { captionKey, knownCategories, mergeCategories, postCategories, type PostCategory } from '@/lib/kleza/post-categories';
import { withRanges } from '@/lib/kleza/ranges';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** A Facebook post id (`<page>_<post>`) or an Instagram media id. */
const POST_ID = /^\d{5,30}(_\d{5,30})?$/;

type Body = { client?: unknown; month?: unknown; postId?: unknown; category?: unknown } | null;

/** The month's posts and their categories, as the Posts tab shows them. */
async function monthState(client: unknown, key: string) {
  const ctx = await loadClientContext(typeof client === 'string' ? client : null);
  const month = monthOf(key);
  const [social, view, saved] = await Promise.all([
    loadSocial(ctx.domain, [month]),
    loadImported(ctx.domain).then((imported) => withRanges(imported, periodOf(month, previousPeriod(month)))),
    savedCategories(ctx.domain),
  ]);
  const posts = social.byKey[month.key]?.posts ?? [];
  const workbook = postCategories(posts, view.social[month.key]);
  return { domain: ctx.domain, posts, view, saved, workbook };
}

/**
 * POST { client, month }: names, with AI, the month's posts that have no
 * category yet (none set by hand, none in the workbook, none picked before),
 * saves the picks and answers with every post's category.
 *
 * PUT { client, month, postId, category }: sets one post's category by hand.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Body;
  const key = typeof body?.month === 'string' ? body.month : '';
  if (!isPeriodKey(key)) return NextResponse.json({ error: 'Choose a month.' }, { status: 400 });
  const state = await monthState(body?.client, key);
  const missing = state.posts.filter((post) => !state.saved[post.id] && !state.workbook[post.id]);
  if (missing.length && !aiCategoriesReady()) {
    return NextResponse.json({ categories: mergeCategories(state.posts, state.workbook, state.saved), error: 'AI is not set up on the server, so categories can only be set by hand.' });
  }
  let error: string | undefined;
  if (missing.length) {
    try {
      await pickCategories(state.domain, missing, knownCategories(state.view, state.saved));
    } catch (failure) {
      error = aiError(failure);
    }
  }
  const saved = await savedCategories(state.domain);
  return NextResponse.json({ categories: mergeCategories(state.posts, state.workbook, saved), known: knownCategories(state.view, saved), error });
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as Body;
  const key = typeof body?.month === 'string' ? body.month : '';
  const postId = typeof body?.postId === 'string' ? body.postId : '';
  const name = cleanName(body?.category);
  if (!isPeriodKey(key) || !POST_ID.test(postId)) return NextResponse.json({ error: 'That post could not be found.' }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'Type a category.' }, { status: 400 });
  const state = await monthState(body?.client, key);
  // Only a post this client's Page or Instagram published that month.
  const post = state.posts.find((entry) => entry.id === postId);
  if (!post) return NextResponse.json({ error: 'That post is not in this month.' }, { status: 404 });
  // The same post on the other platform (the same caption) takes the category too, unless someone set its own.
  const caption = captionKey(post.text);
  const twins = caption.length >= 20
    ? state.posts.filter((other) => other.platform !== post.platform && captionKey(other.text) === caption && (!state.saved[other.id] || state.saved[other.id].by === 'ai'))
    : [];
  const ids = [postId, ...twins.map((other) => other.id)];
  const session = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value);
  await setCategory(state.domain, ids, name, session?.u ?? 'admin');
  const category: PostCategory = { name, by: 'you' };
  return NextResponse.json({ categories: Object.fromEntries(ids.map((id) => [id, category])) });
}

function aiError(error: unknown): string {
  if (error instanceof GeminiAnalystError) return error.status === 429 ? 'Gemini’s rate limit was reached; reload in a minute.' : `Gemini error ${error.status}: ${error.message}`.slice(0, 200);
  if (error instanceof Anthropic.RateLimitError) return 'The AI is busy right now; reload in a moment.';
  if (error instanceof Anthropic.APIError) return `AI service error ${error.status ?? ''}: ${error.message}`.slice(0, 200);
  return error instanceof Error ? error.message.slice(0, 200) : 'The AI could not name the categories.';
}
