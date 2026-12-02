import type { AmundiCatalogProduct } from "./catalog";

export type VerifiedHistoryListing = {
  isin: string;
  ticker: string;
};

/**
 * Resolve a cross-issuer catalogue row only through an exact ISIN match in
 * the verified Amundi catalogue. A ticker supplied by another catalogue is
 * never promoted to a Yahoo symbol by this helper.
 */
export function resolveVerifiedHistoryListing(
  product: Pick<AmundiCatalogProduct, "isin">,
  verifiedProducts: readonly AmundiCatalogProduct[]
): VerifiedHistoryListing | null {
  const isin = product.isin.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) return null;

  const verified = verifiedProducts.find(item => item.isin.trim().toUpperCase() === isin);
  if (!verified) return null;

  const ticker = verified.ticker.trim()
    || verified.listings?.find(listing => listing.ticker.trim())?.ticker.trim()
    || "";
  return ticker ? { isin, ticker } : null;
}
