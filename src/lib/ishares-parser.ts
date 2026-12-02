import { isValidIsin } from "./etf-product";

export type IsharesPublicProduct = {
  issuer: "iShares";
  name: string;
  ticker: string | null;
  isin: string;
  shareCurrency: string | null;
  domicile: string | null;
  assetsUnderManagement: string | null;
  aumDate: string | null;
  distributionType: string | null;
  sourceUrl: string;
};

function clean(value: string): string {
  return value.replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\\s+/g, " ").trim();
}

/** Parses the public individual-investor BlackRock product list. Only ETF share classes with valid ISINs are retained. */
export function parseIsharesPublicProducts(html: string, sourceUrl: string): IsharesPublicProduct[] {
  const rows = html.match(/<tr\\b[^>]*>[\\s\\S]*?<\\/tr>/gi) ?? [];
  const products = new Map<string, IsharesPublicProduct>();
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\\b[^>]*>([\\s\\S]*?)<\\/t[dh]>/gi)].map(match => clean(match[1]));
    if (cells.length < 6) continue;
    const ticker = cells[0] || null;
    const name = (cells[1] ?? "").replace(/\\s*Factsheet\\s*$/i, "").trim();
    const isin = (cells[5] ?? "").toUpperCase();
    if (!/\\bETF\\b/i.test(name) || /\\bETC\\b/i.test(name) || !isValidIsin(isin)) continue;
    products.set(isin, {
      issuer: "iShares", name, ticker, isin,
      shareCurrency: cells[3] || null,
      domicile: cells[4] || null,
      assetsUnderManagement: cells[6] || null,
      aumDate: cells[7] || null,
      distributionType: cells[8] || null,
      sourceUrl
    });
  }
  return [...products.values()];
}
