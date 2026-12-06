import { readFile, writeFile } from "node:fs/promises";

const baseUrl = process.env.INVESTPILOT_BASE_URL || "https://analysefinanciere.boudas-pascal.workers.dev";
const packageVersion = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
const expectedVersion = process.env.INVESTPILOT_EXPECTED_VERSION || null;
const feeds = [
  { key: "health-control", path: "/api/health" },
  { key: "amundi", path: "/api/catalog/amundi", shape: "products" },
  { key: "bnp", path: "/api/catalog/bnp-paribas", shape: "products" },
  { key: "fortuneo", path: "/api/catalog/fortuneo", shape: "products" },
  { key: "ishares", path: "/api/catalog/ishares", shape: "products" },
  { key: "xtrackers", path: "/api/catalog/xtrackers", shape: "products" },
  { key: "amundi-av", path: "/api/catalog/amundi-av", shape: "isins" },
  { key: "amundi-pea", path: "/api/catalog/amundi-pea", shape: "isins" }
];

function isValidIsin(value) {
  if (typeof value !== "string") return false;
  const isin = value.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) return false;
  const expanded = [...isin].map(c => /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c).join("");
  let sum = 0;
  for (let i = 0; i < expanded.length; i++) {
    let n = Number(expanded[expanded.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

const report = { checkedAt: new Date().toISOString(), baseUrl, packageVersion, expectedVersion, feeds: [] };
for (const feed of feeds) {
  const url = new URL(feed.path, baseUrl).toString();
  const entry = { key: feed.key, url, httpStatus: null, status: "unavailable" };
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "InvestPilot-independent-live-feed-audit/1.0" },
      signal: AbortSignal.timeout(25000)
    });
    entry.httpStatus = response.status;
    const payload = await response.json();
    if (feed.key === "health-control") {
      entry.status = payload.status || "unknown";
      entry.service = payload.service || null;
      entry.version = payload.version || null;
      entry.versionMatches = expectedVersion ? payload.version === expectedVersion : null;
      entry.timestamp = payload.timestamp || null;
      report.healthVersionCheck = response.ok && typeof payload.version === "string" && payload.version.trim() && (!expectedVersion || entry.versionMatches) ? "passed" : "failed";
    } else {
      const products = Array.isArray(payload.products) ? payload.products : [];
      const evidenceIsins = Array.isArray(payload.isins) ? payload.isins : [];
      const isins = (feed.shape === "isins" ? evidenceIsins : products.map(p => p.isin))
        .map(value => String(value || "").trim().toUpperCase());
      const valid = isins.filter(isValidIsin);
      const unique = new Set(isins);
      entry.status = payload.status || "unknown";
      entry.retrievedAt = payload.retrievedAt || null;
      entry.completeness = payload.completeness || "unspecified";
      entry.productCount = isins.length;
      entry.uniqueIsinCount = unique.size;
      entry.validIsinCount = valid.length;
      entry.invalidIsinCount = isins.length - valid.length;
      entry.duplicateIsinRows = isins.length - unique.size;
      const hasTer = p => Number.isFinite(p.terPct)
        || (typeof p.ongoingCharges === "string" && p.ongoingCharges.trim().length > 0);
      const hasNavDate = p => typeof p.navDate === "string"
        && (/^\d{4}-\d{2}-\d{2}$/.test(p.navDate) || /^\d{2}\/\d{2}\/\d{4}$/.test(p.navDate));
      entry.coverage = {
        name: products.filter(p => typeof p.name === "string" && p.name.trim()).length,
        sourceUrl: products.filter(p => typeof p.sourceUrl === "string" && p.sourceUrl.startsWith("https://")).length,
        productUrl: products.filter(p => typeof (p.productUrl || p.officialProductUrl) === "string" && String(p.productUrl || p.officialProductUrl).startsWith("https://")).length,
        ticker: products.filter(p => typeof p.ticker === "string" && p.ticker.trim()).length,
        ter: products.filter(hasTer).length,
        nav: products.filter(p => p.nav !== null && p.nav !== undefined).length,
        navDate: products.filter(hasNavDate).length,
        performance1y: products.filter(p => p.performance1y !== null && p.performance1y !== undefined).length,
        performance3y: products.filter(p => p.performance3y !== null && p.performance3y !== undefined).length,
        performance5y: products.filter(p => p.performance5y !== null && p.performance5y !== undefined).length,
        performance10y: products.filter(p => p.performance10y !== null && p.performance10y !== undefined).length,
        inlineEligibilityFields: products.filter(p => p.avEligible !== undefined || p.peaEligible !== undefined).length
      };
      entry.missingProductUrl = products.filter(p => !String(p.productUrl || p.officialProductUrl || "").startsWith("https://")).map(p => ({ isin: p.isin || null, name: p.name || null }));
      entry.missingSourceUrl = products.filter(p => !String(p.sourceUrl || "").startsWith("https://")).map(p => ({ isin: p.isin || null, name: p.name || null }));
      entry.missingNav = products.filter(p => p.nav === null || p.nav === undefined).map(p => ({ isin: p.isin || null, name: p.name || null }));
      entry.missingTer = products.filter(p => !hasTer(p)).map(p => ({ isin: p.isin || null, name: p.name || null }));
      entry.missingNavDate = products.filter(p => !hasNavDate(p)).map(p => ({ isin: p.isin || null, name: p.name || null }));
      entry.contractCounts = feed.key === "amundi-av" ? payload.contractCounts || null : undefined;
      entry.pageCount = payload.pageCount ?? null;
      entry.failedPageCount = payload.failedPageCount ?? null;
      entry.paginationTruncated = payload.paginationTruncated ?? null;
      entry.notice = typeof payload.notice === "string" ? payload.notice : null;
      entry.sourceError = payload.message || payload.reason || payload.upstreamStatus || null;
      if (!response.ok) entry.httpError = response.statusText;
    }
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
    if (feed.key === "health-control") report.healthVersionCheck = "failed";
  }
  report.feeds.push(entry);
  console.log(JSON.stringify(entry, null, 2));
}

const seed = JSON.parse(await readFile(new URL("../data/amundi-epargne-salariale-verified.json", import.meta.url), "utf8"));
const salaryProducts = seed.products ?? [];
const salaryResults = [];
let cursor = 0;
async function salaryWorker() {
  while (cursor < salaryProducts.length) {
    const product = salaryProducts[cursor++];
    const url = new URL("/api/fcpe/history", baseUrl);
    url.searchParams.set("isin", product.isin);
    const entry = { isin: product.isin, expectedName: product.name, httpStatus: null, status: "unavailable" };
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "InvestPilot-independent-FCPE-history-audit/1.0" },
        signal: AbortSignal.timeout(35000)
      });
      entry.httpStatus = response.status;
      const payload = await response.json();
      entry.status = payload.status || "unknown";
      entry.label = payload.label || null;
      entry.returnedLabel = payload.returnedLabel || null;
      entry.currency = payload.currency || null;
      entry.latestNav = payload.latestNav ?? null;
      entry.latestNavDate = payload.latestNavDate || null;
      entry.freshness = payload.freshness || null;
      entry.observationCount = payload.observationCount ?? 0;
      entry.performances = payload.performances || null;
      entry.sourcePortal = payload.source?.portal || payload.sourcePortal || null;
      entry.shareCodeAvailable = typeof payload.shareCodeAvailable === "boolean" ? payload.shareCodeAvailable : null;
      entry.navHistoryCount = Number.isInteger(payload.navHistoryCount) ? payload.navHistoryCount : null;
      entry.expectedName = payload.expectedName || null;
      entry.reason = payload.reason || payload.message || null;
      if (payload.status === "ok") {
        const normalize = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const identityMatches = typeof payload.label === "string" && normalize(payload.label).startsWith(normalize(product.name));
        const observations = Array.isArray(payload.observations) ? payload.observations : [];
        const historyValid = observations.length > 0 && observations.every(item =>
          /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.value)
          && item.value > 0 && item.currency === payload.currency
        );
        entry.identityMatches = identityMatches;
        entry.historyValid = historyValid;
        if (!identityMatches || !historyValid || !Number.isFinite(payload.latestNav) || payload.latestNav <= 0
          || payload.latestNavDate !== observations.at(-1)?.date) entry.status = "audit_invalid_payload";
      }
    } catch (error) {
      entry.error = error instanceof Error ? error.message : String(error);
    }
    salaryResults.push(entry);
  }
}
await Promise.all(Array.from({ length: Math.min(4, salaryProducts.length) }, () => salaryWorker()));
salaryResults.sort((a, b) => a.isin.localeCompare(b.isin));
const statusCounts = Object.fromEntries([...new Set(salaryResults.map(item => item.status))]
  .map(status => [status, salaryResults.filter(item => item.status === status).length]));
report.salaryHistory = {
  source: "Amundi Épargne Salariale public FCPE history endpoint",
  checkedProducts: salaryProducts.length,
  statusCounts,
  successfulHistories: salaryResults.filter(item => item.status === "ok" && item.identityMatches && item.historyValid).length,
  exceptions: salaryResults.filter(item => item.status !== "ok" || item.freshness === "stale").map(item => ({ isin: item.isin, expectedName: item.expectedName, status: item.status, label: item.label || null, returnedLabel: item.returnedLabel || null, sourcePortal: item.sourcePortal || null, shareCodeAvailable: item.shareCodeAvailable, navHistoryCount: item.navHistoryCount, httpStatus: item.httpStatus, latestNavDate: item.latestNavDate || null, freshness: item.freshness || null, reason: item.reason || null })),
  freshHistories: salaryResults.filter(item => item.status === "ok" && item.freshness === "fresh").length,
  staleHistories: salaryResults.filter(item => item.status === "ok" && item.freshness === "stale").length,
  results: salaryResults
};
console.log("Amundi FCPE history coverage", JSON.stringify(report.salaryHistory, null, 2));
await writeFile("live-issuer-feed-audit.json", JSON.stringify(report, null, 2));
console.log("Wrote live-issuer-feed-audit.json");
if (report.healthVersionCheck !== "passed") {
  console.error("Production health/version verification failed.");
  process.exitCode = 1;
}