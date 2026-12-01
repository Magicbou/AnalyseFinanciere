import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = resolve(root, "data/amundi-epargne-salariale-verified.json");
const outputArg = process.argv.find((arg, index) => process.argv[index - 1] === "--output");
const summaryOutputArg = process.argv.find((arg, index) => process.argv[index - 1] === "--summary-output");
const outputPath = resolve(outputArg ?? resolve(root, "data/amundi-epargne-salariale-history.json"));
const summaryOutputPath = resolve(summaryOutputArg ?? resolve(root, "data/amundi-epargne-salariale-history-summary.json"));
const apiBase = "https://funds.amundi-ee.com/product-services/fdr/share/v3";
const fields = ["label", "isin", "shareCode", "navHistory"];
const headers = {
  Accept: "application/json, text/plain, */*",
  "Content-Type": "application/json",
  Origin: "https://www.amundi-ee.com",
  "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE history verification)"
};
const body = JSON.stringify({ fields });
const fetchedAt = new Date().toISOString();

function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ").trim().toUpperCase();
}

function findMatchingObjects(value, isin, matches = [], seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return matches;
  seen.add(value);
  const isinEntry = Object.entries(value).find(([key]) => key.toLowerCase() === "isin");
  if (!Array.isArray(value) && String(isinEntry?.[1] ?? "").toUpperCase() === isin) matches.push(value);
  for (const child of Object.values(value)) findMatchingObjects(child, isin, matches, seen);
  return matches;
}

function isRealIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysBetween(left, right) {
  return Math.round((Date.parse(right + "T00:00:00Z") - Date.parse(left + "T00:00:00Z")) / 86400000);
}

function calculatePerformance(observations, years) {
  if (observations.length < 2) return null;
  const end = observations.at(-1);
  const target = new Date(end.date + "T00:00:00.000Z");
  target.setUTCFullYear(target.getUTCFullYear() - years);
  const targetIso = target.toISOString().slice(0, 10);
  let start = null;
  for (const point of observations) {
    if (point.date <= targetIso) start = point;
    else break;
  }
  if (!start) return null;
  const targetGapDays = daysBetween(start.date, targetIso);
  if (targetGapDays < 0 || targetGapDays > 10) return null;
  const elapsedDays = daysBetween(start.date, end.date);
  if (elapsedDays <= 0 || start.value <= 0 || end.value <= 0) return null;
  const cumulativePct = (end.value / start.value - 1) * 100;
  const annualizedPct = (Math.pow(end.value / start.value, 365.2425 / elapsedDays) - 1) * 100;
  return {
    years,
    startDate: start.date,
    endDate: end.date,
    elapsedDays,
    targetDate: targetIso,
    targetGapDays,
    cumulativePct: Number(cumulativePct.toFixed(8)),
    annualizedPct: Number(annualizedPct.toFixed(8)),
    method: "Variation calculée sur les deux VL officielles observées ; point de départ antérieur ou égal à l'anniversaire, écart maximal 10 jours ; aucune interpolation."
  };
}

async function fetchWithRetry(url, refererUrl, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { ...headers, Origin: new URL(refererUrl).origin, Referer: refererUrl },
        body,
        signal: AbortSignal.timeout(30000)
      });
      const raw = await response.text();
      if (!response.ok) {
        const error = new Error("HTTP " + response.status + ": " + raw.slice(0, 300));
        if (response.status < 500 && response.status !== 429) throw error;
        lastError = error;
      } else {
        try {
          return JSON.parse(raw);
        } catch {
          throw new Error("Réponse Amundi non JSON: " + raw.slice(0, 300));
        }
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 500 * attempt));
  }
  throw lastError ?? new Error("Échec de la requête Amundi.");
}

function verifyProduct(product, payload) {
  const matches = findMatchingObjects(payload, product.isin);
  if (matches.length !== 1) {
    const topLevelRecords = Array.isArray(payload) ? payload : Object.values(payload ?? {});
    const sampleRecords = topLevelRecords.filter(item => item && typeof item === "object").slice(0, 5).map(item => ({
      keys: Object.keys(item),
      isin: item.isin ?? item.ISIN ?? null,
      label: item.label ?? item.name ?? null,
      shareCode: item.shareCode ?? null
    }));
    return {
      status: "unverified",
      isin: product.isin,
      expectedName: product.name,
      expectedShareClass: product.shareClass ?? null,
      reason: matches.length === 0 ? "ISIN absent de la réponse Amundi." : "Plusieurs objets Amundi portent le même ISIN.",
      payloadType: Array.isArray(payload) ? "array" : typeof payload,
      payloadKeys: payload && typeof payload === "object" && !Array.isArray(payload) ? Object.keys(payload) : [],
      sampleRecords,
      observations: []
    };
  }
  const share = matches[0];
  const label = String(share.label ?? "").trim();
  if (!label || !normalize(label).startsWith(normalize(product.name))) {
    return { status: "unverified", isin: product.isin, expectedName: product.name, expectedShareClass: product.shareClass ?? null, reason: "Libellé Amundi différent du fonds/part attendu.", label: label || null, observations: [] };
  }
  if (!share.shareCode || !Array.isArray(share.navHistory) || share.navHistory.length === 0) {
    return { status: "unverified", isin: product.isin, expectedName: product.name, expectedShareClass: product.shareClass ?? null, reason: "Code technique ou historique VL absent.", label, shareCode: share.shareCode ?? null, observations: [] };
  }

  const currencies = new Set();
  const observationsByDate = new Map();
  const invalidRows = [];
  const conflictingDuplicates = [];
  let duplicateRowsRemoved = 0;
  for (const item of share.navHistory) {
    const date = item?.date;
    const value = Number(item?.value);
    const currency = String(item?.currency?.iso3Code ?? "").toUpperCase();
    if (!isRealIsoDate(date) || !Number.isFinite(value) || value <= 0 || !/^[A-Z]{3}$/.test(currency)) {
      invalidRows.push({ date: date ?? null, value: item?.value ?? null, currency: currency || null });
      continue;
    }
    currencies.add(currency);
    const observation = { date, value, currency };
    const existing = observationsByDate.get(date);
    if (!existing) observationsByDate.set(date, observation);
    else if (existing.value === value && existing.currency === currency) duplicateRowsRemoved++;
    else conflictingDuplicates.push({ date, first: existing, duplicate: observation });
  }

  if (invalidRows.length) {
    return { status: "unverified", isin: product.isin, expectedName: product.name, expectedShareClass: product.shareClass ?? null, reason: "Au moins une observation contient une date, une VL ou une devise invalide.", label, shareCode: String(share.shareCode), rawObservationCount: share.navHistory.length, invalidObservationCount: invalidRows.length, observations: [] };
  }
  const expectedCurrency = String(product.currency ?? "").toUpperCase();
  if (currencies.size !== 1 || (expectedCurrency && !currencies.has(expectedCurrency))) {
    return { status: "unverified", isin: product.isin, expectedName: product.name, expectedShareClass: product.shareClass ?? null, reason: expectedCurrency && currencies.size === 1 && !currencies.has(expectedCurrency) ? "La devise renvoyée par Amundi ne correspond pas à la devise du référentiel." : "Devise absente ou incohérente dans l'historique.", label, shareCode: String(share.shareCode), expectedCurrency: expectedCurrency || null, currencies: [...currencies], observations: [] };
  }

  if (conflictingDuplicates.length) {
    return {
      status: "unverified",
      isin: product.isin,
      expectedName: product.name,
      expectedShareClass: product.shareClass ?? null,
      reason: "Plusieurs VL différentes sont publiées pour une même date.",
      label,
      shareCode: String(share.shareCode),
      conflictingDuplicateSamples: conflictingDuplicates.slice(0, 5),
      observations: []
    };
  }

  const observations = [...observationsByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const latest = observations.at(-1);
  const first = observations[0];
  const latestNavAgeDays = daysBetween(latest.date, fetchedAt.slice(0, 10));
  if (latestNavAgeDays < 0) {
    return { status: "unverified", isin: product.isin, expectedName: product.name, expectedShareClass: product.shareClass ?? null, reason: "La dernière VL est datée dans le futur.", label, shareCode: String(share.shareCode), observations: [] };
  }
  const freshness = latestNavAgeDays <= 30 ? "fresh" : "stale";
  const performances = {
    oneYear: calculatePerformance(observations, 1),
    threeYears: calculatePerformance(observations, 3),
    fiveYears: calculatePerformance(observations, 5)
  };
  return {
    status: "verified",
    isin: product.isin,
    expectedName: product.name,
    label,
    expectedShareClass: product.shareClass ?? null,
    shareCode: String(share.shareCode),
    currency: [...currencies][0],
    latestNav: latest.value,
    latestNavDate: latest.date,
    latestNavAgeDays,
    freshness,
    firstNavDate: first.date,
    observationCount: observations.length,
    duplicateRowsRemoved,
    rawObservationCount: share.navHistory.length,
    performances,
    observations
  };
}

async function mapLimit(items, limit, callback) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await callback(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

const seed = JSON.parse(await readFile(seedPath, "utf8"));
if (!Array.isArray(seed.products) || seed.products.length !== 68) {
  throw new Error("Le référentiel FCPE attendu doit contenir exactement 68 parts ; reçu: " + seed.products?.length);
}
const uniqueIsins = new Set(seed.products.map(product => product.isin));
if (uniqueIsins.size !== seed.products.length) throw new Error("ISIN dupliqués dans le référentiel FCPE.");

const results = await mapLimit(seed.products, 4, async product => {
  try {
    const apiUrl = apiBase + "/isin/" + encodeURIComponent(product.isin);
    const amundiReferer = "https://www.amundi-ee.com/epargnant/product/view/" + product.isin;
    const primaryPayload = await fetchWithRetry(apiUrl, amundiReferer);
    const primaryResult = verifyProduct(product, primaryPayload);
    if (primaryResult.status !== "unverified" || primaryResult.reason !== "ISIN absent de la réponse Amundi.") {
      return { ...primaryResult, sourcePortal: "amundi-ee.com" };
    }

    // PER CA share classes are distributed through the Crédit Agricole portal.
    // Retry the same exact ISIN against the same public Amundi API with that portal as origin.
    const caElsReferer = "https://www.ca-els.com/epargnant/product/view/" + product.isin;
    const caElsPayload = await fetchWithRetry(apiUrl, caElsReferer);
    const caElsResult = verifyProduct(product, caElsPayload);
    if (caElsResult.status === "verified") return { ...caElsResult, sourcePortal: "ca-els.com" };
    return {
      ...primaryResult,
      fallbackPortalAttempted: "ca-els.com",
      fallbackReason: caElsResult.reason ?? caElsResult.status
    };
  } catch (error) {
    return {
      status: "unavailable",
      isin: product.isin,
      expectedName: product.name,
      expectedShareClass: product.shareClass ?? null,
      reason: error instanceof Error ? error.message : String(error),
      observations: []
    };
  }
});

const verified = results.filter(item => item.status === "verified").length;
const output = {
  schemaVersion: 1,
  generatedAt: fetchedAt,
  provider: "Amundi Épargne Salariale",
  source: apiBase + "/isin/{ISIN}",
  sourcePortals: ["amundi-ee.com", "ca-els.com"],
  methodology: "Correspondance demandée à Amundi par ISIN ; validation du libellé et du code technique renvoyés ; observations conservées uniquement si date ISO, VL positive et devise unique sont valides. Performances calculées à partir des VL officielles, sans interpolation.",
  total: results.length,
  coverage: {
    verified,
    unavailable: results.filter(item => item.status === "unavailable").length,
    unverified: results.filter(item => item.status === "unverified").length
  },
  products: results
};
await writeFile(outputPath, JSON.stringify(output, null, 2) + "\n", "utf8");
const summaryProducts = results.map(item => item.status === "verified" ? ({
  isin: item.isin,
  status: "verified",
  label: item.label,
  shareCode: item.shareCode,
  sourcePortal: item.sourcePortal ?? "amundi-ee.com",
  currency: item.currency,
  latestNav: item.latestNav,
  latestNavDate: item.latestNavDate,
  latestNavAgeDays: item.latestNavAgeDays,
  freshness: item.freshness,
  firstNavDate: item.firstNavDate,
  observationCount: item.observationCount,
  duplicateRowsRemoved: item.duplicateRowsRemoved,
  performances: item.performances
}) : ({
  isin: item.isin,
  status: item.status,
  expectedName: item.expectedName,
  expectedShareClass: item.expectedShareClass,
  reason: item.reason,
  label: item.label ?? null,
  fallbackPortalAttempted: item.fallbackPortalAttempted ?? null,
  fallbackReason: item.fallbackReason ?? null
}));
const summary = {
  schemaVersion: 1,
  generatedAt: fetchedAt,
  provider: "Amundi Épargne Salariale",
  source: apiBase + "/isin/{ISIN}",
  sourcePortals: ["amundi-ee.com", "ca-els.com"],
  freshnessRule: "VL récente si la date de la dernière observation est à 30 jours ou moins de la date de collecte ; sinon historique vérifié mais VL ancienne.",
  total: summaryProducts.length,
  coverage: {
    verified,
    fresh: summaryProducts.filter(item => item.status === "verified" && item.freshness === "fresh").length,
    stale: summaryProducts.filter(item => item.status === "verified" && item.freshness === "stale").length,
    unavailable: output.coverage.unavailable,
    unverified: output.coverage.unverified
  },
  products: summaryProducts
};
await writeFile(summaryOutputPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
  output: outputPath,
  summaryOutput: summaryOutputPath,
  total: output.total,
  coverage: summary.coverage,
  verifiedExamples: results.filter(item => item.status === "verified").slice(0, 5).map(item => ({
    isin: item.isin, label: item.label, shareCode: item.shareCode,
    currency: item.currency, latestNav: item.latestNav,
    latestNavDate: item.latestNavDate, freshness: item.freshness, observationCount: item.observationCount,
    oneYear: item.performances.oneYear
  })),
  unavailableExamples: results.filter(item => item.status !== "verified").slice(0, 12).map(item => ({
    isin: item.isin, status: item.status, reason: item.reason
  }))
}, null, 2));
if (verified === 0) throw new Error("Aucun FCPE n'a passé les contrôles d'identité et d'historique.");
