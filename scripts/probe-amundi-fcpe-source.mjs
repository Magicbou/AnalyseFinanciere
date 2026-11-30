const sampleIsins = [
  "QS0009102334",
  "QS0009084227",
  "FR0014001B73"
];

const base = "https://www.amundi-ee.com/entr/ezjscore/call/ezjscamundibuzz::sfForwardFront::paramsList=service=ProxyProductSheetFront";
for (const isin of sampleIsins) {
  for (const tab of [2, 3]) {
    const url = `${base}&routeId=_FRA_fr-FR_849_${isin}_tab_${tab}?standalone=true`;
    const response = await fetch(url, {
      headers: {
        Accept: "text/html,application/json,application/xhtml+xml,*/*",
        "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE data verification)"
      },
      signal: AbortSignal.timeout(20000)
    });
    const text = await response.text();
    console.log(JSON.stringify({
      isin, tab, status: response.status, contentType: response.headers.get("content-type"),
      bytes: new TextEncoder().encode(text).length,
      prefix: text.slice(0, 900).replace(/\\s+/g, " ").slice(0, 900),
      hasDateTable: /\\d{2}\\/\\d{2}\\/\\d{4}/.test(text),
      hasPerformance: /1 an|3 ans|5 ans|Performance/i.test(text)
    }));
    if (!response.ok || text.length < 50) throw new Error(`Amundi FCPE source unavailable: ${isin} tab ${tab} HTTP ${response.status}`);
  }
}
