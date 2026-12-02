import { parseFortuneoEtfPage } from "../../../src/lib/fortuneo-parser";

type PagesContext = { request: Request };
const SOURCE_URL = "https://www.fortuneo.fr/assurance-vie/etf";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  const retrievedAt = new Date().toISOString();
  try {
    const response = await fetch(SOURCE_URL, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "fr-FR,fr;q=0.9",
        "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/1.0; catalogue source attribution)"
      }
    });
    if (!response.ok) {
      return Response.json({ status: "source_unavailable", source: SOURCE_URL, retrievedAt, upstreamStatus: response.status, products: [] }, { status: 502 });
    }
    const html = await response.text();
    const products = parseFortuneoEtfPage(html, SOURCE_URL);
    if (!products.length) {
      return Response.json({
        status: "unparsed_source", source: SOURCE_URL, retrievedAt, products: [],
        notice: "La page Fortuneo ne présente pas le tableau attendu. Aucun ancien catalogue ni produit de remplacement n'est affiché."
      }, { status: 502, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return Response.json({
      status: "ok",
      source: SOURCE_URL,
      sourceName: "Fortuneo · liste officielle des ETF/ETC disponibles avec Fortuneo Vie et Fortuneo PER",
      retrievedAt,
      productCount: products.length,
      completeness: "partial",
      notice: "Sélection publiée par Fortuneo pour Fortuneo Vie et Fortuneo PER. Fortuneo est ici le distributeur / périmètre d'accès, pas nécessairement la société de gestion : celle-ci est indiquée séparément pour chaque support. Le commentaire descriptif est repris de la page Fortuneo. Les frais du fonds, VL, performances, devise de part, ticker, place de cotation et éligibilité PEA ne sont pas fournis par cette page et restent non renseignés. Le nombre de lignes décrit la page collectée, pas l'exhaustivité de l'offre contractuelle à une date future.",
      products
    }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ status: "source_unavailable", source: SOURCE_URL, retrievedAt, products: [] }, { status: 502 });
  }
}
