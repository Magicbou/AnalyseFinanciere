import type { AmundiCatalogProduct } from "./catalog";

export type VerifiedHistoryListing = { isin: string; ticker: string };

/** Resolve a listing only from an exact ISIN match in a verified issuer catalogue. */
export function resolveVerifiedHistoryListing(
  product: Pick<AmundiCatalogProduct, "isin">,
  verifiedProducts: readonly AmundiCatalogProduct[]
): VerifiedHistoryListing | null {
  const isin = product.isin.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) return null;

  // One ISIN may appear in several issuer catalogues. Ignore records without
  // a published ticker and use the first exact-ISIN listing that has one.
  // Never infer a ticker from a name or borrow one from a different ISIN.
  for (const verified of verifiedProducts) {
    if (verified.isin.trim().toUpperCase() !== isin) continue;
    const ticker = verified.ticker.trim()
      || verified.listings?.find(listing => listing.ticker.trim())?.ticker.trim()
      || "";
    if (ticker) return { isin, ticker };
  }
  return null;
}
