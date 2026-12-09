import { NextResponse } from 'next/server';
import { searchPlaces } from '@/lib/providers/places';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET ?q=business name and city: Google Maps listings matching it, for picking
 * a client's in Settings → Google reviews. Signed-in only (middleware).
 */
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (query.length < 3) return NextResponse.json({ error: 'Type the business name and its city.' }, { status: 400 });
  const result = await searchPlaces(query);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ places: result });
}
