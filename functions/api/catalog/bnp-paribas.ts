import { parseBnpBloombergTicker, parseBnpEasyPublicSelection } from "../../../src/lib/bnp-easy-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: "text/html", "User-Agent": "InvestPilot/0.1 (+catalogue source attribution)" }
    });
    if (!response.ok) return Response.json({ status:"source_unavailable", source:SOURCE_URL, upstreamStatus:response.status, products:[] }, {status:502});
    const html = await response.text();
    const products = parseBnpEasyPublicSelection(html, SOURCE_URL);
    const enrichedProducts = await Promise.all(products.map(async product => {
      try {
        const detailResponse = await fetch(product.productUrl, {
          headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.12.8; official ticker verification)" },
          signal: AbortSignal.timeout(12000)
        });
        if (!detailResponse.ok) return product;
        const ticker = parseBnpBloombergTicker(await detailResponse.text(), product.isin);
        return ticker ? { ...product, ticker, tickerSourceUrl: product.productUrl } : product;
      } catch {
        return product;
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
