const sampleIsins = [
  "QS0009084227",
  "QS0009109305",
  "FR0014001DG3",
  "QS0009102334",
  "QS0009102326",
  "FR0014001AM7",
  "QS0009080720",
  "QS0009106012"
];

const sources = [
  {
    name: "amundi-fr-product",
    url: isin => `https://www.amundi.fr/fr_part/product/view/${isin}`,
    kind: "html"
  },
  {
    name: "caceis-validated-inventory",
    url: isin => `https://www.societegeneralegestion.fr/product-services/product-documents/document/v1/download/monthly-account-inv/${isin}/FRA/FRA?inline=`,
    kind: "pdf"
  },
  {
    name: "amundi-monthly-retail",
    url: isin => `https://www.amundi.fr/dl/doc/monthly-factsheet/${isin}/FRA/FRA/RETAIL/AMUNDI/20261031?inline=`,
    kind: "pdf"
  },
  {
    name: "amundi-monthly-institutional",
    url: isin => `https://www.amundi.fr/dl/doc/monthly-factsheet/${isin}/FRA/FRA/INSTITUTIONNEL/AMUNDI/20261031?inline=`,
    kind: "pdf"
  }
];

let htmlWithFinancialFields = 0;
let pdfSources = 0;
for (const isin of sampleIsins) {
  for (const source of sources) {
    try {
      const url = source.url(isin);
      const response = await fetch(url, {
        headers: {
          Accept: source.kind === "pdf" ? "application/pdf,*/*" : "text/html,application/xhtml+xml,*/*",
          "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE source verification)"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(20000)
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      const prefix = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 2000)));
      const isPdf = prefix.startsWith("%PDF-");
      const content = source.kind === "html" ? new TextDecoder().decode(bytes) : prefix;
      const hasNav = /valeur liquidative|valeurs liquidatives/i.test(content);
      const hasPerformance = /performance ytd|performances glissantes|performance annualis[eé]e/i.test(content);
      if (source.kind === "html" && response.ok && (hasNav || hasPerformance)) htmlWithFinancialFields++;
      if (source.kind === "pdf" && response.ok && isPdf) pdfSources++;
      console.log(JSON.stringify({
        isin, source: source.name, status: response.status, finalUrl: response.url,
        contentType: response.headers.get("content-type"), bytes: bytes.length, isPdf,
        hasNav, hasPerformance, prefix: prefix.slice(0, 360).replace(/\s+/g, " ")
      }));
    } catch (error) {
      console.log(JSON.stringify({
        isin, source: source.name,
        error: error instanceof Error ? error.message : String(error)
      }));
    }
  }
}
console.log(JSON.stringify({summary:{sampleCount:sampleIsins.length,htmlWithFinancialFields,pdfSources}}));
if (!htmlWithFinancialFields && !pdfSources) {
  throw new Error("Aucune source publique Amundi/CACEIS n'a renvoyé de donnée financière structurée sur l'échantillon.");
}
