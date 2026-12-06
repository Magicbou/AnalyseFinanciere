import { readFile, writeFile } from "node:fs/promises";

const baseUrl = process.env.INVESTPILOT_BASE_URL || "https://analysefinanciere.boudas-pascal.workers.dev";
const packageVersion = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8")
).version;
const expectedVersion = process.env.INVESTPILOT_EXPECTED_VERSION || null;
const feeds = [
  { key: "health-control", path: "/api/health" },
  { key: "amundi-control", path: "/api/catalog/amundi" },
  { key: "bnp", path: "/api/catalog/bnp-paribas" }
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

const report = {
  checkedAt: new Date().toISOString(),
  baseUrl,
  packageVersion,
  expectedVersion,
  feeds: []
};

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
      if (!response.ok || typeof payload.version !== "string" || !payload.version.trim() || (expectedVersion && !entry.versionMatches)) {
        report.healthVersionCheck = "failed";
      } else {
        report.healthVersionCheck = "passed";
      }
    } else {
      const products = Array.isArray(payload.products) ? payload.products : [];
      const isins = products.map(p => String(p.isin || "").trim().toUpperCase());
      const valid = isins.filter(isValidIsin);
      const unique = new Set(isins);
      entry.status = payload.status || "unknown";
      entry.retrievedAt = payload.retrievedAt || null;
      entry.completeness = payload.completeness || "unspecified";
      entry.productCount = products.length;
      entry.uniqueIsinCount = unique.size;
      entry.validIsinCount = valid.length;
      entry.invalidIsinCount = isins.length - valid.length;
      entry.duplicateIsinRows = isins.length - unique.size;
      entry.coverage = {
        name: products.filter(p => typeof p.name === "string" && p.name.trim()).length,
        sourceUrl: products.filter(p => typeof p.sourceUrl === "string" && p.sourceUrl.startsWith("https://")).length,
        productUrl: products.filter(p => typeof (p.productUrl || p.officialProductUrl) === "string" && String(p.productUrl || p.officialProductUrl).startsWith("https://")).length,
        ticker: products.filter(p => typeof p.ticker === "string" && p.ticker.trim()).length,
        ter: products.filter(p => Number.isFinite(p.terPct)).length,
        shareCurrency: products.filter(p => typeof p.shareCurrency === "string" && /^[A-Z]{3}$/.test(p.shareCurrency)).length,
        nav: products.filter(p => p.nav !== null && p.nav !== undefined).length,
        performance1y: products.filter(p => p.performance1y !== null && p.performance1y !== undefined).length,
        srri: products.filter(p => p.srri !== null && p.srri !== undefined).length,
        avPeaEligibility: products.filter(p => p.avEligible !== undefined || p.peaEligible !== undefined).length
      };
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

await writeFile("live-issuer-feed-audit.json", JSON.stringify(report, null, 2));
console.log("Wrote live-issuer-feed-audit.json");
if (report.healthVersionCheck !== "passed") {
  console.error("Production health/version verification failed.");
  process.exitCode = 1;
}
