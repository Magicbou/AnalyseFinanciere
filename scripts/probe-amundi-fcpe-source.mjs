const sampleIsins = ["QS0009102334", "QS0009084227", "FR0014001B73"];
const terms = [
  "ezjscore", "ProxyProductSheetFront", "object_graphiquehistovl", "graphiquehistovl",
  "fpPerfglissanteclassique", "GLB_ProductId", "productId", "ISIN", "api/",
  "drupalSettings", "window.settings", "chartData", "NAV", "valeurLiquidative",
  "Valeur liquidative", "Performances", "tab_2", "tab_3", "Ajax"
];
for (const isin of sampleIsins) {
  const url = `https://www.amundi-ee.com/epargnant/product/view/${isin}`;
  const response = await fetch(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml,*/*",
      "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE source verification)"
    },
    signal: AbortSignal.timeout(20000)
  });
  const html = await response.text();
  const scripts = [...html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/gi)].map(match => match[1]);
  const matches = [];
  for (const term of terms) {
    const index = html.toLowerCase().indexOf(term.toLowerCase());
    if (index >= 0) matches.push({term, snippet: html.slice(Math.max(0, index - 180), Math.min(html.length, index + 420)).replace(/\s+/g, " ")});
  }
  console.log(JSON.stringify({
    isin, status: response.status, finalUrl: response.url, bytes: html.length,
    title: html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1] ?? null,
    scripts, matches
  }));
  if (!response.ok || html.length < 5000) throw new Error(`Public Amundi factsheet unavailable for ${isin}: HTTP ${response.status}`);
}
