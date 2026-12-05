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

const BNP_PRODUCT_HOST = "www.bnpparibas-am.com";
const BNP_PRODUCT_PATH = "/fr-fr/fundsheet/";

/** Accept only official HTTPS product sheets whose path contains the validated ISIN. */
export function isOfficialBnpProductUrl(value: string, isin: string): boolean {
  try {
    const url = new URL(value);
    const normalizedIsin = isin.trim().toUpperCase();
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== BNP_PRODUCT_HOST ||
        url.username || url.password || url.port !== "" || !url.pathname.toLowerCase().startsWith(BNP_PRODUCT_PATH)) return false;
    const pathIsins = url.pathname.match(/[A-Z]{2}[A-Z0-9]{10}/gi) ?? [];
    return pathIsins.length === 1 && pathIsins[0].toUpperCase() === normalizedIsin &&
      isValidIsin(normalizedIsin);
  } catch {
    return false;
  }
}

/** Parses the ETF selection explicitly presented to individual investors by BNP Paribas retail banking. */
export function parseBnpEasyPublicSelection(html: string, sourceUrl: string): BnpEasyPublicProduct[] {
  const products = new Map<string, BnpEasyPublicProduct>();
  // Bound each product to the content before the next heading; never borrow a later card's link.
  const headingPattern = /<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]{0,1800}?)(?=<h[1-6]\b|$)/gi;
  for (const match of html.matchAll(headingPattern)) {
    const name = match[1].replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const links = [...match[2].matchAll(/<a\\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
    for (const link of links) {
      let href: string;
      try { href = new URL(link[1], sourceUrl).toString(); } catch { continue; }
      const pathIsins = (() => {
        try { return new URL(href).pathname.match(/[A-Z]{2}[A-Z0-9]{10}/gi) ?? []; }
        catch { return []; }
      })();
      if (pathIsins.length !== 1) continue;
      const isin = pathIsins[0].toUpperCase();
      if (!isOfficialBnpProductUrl(href, isin)) continue;
      products.set(isin, { issuer: "BNP Paribas", name, isin, sourceUrl, productUrl: href });
      break;
    }
  }
  return [...products.values()];
}

/** Fail closed if a detail page contains multiple ISINs or Bloomberg codes. */
export function parseBnpBloombergTicker(html: string, isin: string): string | null {
  const normalizedIsin = isin.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(normalizedIsin) || !isValidIsin(normalizedIsin)) return null;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ");
  const isins = [...new Set(text.match(/\b[A-Z]{2}[A-Z0-9]{10}\b/gi)?.map(v => v.toUpperCase()) ?? [])];
  if (isins.length !== 1 || isins[0] !== normalizedIsin) return null;
  const codes = [...text.matchAll(/Code\s+Bloomberg\s*:?\s*([A-Z0-9][A-Z0-9.-]{0,19}\s+(?:FP|GY|LN|SW|IM|NA|BB|SM|GR|SS))\b/gi)]
    .map(m => m[1].trim().toUpperCase());
  const uniqueCodes = [...new Set(codes)];
  return uniqueCodes.length === 1 ? uniqueCodes[0] : null;
}
