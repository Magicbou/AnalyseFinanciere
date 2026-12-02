import { parseBnpEasyPublicSelection } from "../../../src/lib/bnp-easy-parser";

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
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Sélection officielle BNP Paribas destinée aux clients particuliers, et non catalogue exhaustif BNP Paribas Asset Management. Les ISIN sont extraits des liens officiels de chaque fiche. Les fiches détaillées de l'émetteur peuvent être soumises à une restriction d'accès ; aucun frais, ticker, MIC ou cours n'est ajouté sans source publique exploitable.",
      products
    }, {headers:{"Cache-Control":"public, max-age=300, s-maxage=900","X-Content-Type-Options":"nosniff"}});
  } catch {
    return Response.json({status:"source_unavailable",source:SOURCE_URL,products:[]},{status:502});
  }
}
