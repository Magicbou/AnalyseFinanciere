import { parseIsharesPublicProducts } from "../../../src/lib/ishares-parser";

type PagesContext = { request: Request };

const SOURCE_PAGE = "https://www.blackrock.com/pl/inwestorzy-indywidualni/pl/produkty/lista-produktow";
const SOURCE_API = "https://www.blackrock.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data?country=pl&language=pl&siteName=one-pl&userType=individual";

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  try {
    const response = await fetch(SOURCE_API, {
      headers: {
        Accept: "application/json",
        "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
        Referer: SOURCE_PAGE,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      }
    });
    if (!response.ok) {
      return Response.json({ status: "source_unavailable", source: SOURCE_PAGE, apiSource: SOURCE_API, upstreamStatus: response.status, products: [] }, { status: 502 });
    }

    const payload: unknown = await response.json();
    const products = parseIsharesPublicProducts(payload, SOURCE_API);
    return Response.json({
      status: products.length ? "ok" : "unparsed_source",
      source: SOURCE_PAGE,
      apiSource: SOURCE_API,
      retrievedAt: new Date().toISOString(),
      productCount: products.length,
      completeness: "partial",
      notice: "Catalogue public BlackRock/iShares. Seules les lignes du périmètre iShares explicitement identifiées comme ETF, avec ISIN valide, sont retenues. Les fonds communs, ETC et ETN sont exclus. Les données de marché et l'éligibilité AV/PEA ne sont pas déduites de ce catalogue.",
      products
    }, { headers: { "Cache-Control": "public, max-age=900" } });
  } catch (error) {
    return Response.json({
      status: "source_unavailable",
      source: SOURCE_PAGE,
      apiSource: SOURCE_API,
      message: error instanceof Error ? error.message : "Source iShares indisponible",
      products: []
    }, { status: 502 });
  }
}
