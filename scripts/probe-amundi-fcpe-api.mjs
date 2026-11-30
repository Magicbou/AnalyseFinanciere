const sampleIsin = "QS0009202746";
const baseUrl = "https://funds.amundi-ee.com/product-services/fdr/share/v3";
const headers = {
  Accept: "application/json, text/plain, */*",
  "Content-Type": "application/json",
  Origin: "https://www.amundi-ee.com",
  Referer: \`https://www.amundi-ee.com/epargnant/product/view/\${sampleIsin}\`,
  "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE source verification)"
};
const body = JSON.stringify({ fields: ["label", "isin", "shareCode", "navHistory"] });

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

async function postJson(url) {
  const response = await fetch(url, {
    method: "POST", headers, body, signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let payload = null;
  try { payload = JSON.parse(raw); } catch {}
  return { response, raw, payload };
}

// First ask Amundi to resolve the ISIN. Never infer a shareCode from another part.
const isinUrl = \`\${baseUrl}/isin/\${sampleIsin}\`;
const byIsin = await postJson(isinUrl);
const isinMatch = byIsin.payload ? findMatchingObject(byIsin.payload, sampleIsin) : null;
console.log(JSON.stringify({
  probe: "amundi-share-v3-isin",
  url: isinUrl,
  status: byIsin.response.status,
  contentType: byIsin.response.headers.get("content-type"),
  bytes: byIsin.raw.length,
  topLevelKeys: byIsin.payload && typeof byIsin.payload === "object" ? Object.keys(byIsin.payload) : [],
  returnedIsin: isinMatch?.isin ?? null,
  label: isinMatch?.label ?? null,
  shareCode: isinMatch?.shareCode ?? null,
  navHistoryCount: Array.isArray(isinMatch?.navHistory) ? isinMatch.navHistory.length : null,
  preview: byIsin.raw.slice(0, 1200)
}, null, 2));

let resolvedShareCode = typeof isinMatch?.shareCode === "string" ? isinMatch.shareCode : null;
let history = Array.isArray(isinMatch?.navHistory) ? isinMatch.navHistory : null;
let fullPayload = null;
if (resolvedShareCode && (!history || history.length === 0)) {
  const fullUrl = \`\${baseUrl}/full/\${encodeURIComponent(resolvedShareCode)}\`;
  const full = await postJson(fullUrl);
  fullPayload = full.payload;
  const fullMatch = full.payload ? findMatchingObject(full.payload, sampleIsin) : null;
  history = Array.isArray(fullMatch?.navHistory) ? fullMatch.navHistory : null;
  console.log(JSON.stringify({
    probe: "amundi-share-v3-full",
    url: fullUrl,
    status: full.response.status,
    contentType: full.response.headers.get("content-type"),
    bytes: full.raw.length,
    returnedIsin: fullMatch?.isin ?? null,
    label: fullMatch?.label ?? null,
    shareCode: fullMatch?.shareCode ?? null,
    navHistoryCount: Array.isArray(history) ? history.length : null,
    navHistorySample: history?.slice(0, 3) ?? null,
    preview: full.raw.slice(0, 1200)
  }, null, 2));
}

// Inspect the official page even if the ISIN resolver did not return a usable mapping.
const pageUrl = \`https://www.amundi-ee.com/epargnant/product/view/\${sampleIsin}\`;
const pageResponse = await fetch(pageUrl, {
  headers: { Accept: "text/html,application/xhtml+xml,*/*", "User-Agent": headers["User-Agent"] },
  redirect: "follow", signal: AbortSignal.timeout(20000)
});
const html = await pageResponse.text();
const pairPattern = /\b\d{6,8}-\d{6,8}\b/g;
const htmlPairs = [...new Set(html.match(pairPattern) ?? [])];
const scriptUrls = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
  .map(match => new URL(match[1], pageResponse.url))
  .filter(url => ["www.amundi-ee.com", "funds.amundi-ee.com"].includes(url.hostname))
  .slice(0, 30);
const scriptFindings = [];
for (const url of scriptUrls) {
  try {
    const asset = await fetch(url, { headers: { "User-Agent": headers["User-Agent"] }, signal: AbortSignal.timeout(15000) });
    if (!asset.ok) continue;
    const source = await asset.text();
    const pairs = [...new Set(source.match(pairPattern) ?? [])];
    if (pairs.length || /product-services\/fdr\/share|shareCode|navHistory/i.test(source)) {
      scriptFindings.push({
        url: url.toString(), bytes: source.length, pairs: pairs.slice(0, 30),
        mentionsShareApi: /product-services\/fdr\/share/i.test(source),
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

if (!resolvedShareCode && !history?.length) {
  throw new Error("Amundi n'a pas encore fourni de correspondance ISIN/shareCode exploitable. Aucune correspondance ne sera devinée.");
}
if (!history?.length) {
  throw new Error("Le code technique Amundi est résolu, mais aucune série navHistory n'a été renvoyée.");
}
console.log(JSON.stringify({
  result: "verified",
  isin: sampleIsin,
  shareCode: resolvedShareCode,
  observations: history.length,
  firstObservation: history[0],
  lastObservation: history.at(-1)
}, null, 2));
