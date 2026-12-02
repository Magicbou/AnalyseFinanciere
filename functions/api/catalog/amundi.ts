import { countUniqueAmundiProducts, discoverAmundiPaginationLinks, extractAmundiTotal, parseAmundiRows } from "../../../src/lib/amundi-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.amundietf.fr/fr/professionnels/produits-etf/recherche";
const MAX_PAGES = 100;
const REQUEST_HEADERS = { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Cache-Control": "no-cache" };

export async function onRequestGet({ request }: PagesContext): Promise<Response> {
  const search = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase();
  try {
    const firstResponse = await fetch(SOURCE_URL, { headers: REQUEST_HEADERS });
    if (!firstResponse.ok) return Response.json({ status: "source_unavailable", source: SOURCE_URL, upstreamStatus: firstResponse.status, products: [] }, { status: 502 });

    const firstPage = await firstResponse.text();
    const htmlPages = [firstPage];
    const visited = new Set([SOURCE_URL]);
    const pending = discoverAmundiPaginationLinks(firstPage, SOURCE_URL);
    let failedPageCount = 0;

    while (pending.length > 0 && htmlPages.length < MAX_PAGES) {
      const pageUrl = pending.shift()!;
      if (visited.has(pageUrl)) continue;
      visited.add(pageUrl);
      try {
        const pageResponse = await fetch(pageUrl, { headers: REQUEST_HEADERS });
        if (!pageResponse.ok) {
          failedPageCount++;
          continue;
        }
        const html = await pageResponse.text();
        htmlPages.push(html);
        for (const discoveredUrl of discoverAmundiPaginationLinks(html, SOURCE_URL)) {
          if (!visited.has(discoveredUrl) && !pending.includes(discoveredUrl)) pending.push(discoveredUrl);
        }
      } catch {
        failedPageCount++;
      }
    }

    const rows = htmlPages.flatMap(html => parseAmundiRows(html, SOURCE_URL));
    const products = [...new Map(rows.map(product => [product.isin + "|" + product.ticker, product])).values()];
    const sourceTotal = extractAmundiTotal(firstPage);
    const productCount = countUniqueAmundiProducts(products);
    const filtered = search ? products.filter(product => [product.name, product.isin, product.ticker, product.wkn, product.exposure].filter((value): value is string => typeof value === "string").some(value => value.toLowerCase().includes(search))) : products;
    const paginationTruncated = pending.length > 0;
    const completeness = sourceTotal !== null && productCount === sourceTotal && failedPageCount === 0 && !paginationTruncated ? "complete" : "partial";

    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL, retrievedAt: new Date().toISOString(), sourceTotal,
      productCount, listingCount: products.length, returnedCount: filtered.length,
      pageCount: htmlPages.length, failedPageCount, paginationTruncated,
      completeness,
      notice: "Le compteur source est comparé au nombre d'ISIN distincts. listingCount compte les cotations distinctes (ISIN + ticker). Une pagination incomplète ou une page en échec empêche le statut complete. Les valeurs liquidatives ne sont pas des cours de marché en temps réel.",
      products: filtered
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
  }
}
