import { isValidIsin } from "./etf-product";

export type BnpEasyPublicProduct = {
  issuer: "BNP Paribas";
  name: string;
  isin: string;
  sourceUrl: string;
  productUrl: string;
  ticker?: string | null;
  tickerSourceUrl?: string | null;
};

/** Parses the ETF selection explicitly presented to individual investors by BNP Paribas retail banking. */
export function parseBnpEasyPublicSelection(html: string, sourceUrl: string): BnpEasyPublicProduct[] {
  const products = new Map<string, BnpEasyPublicProduct>();
  const pattern = /<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>[\s\S]{0,1800}?<a\b[^>]*href=[\"']([^\"']*fundsheet[^\"']*)[\"'][^>]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const name = match[1].replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
    const href = new URL(match[2], sourceUrl).toString();
    const isinMatch = href.match(/\b([A-Z]{2}[A-Z0-9]{10})\b/i);
    if (!name || !isinMatch || !isValidIsin(isinMatch[1])) continue;
    const isin = isinMatch[1].toUpperCase();
    products.set(isin, { issuer: "BNP Paribas", name, isin, sourceUrl, productUrl: href });
  }
  return [...products.values()];
}


/** Extracts a Bloomberg trading ticker only when the official BNP product page publishes it. */
export function parseBnpBloombergTicker(html: string, isin: string): string | null {
  const normalizedIsin = isin.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(normalizedIsin)) return null;
  const text = html
    .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\s+/g, " ");
  if (!text.toUpperCase().includes(normalizedIsin)) return null;
  const match = text.match(/Code\\s+Bloomberg\\s*:?\\s*([A-Z0-9][A-Z0-9.-]{0,19}\\s+(?:FP|GY|LN|SW|IM|NA|BB|SM|GR|SS))\\b/i);
  return match?.[1]?.trim().toUpperCase() ?? null;
}
