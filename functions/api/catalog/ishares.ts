import { parseIsharesPublicProducts } from "../../../src/lib/ishares-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.blackrock.com/pl/inwestorzy-indywidualni/pl/produkty/lista-produktow";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: "text/html", "User-Agent": "InvestPilot/0.1 (+catalogue source attribution)" }
    });
    if (!response.ok) return Response.json({ status: "source_unavailable", source: SOURCE_URL, upstreamStatus: response.status, products: [] }, { status: 502 });
    const html = await response.text();
    const products = parseIsharesPublicProducts(html, SOURCE_URL);
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Catalogue public BlackRock/iShares pour investisseurs individuels. Seules les lignes ETF avec ISIN valide sont retenues. La source contient une pagination et d'autres familles de fonds ; la couverture de ce flux est donc déclarée partielle. Aucun ticker de marché, MIC ou cours n'est déduit au-delà des champs publiés.",
      products
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, products: [] }, { status: 502 });
  }
}
