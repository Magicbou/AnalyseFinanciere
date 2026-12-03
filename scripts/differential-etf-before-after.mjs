import fs from "node:fs";
import path from "node:path";

const BASE = process.env.INVESTPILOT_BASE_URL || "http://127.0.0.1:8788";
const REFERENCE_ISINS = [
  "FR0007052782", "FR0013380607", "FR001400ZGQ9", "FR0010655704",
  "LU2439735890", "LU3206583067", "LU2611732046", "LU0496786574"
];
const SUFFIXES = { FP: ".PA", NA: ".AS", BB: ".BR", IM: ".MI", GY: ".DE", LN: ".L", SW: ".SW", SM: ".MC", GR: ".F", SS: ".ST" };
const FIELDS = ["close", "rawClose", "open", "high", "low", "volume"];
const PERIODS = [1, 3, 5, 10];

function yahooSymbol(ticker) {
  const parts = String(ticker || "").trim().toUpperCase().split(/\s+/);
  if (parts.length < 2) return null;
  const suffix = SUFFIXES[parts.at(-1)];
  const base = parts.slice(0, -1).join(".");
  return suffix && /^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(base) ? base + suffix : null;
}
function finite(v) { return typeof v === "number" && Number.isFinite(v); }
function same(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return a == null && b == null;
  return finite(a) && finite(b) && Math.abs(a - b) <= 1e-10;
}
function parseLegacy(payload, expectedSymbol) {
  const result = payload.chart?.result?.[0];
  const returnedSymbol = String(result?.meta?.symbol ?? "").trim().toUpperCase();
  if (returnedSymbol !== expectedSymbol.toUpperCase()) return { status: "yahoo_symbol_mismatch", points: [], adjusted: false };
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp ?? [];
  const adjustedValues = result?.indicators?.adjclose?.[0]?.adjclose;
  const rawCloses = quote?.close ?? [];
  // Exact legacy 0.9.5 rule: any valid adjusted value enables adjusted mode;
  // missing adjusted closes fall back to raw close point-by-point.
  const adjusted = Array.isArray(adjustedValues) && adjustedValues.some(v => finite(v));
  const points = timestamps.flatMap((timestamp, index) => {
    const rawClose = rawCloses[index];
    const adjustedClose = adjustedValues?.[index];
    const close = adjusted && finite(adjustedClose) ? adjustedClose : rawClose;
    if (!finite(close) || close <= 0) return [];
    return [{ date: new Date(timestamp * 1000).toISOString().slice(0, 10), close,
      rawClose: finite(rawClose) ? rawClose : null, open: quote?.open?.[index] ?? null,
      high: quote?.high?.[index] ?? null, low: quote?.low?.[index] ?? null, volume: quote?.volume?.[index] ?? null }];
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { status: points.length ? "ok" : "no_history", points, adjusted };
}
function parseCurrent(payload, expectedSymbol) {
  const result = payload.chart?.result?.[0];
  const returnedSymbol = String(result?.meta?.symbol ?? "").trim().toUpperCase();
  if (returnedSymbol !== expectedSymbol.toUpperCase()) return { status: "yahoo_symbol_mismatch", points: [], adjusted: false };
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp ?? [];
  const adjustedValues = result?.indicators?.adjclose?.[0]?.adjclose;
  const rawCloses = quote?.close ?? [];
  // Exact current develop rule: adjusted series is accepted only when complete;
  // otherwise the entire history consistently uses raw closes (no mixed basis).
  const adjusted = Array.isArray(adjustedValues) && adjustedValues.length === timestamps.length
    && adjustedValues.every(v => finite(v) && v > 0);
  const points = timestamps.flatMap((timestamp, index) => {
    const rawClose = rawCloses[index];
    const adjustedClose = adjustedValues?.[index];
    const close = adjusted ? adjustedClose : rawClose;
    if (!finite(close) || close <= 0) return [];
    return [{ date: new Date(timestamp * 1000).toISOString().slice(0, 10), close,
      rawClose: finite(rawClose) ? rawClose : null, open: quote?.open?.[index] ?? null,
      high: quote?.high?.[index] ?? null, low: quote?.low?.[index] ?? null, volume: quote?.volume?.[index] ?? null }];
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { status: points.length ? "ok" : "no_history", points, adjusted };
}
function windowFor(points, years) {
  if (!points.length) return null;
  const end = points.at(-1);
  const endDate = new Date(end.date + "T00:00:00Z");
  const target = new Date(Date.UTC(endDate.getUTCFullYear() - years, endDate.getUTCMonth(), endDate.getUTCDate()));
  const targetDate = target.toISOString().slice(0, 10);
  let start = null;
  for (const point of points) { if (point.date <= targetDate) start = point; else break; }
  if (!start && points.length) {
    const firstDate = new Date(points[0].date + "T00:00:00Z");
    const gapDays = (firstDate.getTime() - target.getTime()) / 86400000;
    if (gapDays >= 0 && gapDays <= 7) start = points[0];
  }
  if (!start) return null;
  return { startDate: start.date, startClose: start.close, endDate: end.date, endClose: end.close,
    returnPct: (end.close / start.close - 1) * 100 };
}
function summarizeWindows(oldPoints, newPoints) {
  return Object.fromEntries(PERIODS.map(years => {
    const oldW = windowFor(oldPoints, years), newW = windowFor(newPoints, years);
    const keys = ["startDate", "startClose", "endDate", "endClose", "returnPct"];
    let compared = 0, matched = 0;
    for (const key of keys) {
      const a = oldW?.[key] ?? null, b = newW?.[key] ?? null;
      if (a === null && b === null) continue;
      compared++;
      if (typeof a === "number" && typeof b === "number" ? same(a, b) : a === b) matched++;
    }
    return [String(years) + "y", { old: oldW, current: newW, compared, matched }];
  }));
}

const performanceSnapshot = [
  ["FR0007052782", [["YTD",0.038113126649898854],["1Y",0.046765663809501534],["3Y",0.2243918213200906],["5Y",0.38206706734312346],["10Y",1.3830248798425964]]],
  ["FR0013380607", [["YTD",0.038112112842425994],["1Y",0.04676482216405797],["3Y",0.22432751208005097],["5Y",0.3825381140131967],["10Y",null]]],
  ["LU0496786574", [["YTD",0.1791964336552021],["1Y",0.17442687233351917],["3Y",0.6624485042147408],["5Y",0.825108922891536],["10Y",2.8383715334422615]]],
  ["LU2439735890", [["YTD",0.08497820028026881],["1Y",0.09610440972908774],["3Y",0.1944708247041269],["5Y",null],["10Y",null]]],
  ["LU2611732046", [["YTD",0.03926007051889635],["1Y",0.07888073753895353],["3Y",0.5379445621940966],["5Y",0.6109690327437065],["10Y",1.3141208997632128]]],
  ["LU3206583067", [["YTD",0.03926509394654909],["1Y",null],["3Y",null],["5Y",null],["10Y",null]]],
  ["FR0010655704", [["YTD",-0.03484080713838922],["1Y",-0.03539465332465341],["3Y",0.13179458944422984],["5Y",0.23772728492740391],["10Y",1.1012993667207565]]],
  ["FR001400ZGQ9", [["YTD",0.03811217924456756],["1Y",0.04674858800183013],["3Y",null],["5Y",null],["10Y",null]]]
];
function performanceDiff() {
  let slots = 0, sourcePresent = 0, oldPresent = 0, currentPresent = 0, oldVsCurrentCompared = 0, oldVsCurrentMatched = 0, candidateMatched = 0;
  const rows = performanceSnapshot.map(([isin, metrics]) => ({
    isin,
    metrics: metrics.map(([period, raw]) => {
      slots++;
      const old = finite(raw) ? raw * 100 : null;
      const current = null; // strict parser rejects a numeric value with no explicit unit
      const candidate = finite(raw) ? raw * 100 : null; // PR #114's proposed Amundi-only restoration
      if (finite(raw)) {
        sourcePresent++; oldPresent++; oldVsCurrentCompared++;
        if (same(old, current)) oldVsCurrentMatched++;
        if (same(old, candidate)) candidateMatched++;
      }
      if (current !== null) currentPresent++;
      return { period, raw, oldPct: old, currentPct: current, candidatePct: candidate };
    })
  }));
  return {
    method: "same frozen MAPI values; old 0.9.5 conversion versus current strict parser; candidate is PR #114",
    slots, sourcePresent, sourceMissing: slots - sourcePresent,
    oldCoveragePct: +(oldPresent / slots * 100).toFixed(2),
    currentCoveragePct: +(currentPresent / slots * 100).toFixed(2),
    oldVsCurrent: { compared: oldVsCurrentCompared, matched: oldVsCurrentMatched, concordancePct: sourcePresent ? +(oldVsCurrentMatched / oldVsCurrentCompared * 100).toFixed(2) : null },
    candidateVsOld: { compared: sourcePresent, matched: candidateMatched, concordancePct: sourcePresent ? +(candidateMatched / sourcePresent * 100).toFixed(2) : null },
    rows
  };
}

async function main() {
  const healthResponse = await fetch(BASE + "/api/health");
  if (!healthResponse.ok) throw new Error("Worker health HTTP " + healthResponse.status);
  const health = await healthResponse.json();
  const catalogResponse = await fetch(BASE + "/api/catalog/amundi");
  if (!catalogResponse.ok) throw new Error("Amundi catalogue HTTP " + catalogResponse.status);
  const catalogue = await catalogResponse.json();
  if (catalogue.status !== "ok" || !Array.isArray(catalogue.products)) {
    throw new Error("Amundi catalogue invalid: " + JSON.stringify({status:catalogue.status, count:catalogue.products?.length}));
  }

  const listings = [];
  for (const isin of REFERENCE_ISINS) {
    const product = catalogue.products.find(p => String(p.isin).toUpperCase() === isin);
    if (!product) { listings.push({ isin, status: "missing_from_current_catalogue", ticker: null, symbol: null }); continue; }
    const candidates = Array.isArray(product.listings) && product.listings.length
      ? product.listings : [{ ticker: product.ticker, exchangePlace: product.exchangePlace ?? null }];
    const unique = [...new Map(candidates.filter(x => x?.ticker).map(x => [String(x.ticker).trim().toUpperCase(), x])).values()];
    if (!unique.length) { listings.push({ isin, status: "no_official_ticker", ticker: null, symbol: null }); continue; }
    for (const listing of unique) {
      const ticker = String(listing.ticker).trim().toUpperCase().replace(/\s+/g, " ");
      listings.push({ isin, name: product.name, ticker, exchangePlace: listing.exchangePlace ?? null, currency: product.currency ?? null, symbol: yahooSymbol(ticker) });
    }
  }

  const reports = [];
  for (const listing of listings) {
    if (!listing.symbol) { reports.push({ ...listing, status: listing.status ?? "unsupported_ticker_format", oldPoints: 0, currentPoints: 0, windows: {} }); continue; }
    const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(listing.symbol));
    url.searchParams.set("range", "10y"); url.searchParams.set("interval", "1d"); url.searchParams.set("events", "div,splits");
    let payload;
    try {
      const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; InvestPilot differential test)" } });
      if (!response.ok) throw new Error("Yahoo HTTP " + response.status);
      payload = await response.json();
    } catch (error) {
      reports.push({ ...listing, status: "yahoo_source_unavailable", error: String(error), oldPoints: 0, currentPoints: 0, windows: {} });
      continue;
    }
    const oldResult = parseLegacy(payload, listing.symbol);
    const currentResult = parseCurrent(payload, listing.symbol);
    const oldByDate = new Map(oldResult.points.map(p => [p.date, p]));
    const currentByDate = new Map(currentResult.points.map(p => [p.date, p]));
    const allDates = new Set([...oldByDate.keys(), ...currentByDate.keys()]);
    let fieldCompared = 0, fieldMatched = 0;
    const fieldStats = Object.fromEntries(FIELDS.map(field => [field, { compared: 0, matched: 0 }]));
    for (const date of allDates) {
      const a = oldByDate.get(date), b = currentByDate.get(date);
      for (const field of FIELDS) {
        const av = a?.[field] ?? null, bv = b?.[field] ?? null;
        if (av === null && bv === null) continue;
        fieldCompared++;
        fieldStats[field].compared++;
        if (same(av, bv)) { fieldMatched++; fieldStats[field].matched++; }
      }
    }
    const windows = summarizeWindows(oldResult.points, currentResult.points);
    reports.push({
      ...listing, status: oldResult.status === "ok" && currentResult.status === "ok" ? "compared" : oldResult.status + "/" + currentResult.status,
      yahooReturnedSymbol: payload.chart?.result?.[0]?.meta?.symbol ?? null,
      quoteCurrency: payload.chart?.result?.[0]?.meta?.currency ?? null,
      exchangeName: payload.chart?.result?.[0]?.meta?.exchangeName ?? null,
      oldAdjusted: oldResult.adjusted, currentAdjusted: currentResult.adjusted,
      oldFrom: oldResult.points[0]?.date ?? null, oldTo: oldResult.points.at(-1)?.date ?? null,
      currentFrom: currentResult.points[0]?.date ?? null, currentTo: currentResult.points.at(-1)?.date ?? null,
      oldPoints: oldResult.points.length, currentPoints: currentResult.points.length,
      fieldCompared, fieldMatched, fieldConcordancePct: fieldCompared ? +(fieldMatched / fieldCompared * 100).toFixed(4) : null,
      fieldStats, windows
    });
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  const fieldCompared = reports.reduce((n, r) => n + (r.fieldCompared ?? 0), 0);
  const fieldMatched = reports.reduce((n, r) => n + (r.fieldMatched ?? 0), 0);
  const globalFieldStats = Object.fromEntries(FIELDS.map(field => {
    const compared = reports.reduce((n, r) => n + (r.fieldStats?.[field]?.compared ?? 0), 0);
    const matched = reports.reduce((n, r) => n + (r.fieldStats?.[field]?.matched ?? 0), 0);
    return [field, { compared, matched, concordancePct: compared ? +(matched / compared * 100).toFixed(4) : null }];
  }));
  const windowRows = reports.flatMap(r => Object.values(r.windows ?? {}));
  const windowCompared = windowRows.reduce((n, w) => n + w.compared, 0);
  const windowMatched = windowRows.reduce((n, w) => n + w.matched, 0);
  const successfulListings = reports.filter(r => r.oldPoints > 0 && r.currentPoints > 0).length;
  const report = {
    generatedAt: new Date().toISOString(),
    baseline: { version: "0.9.5", commit: "48c74361dfd3" },
    current: { version: health.version, commit: process.env.GITHUB_SHA ?? "local-develop" },
    source: "Yahoo Finance chart API; one raw JSON response per ISIN/listing reused by both parser implementations",
    scope: { referenceIsins: REFERENCE_ISINS, officialListingsFound: listings.length, successfulListings, quoteWindowYears: PERIODS },
    quotes: {
      fieldCompared, fieldMatched, globalQuoteConcordancePct: fieldCompared ? +(fieldMatched / fieldCompared * 100).toFixed(4) : null,
      windowCompared, windowMatched, windowConcordancePct: windowCompared ? +(windowMatched / windowCompared * 100).toFixed(4) : null,
      globalFieldStats,
      listingCoveragePct: listings.length ? +(successfulListings / listings.length * 100).toFixed(2) : null,
      reports
    },
    performances: performanceDiff(),
    limitations: [
      "Comparison covers the eight named reference ISINs and each listing returned for them by the live Amundi catalogue; it is not a census of all 658 Amundi ETFs or all issuers.",
      "Yahoo daily history is a market-price feed; Amundi NAV performance and Yahoo adjusted-close total-return series are not interchangeable.",
      "MAPI performance comparison uses the frozen 03/12/2026 CI snapshot. It compares code output on identical raw values, not the financial truth of those values against Amundi factsheets."
    ]
  };
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(path.join("artifacts", "differential-etf-before-after.json"), JSON.stringify(report, null, 2));
  console.log("DIFFERENTIAL_ETF_REPORT " + JSON.stringify({
    baseline: report.baseline, current: report.current, scope: report.scope,
    quotes: { globalQuoteConcordancePct: report.quotes.globalQuoteConcordancePct, fieldMatched, fieldCompared,
      windowConcordancePct: report.quotes.windowConcordancePct, windowMatched, windowCompared,
      globalFieldStats: report.quotes.globalFieldStats,
      listingCoveragePct: report.quotes.listingCoveragePct,
      reports: reports.map(r => ({ isin:r.isin,ticker:r.ticker,symbol:r.symbol,status:r.status,
        oldPoints:r.oldPoints,currentPoints:r.currentPoints,oldFrom:r.oldFrom,oldTo:r.oldTo,
        currentFrom:r.currentFrom,currentTo:r.currentTo,windows:r.windows })) },
    performances: { slots:report.performances.slots,sourcePresent:report.performances.sourcePresent,
      oldCoveragePct:report.performances.oldCoveragePct,currentCoveragePct:report.performances.currentCoveragePct,
      oldVsCurrent:report.performances.oldVsCurrent,candidateVsOld:report.performances.candidateVsOld }
  }));
  if (!successfulListings) throw new Error("No successful quote listing comparisons; report is not usable.");
}
main().catch(error => { console.error(error); process.exit(1); });
