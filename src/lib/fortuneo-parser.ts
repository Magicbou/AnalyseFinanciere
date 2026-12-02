export type FortuneoCatalogRecord = {
  issuer: "Fortuneo";
  name: string;
  isin: string;
  instrumentType: "ETF" | "ETP";
  provider: string | null;
  assetClass: string | null;
  description: string | null;
  sourceUrl: string;
  productUrl: string | null;
};

function cleanHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&eacute;|&#233;|&#xE9;/gi, "é")
    .replace(/&Eacute;|&#201;|&#xC9;/gi, "É")
    .replace(/\s+/g, " ")
    .trim();
}

function linksIn(html: string, baseUrl: string): { label: string; url: string }[] {
  const links: { label: string; url: string }[] = [];
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(match[1], baseUrl);
      if (url.protocol === "https:" || url.protocol === "http:") {
        links.push({ label: cleanHtml(match[2]).toLocaleLowerCase("fr-FR"), url: url.toString() });
      }
    } catch { /* Ignore malformed documentation links. */ }
  }
  return links;
}

/** Extracts only the ETF/ETC rows explicitly listed by Fortuneo Vie / Fortuneo PER. */
export function parseFortuneoEtfPage(html: string, sourceUrl: string): FortuneoCatalogRecord[] {
  const rows = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  const products = new Map<string, FortuneoCatalogRecord>();
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(match => match[1]);
    if (cells.length < 5) continue;
    const identity = cleanHtml(cells[0]);
    const isinMatch = identity.match(/\b([A-Z]{2}[A-Z0-9]{10})\b/);
    if (!isinMatch) continue;
    const isin = isinMatch[1].toUpperCase();
    const name = identity.replace(isinMatch[0], "").replace(/[|–—-]+$/g, "").trim();
    if (!name) continue;
    const documentationLinks = linksIn(cells[3], sourceUrl);
    const productLink = documentationLinks.find(link => link.label.includes("fiche descriptive"))?.url ?? null;
    const record: FortuneoCatalogRecord = {
      issuer: "Fortuneo",
      name,
      isin,
      instrumentType: /\\bETC\\b/i.test(name) ? "ETP" : "ETF",
      provider: cleanHtml(cells[1]) || null,
      assetClass: cleanHtml(cells[2]) || null,
      description: cleanHtml(cells[4]) || null,
      sourceUrl,
      productUrl: productLink
    };
    if (!products.has(isin)) products.set(isin, record);
  }
  return [...products.values()];
}
