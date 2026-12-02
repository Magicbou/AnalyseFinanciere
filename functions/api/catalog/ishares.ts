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
      const candidateUrls = [
        ["root-route", "https://www.blackrock.com/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fblackrock-retail%2Fpl-pl%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"],
        ["localized-route", "https://www.blackrock.com/pl/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fpl%2Finwestorzy-indywidualni%2Fpl%2Fprodukty%2Flista-produktow&siteEntryPassthrough=true"],
        ["new-server-api-pl", "https://www.blackrock.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data?country=pl&language=pl&siteName=one-pl&userType=individual"],
        ["uk-legacy-route", "https://www.blackrock.com/uk/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fblackrock-retail%2Fen-gb%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"],
        ["uk-prefixed-legacy", "https://www.blackrock.com/uk/individual/en/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fblackrock-retail%2Fen-gb%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"],
        ["pl-prefixed-legacy", "https://www.blackrock.com/pl/inwestorzy-indywidualni/pl/product-screener/product-screener-v3.1.jsn?dcrPath=%2Fblackrock-retail%2Fpl-pl%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"],
        ["new-server-api-uk", "https://www.blackrock.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data?siteName=one&language=en&country=uk&userType=individual&dcrPath=%2Fblackrock-retail%2Fen-gb%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"],
        ["new-server-api-gb", "https://www.blackrock.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data?siteName=one&language=en&country=gb&userType=individual&dcrPath=%2Fblackrock-retail%2Fen-gb%2Findividual%2Fproducts%2Fproduct-list&siteEntryPassthrough=true"]
      ] as const;
      const attempts: Array<Record<string, unknown>> = [];
      for (const [name, url] of candidateUrls) {
        const candidateResponse = await fetch(url, { headers: { Accept: "application/json", "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8", Referer: SOURCE_URL, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
        const candidateText = await candidateResponse.text();
        let parsed: Record<string, unknown> | null = null;
        try { parsed = JSON.parse(candidateText) as Record<string, unknown>; } catch { /* diagnostic only */ }
        const values = parsed ? Object.values(parsed) : [];
        const records = values.filter((value): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value));
        const countField = (field: string) => records.reduce<Record<string, number>>((counts, record) => { const value = record[field]; if (typeof value === "string" && value.trim()) counts[value] = (counts[value] ?? 0) + 1; return counts; }, {});
        attempts.push({ name, url, httpStatus: candidateResponse.status, contentType: candidateResponse.headers.get("content-type"), length: candidateText.length, preview: candidateText.slice(0, 900), topKeys: parsed ? Object.keys(parsed).slice(0, 20) : [], sample: values[0] ?? null, errors: parsed && Array.isArray(parsed.errors) ? parsed.errors : [], valueCount: values.length, ...(name === "new-server-api-pl" ? { sampleKeys: Object.keys(records[0] ?? {}), sampleFields: Object.fromEntries(["isin","fundName","localExchangeTicker","seriesBaseCurrency","domicile","investorClassName","productType","fundType","shareType","shareClassType","annualManagementCharges","totalFundSizeInMillions"].map(key => [key, records[0]?.[key] ?? null])), validIsinCount: records.filter(record => typeof record.isin === "string" && /^[A-Z]{2}[A-Z0-9]{10}$/.test(record.isin)).length, nameContainsETF: records.filter(record => typeof record.fundName === "string" && /\\bETF\\b/i.test(record.fundName)).length, nameContainsETC: records.filter(record => typeof record.fundName === "string" && /\\bETC\\b/i.test(record.fundName)).length, fundTypeCounts: countField("fundType"), productTypeCounts: countField("productType"), shareClassTypeCounts: countField("shareClassType"), shareTypeCounts: countField("shareType"), productViewCounts: records.reduce<Record<string, number>>((counts, record) => { if (Array.isArray(record.productView)) for (const view of record.productView) if (typeof view === "string") counts[view] = (counts[view] ?? 0) + 1; return counts; }, {}), etfRecords: records.filter(record => Array.isArray(record.productView) && record.productView.includes("etf")).length, etfValidIsins: records.filter(record => Array.isArray(record.productView) && record.productView.includes("etf") && typeof record.isin === "string" && /^[A-Z]{2}[A-Z0-9]{10}$/.test(record.isin)).length, isharesRecords: records.filter(record => Array.isArray(record.productView) && record.productView.includes("ishares")).length, isharesValidIsins: records.filter(record => Array.isArray(record.productView) && record.productView.includes("ishares") && typeof record.isin === "string" && /^[A-Z]{2}[A-Z0-9]{10}$/.test(record.isin)).length, isharesSample: records.find(record => Array.isArray(record.productView) && record.productView.includes("ishares")) ?? null, isharesSampleNames: records.filter(record => Array.isArray(record.productView) && record.productView.includes("ishares")).slice(0, 15).map(record => record.fundName ?? null), etfSample: records.find(record => Array.isArray(record.productView) && record.productView.includes("etf")) ?? null, sampleNames: records.slice(0, 8).map(record => record.fundName ?? null) } : {}) });
      }
      screenerDiagnostics = { attempts, dcrInput: html.match(/<input[^>]*class=["\'][^"\']*dcr-data[^"\']*["\'][^>]*>/i)?.[0] ?? null, siteNameContexts: [...html.matchAll(/.{0,100}siteName.{0,150}/gi)].slice(0, 10).map(m => m[0]), pageHints: [...html.matchAll(/.{0,100}(?:product-screener|dcrPath|data-dcr|product-list|screenerV3.1Api|product_screener_api|urlMap).{0,140}/gi)].slice(0, 30).map(m => m[0]) };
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
