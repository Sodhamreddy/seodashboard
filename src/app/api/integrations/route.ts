import { NextResponse } from 'next/server';
import { loadClients, locationIdsOf } from '@/lib/clients';
import { bareListingId } from '@/lib/listing-id';
import { listGa4Properties } from '@/lib/providers/ga4';
import { isGa4Failure } from '@/lib/providers/ga4';
import { gmbFailureReason, isFailure, listGmbLocations } from '@/lib/providers/gmb';
import { listProperties } from '@/lib/providers/searchConsole';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * What the connected Google account can actually see.
 *
 * This exists so mapping a client to a provider account is a pick-from-a-list
 * operation rather than a hunt for a numeric id in another product's admin
 * screen. The ids were always discoverable — asking the operator to type them
 * was the wrong design.
 */
export async function GET() {
  const [ga4, gsc, gbp, clients] = await Promise.all([
    listGa4Properties(),
    listProperties().catch(() => []),
    listGmbLocations(),
    loadClients(),
  ]);
  // Which client each listing is already saved on, so one listing is not ticked for two clients by mistake.
  const owners = new Map<string, string[]>();
  for (const client of clients) {
    for (const id of locationIdsOf(client.gmbLocationId)) owners.set(bareListingId(id), [...(owners.get(bareListingId(id)) ?? []), client.domain]);
  }

  return NextResponse.json({
    ga4: isGa4Failure(ga4)
      ? { error: ga4.kind, properties: [] }
      : { error: null, properties: ga4 },
    // Informational only: Search Console resolves itself from the domain, but
    // seeing the verified list explains why a client's rankings are empty.
    gsc: gsc.map((property) => property.siteUrl),
    // Business Profile listings the connected account manages, for ticking each client's own.
    gbp: isFailure(gbp)
      ? { error: gmbFailureReason(gbp), listings: [] }
      : {
          error: null,
          listings: gbp.map((l) => ({ id: l.locationId, title: l.title, storeCode: l.storeCode ?? '', address: l.address, clients: owners.get(bareListingId(l.locationId)) ?? [] })),
        },
  });
}
