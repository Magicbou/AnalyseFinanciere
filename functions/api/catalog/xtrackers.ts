import { parseXtrackersPublicProducts } from "../../../src/lib/xtrackers-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://etf.deutsche-am.com/fr-fr/rechercher-des-produits/";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8", Referer: "https://etf.deutsche-am.com/", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" }
    });
    if (!response.ok) {
      return Response.json({ status: "source_unavailable", source: SOURCE_URL, upstreamStatus: response.status, products: [] }, { status: 502 });
    }
    const html = await response.text();
    const products = parseXtrackersPublicProducts(html, SOURCE_URL);
    const debug = new URL(_context.request.url).searchParams.get("debug") === "1";
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Catalogue public Xtrackers. La page de recherche consultée n'expose qu'une partie des résultats dans le HTML récupéré ; le fichier XLSX officiel est proposé par l'émetteur mais n'est pas encore intégré. Aucune cotation, place ou devise de négociation n'est déduite.",
      products,
      ...(debug ? { diagnostics: { htmlLength: html.length, trCount: (html.match(/<tr\\b/gi) ?? []).length, tableCount: (html.match(/<table\\b/gi) ?? []).length, knownIsinIndex: html.indexOf("IE00BJ0KDQ92"), nearKnownIsin: (() => { const i = html.indexOf("IE00BJ0KDQ92"); return i >= 0 ? html.slice(Math.max(0, i - 700), i + 700) : html.slice(0, 1200); })() } } : {})
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
  }
}
