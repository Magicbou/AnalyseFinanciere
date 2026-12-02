import { isValidIsin } from "./etf-product";

export type BnpEasyPublicProduct = {
  issuer: "BNP Paribas";
  name: string;
  isin: string;
  sourceUrl: string;
  productUrl: string;
};

/** Parses the ETF selection explicitly presented to individual investors by BNP Paribas retail banking. */
export function parseBnpEasyPublicSelection(html: string, sourceUrl: string): BnpEasyPublicProduct[] {
  const products = new Map<string, BnpEasyPublicProduct>();
  const pattern = /<h[23]\\b[^>]*>([\\s\\S]*?)<\\/h[23]>[\\s\\S]{0,1800}?<a\\b[^>]*href=[\"']([^\"']*fundsheet[^\"']*)[\"'][^>]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const name = match[1].replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/\\s+/g, " ").trim();
    const href = new URL(match[2], sourceUrl).toString();
    const isinMatch = href.match(/\\b([A-Z]{2}[A-Z0-9]{10})\\b/i);
    if (!name || !isinMatch || !isValidIsin(isinMatch[1])) continue;
    const isin = isinMatch[1].toUpperCase();
    products.set(isin, { issuer: "BNP Paribas", name, isin, sourceUrl, productUrl: href });
  }
  return [...products.values()];
}
