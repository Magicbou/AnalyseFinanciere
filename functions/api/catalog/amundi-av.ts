import { discoverAmundiPaginationLinks } from "../../../src/lib/amundi-parser";
import { parseAmundiAvEvidence } from "../../../src/lib/amundi-av-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche";
const MAX_PAGES = 100;
const HEADERS = { Accept: "text/html", "User-Agent": "InvestPilot/0.1 (+catalogue source attribution)" };

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const first = await fetch(SOURCE_URL, { headers: HEADERS });
    if (!first.ok) return Response.json({ status: "source_unavailable", source: SOURCE_URL, isins: [] }, { status: 502 });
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
    const evidence = pages.flatMap(html => parseAmundiAvEvidence(html, SOURCE_URL));
    const unique = [...new Map(evidence.map(item => [item.isin, item])).values()];
    return Response.json({
      status: unique.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      evidence,
      isins: unique.map(item => item.isin),
      contractCounts: Object.fromEntries(unique.map(item => [item.isin, item.contractCount])),
      productCount: unique.length,
      pageCount: pages.length,
      failedPageCount,
      paginationTruncated: pending.length > 0,
      completeness: failedPageCount === 0 && pending.length === 0 ? "source_pages_fetched" : "partial",
      notice: "Preuve Amundi : la colonne publique « Accès en assurance vie » indique le nombre de contrats recensés pour chaque ISIN. Elle prouve une présence dans au moins un contrat, mais ne nomme pas les contrats. Pour une disponibilité contractuelle précise, consulter la liste des supports du contrat concerné."
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, isins: [] }, { status: 502 });
  }
}
