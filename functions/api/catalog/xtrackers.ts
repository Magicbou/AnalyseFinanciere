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
    let appDiagnostics: Record<string, unknown> | null = null;
    if (debug) {
      const scriptPath = html.match(/<script[^>]+src=["']([^"']+\\.js)["']/i)?.[1];
      if (scriptPath) {
        const scriptUrl = new URL(scriptPath, SOURCE_URL).toString();
        const scriptResponse = await fetch(scriptUrl, { headers: { Accept: "application/javascript,*/*;q=0.8", Referer: SOURCE_URL, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
        const script = await scriptResponse.text();
        const matches = [...script.matchAll(/.{0,100}(?:PDP_API_BASE_URL|AFP_BASE_URL|apiBase|apiUrl|product.{0,40}api|api.{0,40}product|graphql).{0,160}/gi)].slice(0, 40).map(m => m[0]);
        appDiagnostics = { httpStatus: scriptResponse.status, scriptUrl, length: script.length, matches: matches.join("\\n---\\n"), matchCount: matches.length };
      }
    }
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Catalogue public Xtrackers. La page de recherche consultée n'expose qu'une partie des résultats dans le HTML récupéré ; le fichier XLSX officiel est proposé par l'émetteur mais n'est pas encore intégré. Aucune cotation, place ou devise de négociation n'est déduite.",
      products,
      ...(debug ? { diagnostics: { htmlLength: html.length, preview: html, app: appDiagnostics } } : {})
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
  }
}
