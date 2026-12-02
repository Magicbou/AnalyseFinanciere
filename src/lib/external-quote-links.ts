const FORTUNEO_EURONEXT_PARIS_MARKET_ID = "23";

export type ExternalQuoteProduct = {
  isin: string;
  name: string;
  ticker: string | null;
  exchangePlace?: string | null;
};

function fortuneoSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Fortuneo's public ETF quote URL is composed from the product slug, ticker,
 * ISIN and market identifier. Only Euronext Paris (market id 23) is generated;
 * other market identifiers are deliberately not inferred.
 */
export function buildFortuneoQuoteUrl(product: ExternalQuoteProduct): string | null {
  const isin = product.isin.trim().toUpperCase();
  const ticker = product.ticker?.trim().split(/\s+/)[0]?.toUpperCase();
  const slug = fortuneoSlug(product.name);
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin) || !ticker || !slug) return null;
  if (product.exchangePlace?.trim().toLowerCase() !== "euronext paris") return null;
  if (!/^[A-Z0-9.-]{1,20}$/.test(ticker)) return null;
  return `https://bourse.fortuneo.fr/trackers/cours-${slug}-${ticker}-${isin}-${FORTUNEO_EURONEXT_PARIS_MARKET_ID}`;
}
