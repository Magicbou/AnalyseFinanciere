const sampleIsins = ["QS0009102334", "QS0009084227", "FR0014001B73"];
const candidates = (isin) => {
  const product = [
    `https://www.amundi-ee.com/entr/product/view/${isin}`,
    `https://www.amundi-ee.com/epargnant/product/view/${isin}`,
    `https://www.ca-els.com/epargnant/product/view/${isin}`
  ];
  const route = (base, routeId, tab) =>
    `https://${base}/${routeId.path}/ezjscore/call/ezjscamundibuzz::sfForwardFront::paramsList=service=ProxyProductSheetFront&routeId=${routeId.prefix}${isin}_tab_${tab}?standalone=true`;
  const paths = [
    route("www.amundi-ee.com", {path:"entr",prefix:"_FRA_fr-FR_849_"}, 2),
    route("www.amundi-ee.com", {path:"epargnant",prefix:"_FRA_fr-FR_849_"}, 2),
    route("www.amundi-ee.com", {path:"psAmundiEEPart",prefix:"_fr-FR_745_"}, 3),
    route("www.ca-els.com", {path:"epargnant",prefix:"_FRA_fr-FR_849_"}, 2)
  ];
  return [...product, ...paths];
};
let successes = 0;
for (const isin of sampleIsins) {
  for (const url of candidates(isin)) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "text/html,application/json,application/xhtml+xml,*/*",
          Referer: `https://www.amundi-ee.com/entr/product/view/${isin}`,
          "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE source verification)"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(20000)
      });
      const body = await response.text();
      const html = body.slice(0, 4000);
      const result = {
        isin, url, status: response.status, finalUrl: response.url,
        contentType: response.headers.get("content-type"),
        bytes: new TextEncoder().encode(body).length,
        dateCount: (html.match(/[0-9]{2}\\/[0-9]{2}\\/[0-9]{4}/g) || []).length,
        hasPerformance: /1 an|3 ans|5 ans|Performance/i.test(html),
        hasNav: /valeur liquidative|valeurs liquidatives|\\bVL\\b/i.test(html),
        prefix: body.slice(0, 1200).replace(/\\s+/g, " ")
      };
      console.log(JSON.stringify(result));
      if (response.ok && body.length > 200 && (result.hasNav || result.hasPerformance || result.dateCount > 0)) successes++;
    } catch (error) {
      console.log(JSON.stringify({isin, url, error: error instanceof Error ? error.message : String(error)}));
    }
  }
}
if (!successes) throw new Error("Aucun chemin public testé n'a fourni de données FCPE exploitables.");
console.log(`Public FCPE page/service responses with data: ${successes}`);
