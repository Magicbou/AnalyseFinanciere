import { writeFile } from "node:fs/promises";

const baseUrl = process.env.INVESTPILOT_BASE_URL || "https://analysefinanciere.boudas-pascal.workers.dev";
const feeds = [
  { key: "health-control", path: "/api/health" },
  { key: "amundi-control", path: "/api/catalog/amundi" },
  { key: "bnp", path: "/api/catalog/bnp-paribas" },
  { key: "ishares", path: "/api/catalog/ishares" },
  { key: "xtrackers", path: "/api/catalog/xtrackers" }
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
  feeds: []
};

for (const feed of feeds) {
  const url = new URL(feed.path, baseUrl).toString();
  const entry = { key: feed.key, url, httpStatus: null, status: "unavailable", productCount: 0 };
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "InvestPilot-independent-live-feed-audit/1.0" },
      signal: AbortSignal.timeout(25000)
    });
    entry.httpStatus = response.status;
    const payload = await response.json();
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
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
  }
  report.feeds.push(entry);
  console.log(JSON.stringify(entry, null, 2));
}

const upstreams = [
  { key: "ishares-upstream", url: "https://www.blackrock.com/es/profesionales/product-screener/product-screener-v3.1.jsn" },
  { key: "xtrackers-upstream", url: "https://etf.deutsche-am.com/en-be/product-finder/" }
];
report.upstreams = [];
for (const upstream of upstreams) {
  const result = { key: upstream.key, url: upstream.url, status: null, contentType: null, bytes: 0 };
  try {
    const response = await fetch(upstream.url, {
      headers: { accept: "application/json,text/html,application/xhtml+xml", "accept-language": "fr-FR,fr;q=0.9,en;q=0.8", "user-agent": "Mozilla/5.0 (compatible; InvestPilot-independent-live-feed-audit/1.0)" },
      signal: AbortSignal.timeout(25000)
    });
    result.status = response.status;
    result.contentType = response.headers.get("content-type");
    const body = await response.arrayBuffer();
    result.bytes = body.byteLength;
    result.sample = new TextDecoder().decode(body.slice(0, 180)).replace(/\\s+/g, " ");
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  report.upstreams.push(result);
  console.log(JSON.stringify(result, null, 2));
}
await writeFile("live-issuer-feed-audit.json", JSON.stringify(report, null, 2));
console.log("Wrote live-issuer-feed-audit.json");
