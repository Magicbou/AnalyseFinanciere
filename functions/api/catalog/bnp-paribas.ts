import { isOfficialBnpProductUrl, parseBnpBloombergTicker, parseBnpEasyPublicSelection } from "../../../src/lib/bnp-easy-parser";
import { fetchWithRetry } from "../../../src/lib/retry-fetch";

type PagesContext = { request: Request };
const SOURCE_URL = "https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetchWithRetry(SOURCE_URL, {
      headers: { Accept: "text/html", "User-Agent": "InvestPilot/0.1 (+catalogue source attribution)" }
    }, { attempts: 3, timeoutMs: 10000, delaysMs: [750, 1500], maxRetryAfterMs: 3000 });
    if (!response.ok) return Response.json({ status:"source_unavailable", source:SOURCE_URL, upstreamStatus:response.status, products:[] }, {status:502});
    const html = await response.text();
    const products = parseBnpEasyPublicSelection(html, SOURCE_URL);
    const enrichedProducts = await Promise.all(products.map(async product => {
      try {
        if (!isOfficialBnpProductUrl(product.productUrl, product.isin)) {
          return { ...product, tickerFetchStatus: null, tickerExtractionStatus: "rejected_product_url" as const };
        }
        const detailUrl = new URL(product.productUrl);
        detailUrl.searchParams.delete("tab");
        const detailResponse = await fetch(detailUrl.toString(), {
          headers: {
            Accept: "text/html,application/xhtml+xml",
            "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
            Referer: "https://www.bnpparibas-am.com/fr-fr/",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
          },
          signal: AbortSignal.timeout(12000),
          redirect: "manual"
        });
        if (!detailResponse.ok) return { ...product, tickerFetchStatus: detailResponse.status, tickerExtractionStatus: "fetch_unavailable" as const };
        const ticker = parseBnpBloombergTicker(await detailResponse.text(), product.isin);
        return ticker
          ? { ...product, ticker, tickerSourceUrl: product.productUrl, tickerFetchStatus: detailResponse.status, tickerExtractionStatus: "parsed" as const }
          : { ...product, tickerFetchStatus: detailResponse.status, tickerExtractionStatus: "not_found" as const };
      } catch {
        return { ...product, tickerFetchStatus: null, tickerExtractionStatus: "fetch_error" as const };
      }
    }));
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: enrichedProducts.length,
      completeness: "partial",
      notice: "Sélection officielle BNP Paribas destinée aux clients particuliers, et non catalogue exhaustif BNP Paribas Asset Management. Les ISIN sont extraits des liens officiels de chaque fiche. Le ticker Bloomberg est repris uniquement lorsqu'il est publié sur la fiche officielle du produit ; aucun symbole Yahoo, MIC ou cours n'est déduit.",
      products: enrichedProducts
    }, {headers:{"Cache-Control":"public, max-age=300, s-maxage=900","X-Content-Type-Options":"nosniff"}});
  } catch {
    return Response.json({status:"source_unavailable",source:SOURCE_URL,products:[]},{status:502});
  }
}
