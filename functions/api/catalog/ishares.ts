import { parseIsharesPublicProducts } from "../../../src/lib/ishares-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.blackrock.com/pl/inwestorzy-indywidualni/pl/produkty/lista-produktow";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8", Referer: "https://www.blackrock.com/", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" }
    });
    if (!response.ok) return Response.json({ status: "source_unavailable", source: SOURCE_URL, upstreamStatus: response.status, products: [] }, { status: 502 });
    const html = await response.text();
    const products = parseIsharesPublicProducts(html, SOURCE_URL);
    const debug = new URL(_context.request.url).searchParams.get("debug") === "1";
    let screenerDiagnostics: Record<string, unknown> | null = null;
    if (debug) {
      const screenerUrl = "https://www.blackrock.com/pl/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fblackrock-retail%2Fpl-pl%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true";
      const screenerResponse = await fetch(screenerUrl, { headers: { Accept: "application/json", "Accept-Language": "es-ES,es;q=0.9,en;q=0.8", Referer: "https://www.blackrock.com/es/profesionales/productos/lista-productos", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
      const screenerText = await screenerResponse.text();
      screenerDiagnostics = { httpStatus: screenerResponse.status, contentType: screenerResponse.headers.get("content-type"), length: screenerText.length, preview: screenerText.slice(0, 1800), pageHints: [...html.matchAll(/.{0,100}(?:product-screener|dcrPath|data-dcr|product-list|screenerV3.1Api|product_screener_api|urlMap).{0,140}/gi)].slice(0, 30).map(m => m[0]), scriptSources: [...html.matchAll(/<script[^>]+src=["\']([^"\']+)/gi)].slice(0, 30).map(m => m[1]) };
      try {
        const payload = JSON.parse(screenerText) as Record<string, unknown>;
        const values = Object.values(payload);
        screenerDiagnostics = { ...screenerDiagnostics, topKeys: Object.keys(payload).slice(0, 25), sample: values[0] ?? null, valueCount: values.length };
      } catch (error) {
        screenerDiagnostics = { ...screenerDiagnostics, parseError: error instanceof Error ? error.message : "JSON parse error" };
      }
      const appScriptUrl = [...html.matchAll(/<script[^>]+src=["']([^"']+)/gi)].map(m => m[1]).find(url => url.includes("/main."));
      if (appScriptUrl) {
        const appScriptResponse = await fetch(appScriptUrl, { headers: { Accept: "application/javascript,*/*;q=0.8", Referer: SOURCE_URL, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
        const appScriptText = await appScriptResponse.text();
        const matches = [...appScriptText.matchAll(/.{0,140}(?:product-screener-v3\\.1|productScreener|screener.{0,40}\\.jsn|\\.jsn).{0,180}/gi)].slice(0, 25).map(m => m[0]);
        screenerDiagnostics = { ...screenerDiagnostics, appScript: { httpStatus: appScriptResponse.status, url: appScriptUrl, length: appScriptText.length, matches: matches.join("\\n---\\n"), matchCount: matches.length } };
      }
    }
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Catalogue public BlackRock/iShares pour investisseurs individuels (version localisée Pologne). Seules les lignes ETF avec ISIN valide sont retenues. La source contient une pagination et d'autres familles de fonds ; la couverture est partielle. Cette liste n'est pas une preuve de commercialisation en France ni d'éligibilité PEA/assurance-vie. Aucun MIC ou cours de marché n'est déduit.",
      products,
      ...(debug ? { diagnostics: { htmlLength: html.length, trCount: (html.match(/<tr\\b/gi) ?? []).length, tableCount: (html.match(/<table\\b/gi) ?? []).length, knownIsinIndex: html.indexOf("IE00B5BMR087"), nearKnownIsin: (() => { const i = html.indexOf("IE00B5BMR087"); return i >= 0 ? html.slice(Math.max(0, i - 700), i + 700) : html.slice(0, 1200); })(), screener: screenerDiagnostics } } : {})
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
  }
}
