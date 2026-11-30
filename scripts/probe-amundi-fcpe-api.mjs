const sample = {
  isin: "QS0009202746",
  shareCode: "6083763-4595827"
};
const apiUrl = `https://funds.amundi-ee.com/product-services/fdr/share/v3/full/${sample.shareCode}`;
const headers = {
  Accept: "application/json, text/plain, */*",
  "Content-Type": "application/json",
  Origin: "https://www.amundi-ee.com",
  Referer: `https://www.amundi-ee.com/epargnant/product/view/${sample.isin}`,
  "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE source verification)"
};

function findMatchingObject(value, isin, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return null;
  seen.add(value);
  if (!Array.isArray(value) && String(value.isin ?? "").toUpperCase() === isin) return value;
  for (const child of Object.values(value)) {
    const found = findMatchingObject(child, isin, seen);
    if (found) return found;
  }
  return null;
}

const response = await fetch(apiUrl, {
  method: "POST",
  headers,
  body: JSON.stringify({ fields: ["label", "isin", "shareCode", "navHistory"] }),
  signal: AbortSignal.timeout(30000)
});
const raw = await response.text();
console.log(JSON.stringify({
  probe: "amundi-share-v3",
  status: response.status,
  contentType: response.headers.get("content-type"),
  bytes: raw.length
}));
if (!response.ok) throw new Error(`Amundi share API HTTP ${response.status}: ${raw.slice(0, 500)}`);

let payload;
try { payload = JSON.parse(raw); }
catch { throw new Error(`Amundi share API returned non-JSON: ${raw.slice(0, 500)}`); }

const matching = findMatchingObject(payload, sample.isin);
const navHistory = matching?.navHistory;
console.log(JSON.stringify({
  topLevelKeys: Object.keys(payload),
  expectedIsin: sample.isin,
  returnedIsin: matching?.isin ?? null,
  label: matching?.label ?? null,
  shareCode: matching?.shareCode ?? null,
  navHistoryType: Array.isArray(navHistory) ? "array" : typeof navHistory,
  navHistoryCount: Array.isArray(navHistory) ? navHistory.length : null,
  navHistorySample: Array.isArray(navHistory) ? navHistory.slice(0, 3) : null,
  payloadPreview: JSON.stringify(payload).slice(0, 1800)
}, null, 2));
if (!matching || !Array.isArray(navHistory) || navHistory.length === 0) {
  throw new Error("L'API Amundi n'a pas renvoyé un historique de VL rattaché à l'ISIN attendu.");
}

// The product page is public, but may be rendered client-side. Inspect its HTML
// and same-provider scripts for the internal shareCode mapping without guessing IDs.
const pageUrl = `https://www.amundi-ee.com/epargnant/product/view/${sample.isin}`;
const pageResponse = await fetch(pageUrl, {
  headers: { Accept: "text/html,application/xhtml+xml,*/*", "User-Agent": headers["User-Agent"] },
  redirect: "follow",
  signal: AbortSignal.timeout(20000)
});
const html = await pageResponse.text();
const pairPattern = /\\b\\d{6,8}-\\d{6,8}\\b/g;
const htmlPairs = [...new Set(html.match(pairPattern) ?? [])];
const scriptUrls = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
  .map(match => new URL(match[1], pageResponse.url))
  .filter(url => url.hostname === "www.amundi-ee.com" || url.hostname === "funds.amundi-ee.com")
  .slice(0, 20);
const scriptFindings = [];
for (const url of scriptUrls) {
  try {
    const asset = await fetch(url, { headers: { "User-Agent": headers["User-Agent"] }, signal: AbortSignal.timeout(15000) });
    if (!asset.ok) continue;
    const source = await asset.text();
    const pairs = [...new Set(source.match(pairPattern) ?? [])];
    if (pairs.length || /product-services\\/fdr\\/share|shareCode|navHistory/i.test(source)) {
      scriptFindings.push({
        url: url.toString(),
        bytes: source.length,
        pairs: pairs.slice(0, 20),
        mentionsShareApi: /product-services\\/fdr\\/share/i.test(source),
        mentionsShareCode: /shareCode/i.test(source),
        mentionsNavHistory: /navHistory/i.test(source)
      });
    }
  } catch (error) {
    scriptFindings.push({ url: url.toString(), error: error instanceof Error ? error.message : String(error) });
  }
}
console.log(JSON.stringify({
  productPage: pageResponse.url,
  pageStatus: pageResponse.status,
  pageBytes: html.length,
  htmlPairs,
  scriptCount: scriptUrls.length,
  scriptFindings
}, null, 2));
