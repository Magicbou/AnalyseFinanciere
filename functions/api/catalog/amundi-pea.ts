import { discoverAmundiPaginationLinks, parseAmundiRows } from "../../../src/lib/amundi-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche?pea=true";
const MAX_PAGES = 100;
const HEADERS = { Accept: "text/html", "User-Agent": "InvestPilot/0.1 (+catalogue source attribution)" };

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const first = await fetch(SOURCE_URL, { headers: HEADERS });
    if (!first.ok) return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
    const firstHtml = await first.text();
    const pages = [firstHtml];
    const visited = new Set([SOURCE_URL]);
    const pending = discoverAmundiPaginationLinks(firstHtml, SOURCE_URL);
    let failedPageCount = 0;
    while (pending.length && pages.length < MAX_PAGES) {
      const url = pending.shift()!;
      if (visited.has(url)) continue;
      visited.add(url);
      try {
        const response = await fetch(url, { headers: HEADERS });
        if (!response.ok) { failedPageCount++; continue; }
        const html = await response.text();
        pages.push(html);
        for (const next of discoverAmundiPaginationLinks(html, SOURCE_URL)) {
          if (!visited.has(next) && !pending.includes(next)) pending.push(next);
        }
      } catch { failedPageCount++; }
    }
    const rows = pages.flatMap(html => parseAmundiRows(html, SOURCE_URL));
    const isins = [...new Set(rows.map(row => row.isin.toUpperCase()))].sort();
    return Response.json({
      status: isins.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      isins,
      productCount: isins.length,
      pageCount: pages.length,
      failedPageCount,
      paginationTruncated: pending.length > 0,
      completeness: failedPageCount === 0 && pending.length === 0 ? "source_pages_fetched" : "partial",
      evidence: "Filtre PEA publié par Amundi sur son catalogue destiné aux investisseurs particuliers. Cette preuve est limitée à Amundi et à la date de collecte."
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, isins: [] }, { status: 502 });
  }
}
