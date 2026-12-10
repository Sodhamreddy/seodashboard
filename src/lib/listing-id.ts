/**
 * Business Profile listing IDs, compared the way Google means them.
 *
 * Business Profile's own screens show a listing's ID zero-padded to 20 digits
 * ("03974876754644343862", under Business Profile settings → Advanced
 * settings), while the API may name the same listing without the padding
 * ("3974876754644343862"). An ID is a number, so both are the same listing.
 *
 * Plain functions with no server imports, so Settings (a client component)
 * can use them too.
 */

/** The ID without zero-padding: "03974…" and "3974…" give the same value. */
export function bareListingId(id: string) {
  return id.replace(/^0+(?=\d)/, '');
}

export function sameListing(a: string, b: string) {
  return bareListingId(a) === bareListingId(b);
}
