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


/**
 * A BNP market-history listing is usable only when the issuer explicitly
 * publishes its ticker, MIC and trading currency on an official product source.
 * A Bloomberg suffix alone is not proof of the MIC or trading currency.
 */
export function hasCompleteVerifiedMarketListing(product: {
  ticker: string | null | undefined;
  mic: string | null | undefined;
  currency: string | null | undefined;
  verificationSource: string | null | undefined;
}): boolean {
  if (typeof product.ticker !== "string" || !product.ticker.trim()) return false;
  if (typeof product.mic !== "string" || !/^[A-Z0-9]{4}$/.test(product.mic.trim().toUpperCase())) return false;
  if (typeof product.currency !== "string" || !/^[A-Z]{3}$/.test(product.currency.trim().toUpperCase())) return false;
  if (typeof product.verificationSource !== "string") return false;
  try {
    const source = new URL(product.verificationSource);
    return source.protocol === "https:" && (source.hostname === "bnpparibas-am.com" || source.hostname.endsWith(".bnpparibas-am.com"));
  } catch {
    return false;
  }
}
