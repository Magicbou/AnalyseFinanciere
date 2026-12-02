import { isValidIsin } from "./etf-product";

export type XtrackersPublicProduct = {
  issuer: "Xtrackers";
  name: string;
  isin: string;
  assetClass: string | null;
  terPct: number | null;
  shareCurrency: string | null;
  assetsUnderManagement: string | null;
  currencyExposure: string | null;
  distributionPolicy: string | null;
  launchDate: string | null;
  sourceUrl: string;
};

function clean(value: string): string {
  return value.replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\s+/g, " ").trim();
}

function parseNumber(value: string): number | null {
  const normalized = value.replace(/\\s/g, "").replace(/%/g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Parses only the public product table; no ticker, MIC or trading currency is inferred. */
export function parseXtrackersPublicProducts(html: string, sourceUrl: string): XtrackersPublicProduct[] {
  const rows = html.match(/<tr\\b[^>]*>[\\s\\S]*?<\\/tr>/gi) ?? [];
  const products = new Map<string, XtrackersPublicProduct>();
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\\b[^>]*>([\\s\\S]*?)<\\/t[dh]>/gi)].map(match => clean(match[1]));
    if (cells.length < 8) continue;
    const identity = cells[1] ?? "";
    const isinMatch = identity.match(/\\b[A-Z]{2}[A-Z0-9]{10}\\b/);
    if (!isinMatch || !isValidIsin(isinMatch[0])) continue;
    const isin = isinMatch[0].toUpperCase();
    const name = identity.replace(isinMatch[0], "").replace(/\\b(Core|ESG|Actif|Hybrid)\\b/gi, "").trim();
    if (!name) continue;
    products.set(isin, {
      issuer: "Xtrackers", name, isin,
      assetClass: cells[2] || null,
      terPct: parseNumber(cells[3] ?? ""),
      shareCurrency: /^[A-Z]{3}$/.test(cells[4] ?? "") ? cells[4] : null,
      assetsUnderManagement: cells[5] || null,
      currencyExposure: cells[6] || null,
      distributionPolicy: cells[7] || null,
      launchDate: cells[8] || null,
      sourceUrl
    });
  }
  return [...products.values()];
}
