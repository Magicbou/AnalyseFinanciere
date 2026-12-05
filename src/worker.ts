import { normalizeEsmaFirdsListings } from "./lib/esma-firds";
import { getVerifiedEtfRiskIndicator } from "./lib/etf-risk";
import etfRiskRegistry from "../data/amundi-etf-risk-verified.json";
import { onRequestGet as getAmundiPea } from "../functions/api/catalog/amundi-pea";
import { onRequestGet as getAmundiAv } from "../functions/api/catalog/amundi-av";
import { onRequestGet as getBnpParibas } from "../functions/api/catalog/bnp-paribas";
import { onRequestGet as getIshares } from "../functions/api/catalog/ishares";
import { onRequestGet as getXtrackers } from "../functions/api/catalog/xtrackers";
import { onRequestGet as getFortuneo } from "../functions/api/catalog/fortuneo";
import salarySeed from "../data/amundi-epargne-salariale-verified.json";
import { fetchWithRetry } from "./lib/retry-fetch";
import { APP_VERSION } from "./lib/app-version";
import { classifyDividendDistributionPolicy } from "./lib/etf-distribution";
import { calculateReturnPct } from "./lib/performance-consistency";
import { auditHistoricalCloseSeries, auditTrailingReturns, calculateTrailingReturns } from "./lib/trailing-returns";
import { extractAmundiCumulativePerformancePct } from "./lib/official-performance";
import { parseAmundiAdjustedNavHistory, reconcileAmundiAdjustedNavReturns } from "./lib/amundi-adjusted-history";
import { hasCompleteVerifiedMarketListing } from "./lib/market-history-source";



interface D1PreparedStatement { bind(...values: unknown[]): D1PreparedStatement; all<T = Record<string, unknown>>(): Promise<{ results: T[] }>; }
interface D1Database { prepare(query: string): D1PreparedStatement; batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>; }
function logD1BatchUsage(operation: string, results: unknown[], statementCount: number): void {
  const writtenCounts = results.map(result => {
    if (!result || typeof result !== "object") return null;
    const meta = (result as { meta?: { rows_written?: unknown } }).meta;
    const value = Number(meta?.rows_written);
    return Number.isFinite(value) && value >= 0 ? value : null;
  });
  const hasMetrics = writtenCounts.some(value => value !== null);
  console.info("InvestPilot D1 batch", {
    operation,
    statementCount,
    rowsWritten: hasMetrics ? writtenCounts.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null
  });
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  HISTORY_DB?: D1Database;
}

const AMUNDI_SOURCE = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche";

type VerifiedHistoryCatalogProduct = {
  isin: string;
  ticker: string;
  exchangePlace: string | null;
  currency: string;
  mic?: string | null;
  listings?: Array<{ ticker: string; exchangePlace: string | null }>;
  verificationSource?: string;
};
type CachedHistoryCatalogue = { expiresAt: number; products: VerifiedHistoryCatalogProduct[] };
let amundiHistoryCatalogueCache: CachedHistoryCatalogue | null = null;
let amundiHistoryCataloguePending: Promise<VerifiedHistoryCatalogProduct[]> | null = null;
let iSharesHistoryCatalogueCache: CachedHistoryCatalogue | null = null;
let iSharesHistoryCataloguePending: Promise<VerifiedHistoryCatalogProduct[]> | null = null;
let bnpHistoryCatalogueCache: CachedHistoryCatalogue | null = null;
let bnpHistoryCataloguePending: Promise<VerifiedHistoryCatalogProduct[]> | null = null;

// The browser preloads hundreds of ETF histories. Cache each verified issuer
// catalogue per Worker isolate and coalesce concurrent loads to avoid repeated
// full-catalogue requests to free upstream sources.
async function getCachedAmundiHistoryCatalogue(origin: string): Promise<VerifiedHistoryCatalogProduct[]> {
  if (amundiHistoryCatalogueCache && amundiHistoryCatalogueCache.expiresAt > Date.now()) return amundiHistoryCatalogueCache.products;
  if (amundiHistoryCataloguePending) return amundiHistoryCataloguePending;
  amundiHistoryCataloguePending = (async () => {
    try {
      const response = await getAmundiCatalog(new Request(origin + "/api/catalog/amundi"));
      const data = response.ok ? await response.json() as { status?: string; products?: VerifiedHistoryCatalogProduct[] } : null;
      const products = data?.status === "ok" && Array.isArray(data.products) ? data.products : [];
      amundiHistoryCatalogueCache = { products, expiresAt: Date.now() + (products.length ? 15 * 60_000 : 60_000) };
      return products;
    } catch {
      amundiHistoryCatalogueCache = { products: [], expiresAt: Date.now() + 60_000 };
      return [];
    } finally {
      amundiHistoryCataloguePending = null;
    }
  })();
  return amundiHistoryCataloguePending;
}
async function getCachedIsharesHistoryCatalogue(origin: string): Promise<VerifiedHistoryCatalogProduct[]> {
  if (iSharesHistoryCatalogueCache && iSharesHistoryCatalogueCache.expiresAt > Date.now()) return iSharesHistoryCatalogueCache.products;
  if (iSharesHistoryCataloguePending) return iSharesHistoryCataloguePending;
  iSharesHistoryCataloguePending = (async () => {
    try {
      const response = await getIshares({ request: new Request(origin + "/api/catalog/ishares") });
      const data = response.ok ? await response.json() as {
        status?: string;
        products?: Array<{ isin: string; ticker: string | null; baseCurrency: string | null; sourceUrl: string }>;
      } : null;
      const products: VerifiedHistoryCatalogProduct[] = data?.status === "ok" && Array.isArray(data.products)
        ? data.products.filter(item => typeof item.ticker === "string" && Boolean(item.ticker.trim()))
          .map(item => ({ isin: item.isin, ticker: item.ticker as string, exchangePlace: null, currency: item.baseCurrency ?? "" }))
        : [];
      iSharesHistoryCatalogueCache = { products, expiresAt: Date.now() + (products.length ? 15 * 60_000 : 60_000) };
      return products;
    } catch {
      iSharesHistoryCatalogueCache = { products: [], expiresAt: Date.now() + 60_000 };
      return [];
    } finally {
      iSharesHistoryCataloguePending = null;
    }
  })();

  return iSharesHistoryCataloguePending;
}
async function getCachedBnpHistoryCatalogue(origin: string): Promise<VerifiedHistoryCatalogProduct[]> {
  if (bnpHistoryCatalogueCache && bnpHistoryCatalogueCache.expiresAt > Date.now()) return bnpHistoryCatalogueCache.products;
  if (bnpHistoryCataloguePending) return bnpHistoryCataloguePending;
  bnpHistoryCataloguePending = (async () => {
    try {
      const response = await getBnpParibas({ request: new Request(origin + "/api/catalog/bnp-paribas") });
      const data = response.ok ? await response.json() as {
        status?: string;
        products?: Array<{ isin: string; ticker?: string | null; mic?: string | null; currency?: string | null; tickerSourceUrl?: string | null; productUrl?: string; sourceUrl?: string }>;
      } : null;
      const products: VerifiedHistoryCatalogProduct[] = data?.status === "ok" && Array.isArray(data.products)
        ? data.products.filter(item => hasCompleteVerifiedMarketListing({
            ticker: item.ticker, mic: item.mic, currency: item.currency,
            verificationSource: item.tickerSourceUrl ?? item.productUrl ?? item.sourceUrl
          }))
          .map(item => ({
            isin: item.isin, ticker: item.ticker as string, mic: item.mic,
            exchangePlace: null, currency: item.currency as string,
            verificationSource: (item.tickerSourceUrl ?? item.productUrl ?? item.sourceUrl) as string
          }))
        : [];
      bnpHistoryCatalogueCache = { products, expiresAt: Date.now() + (products.length ? 15 * 60_000 : 60_000) };
      return products;
    } catch {
      bnpHistoryCatalogueCache = { products: [], expiresAt: Date.now() + 60_000 };
      return [];
    } finally {
      bnpHistoryCataloguePending = null;
    }
  })();
  return bnpHistoryCataloguePending;
}
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};
const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...SECURITY_HEADERS, ...headers } });


const ECB_CURRENCIES = ["USD", "GBP", "CHF", "JPY"] as const;
async function getEcbFx(): Promise<Response> {
  const retrievedAt = new Date().toISOString();
  const observations = await Promise.all(ECB_CURRENCIES.map(async currency => {
    const url = new URL(`https://data-api.ecb.europa.eu/service/data/EXR/D.${currency}.EUR.SP00.A`);
    url.searchParams.set("format", "csvdata");
    url.searchParams.set("lastNObservations", "1");
    try {
      const response = await fetch(url, { headers: { Accept: "text/csv" } });
      if (!response.ok) return { currency, rate: null, observationDate: null, status: "source_unavailable" };
      const csv = await response.text();
      const lines = csv.trim().split(/\r?\n/);
      if (lines.length < 2) return { currency, rate: null, observationDate: null, status: "no_observation" };
      const headers = lines[0].split(",");
      const dateIndex = headers.indexOf("TIME_PERIOD");
      const valueIndex = headers.indexOf("OBS_VALUE");
      if (dateIndex < 0 || valueIndex < 0) return { currency, rate: null, observationDate: null, status: "unrecognized_format" };
      const row = lines.slice(1).reverse().find(line => line.trim().length > 0);
      if (!row) return { currency, rate: null, observationDate: null, status: "no_observation" };
      const fields = row.split(",");
      const observationDate = fields[dateIndex];
      const parsed = Number(fields[valueIndex]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(observationDate || "") || !Number.isFinite(parsed) || parsed <= 0) {
        return { currency, rate: null, observationDate: null, status: "invalid_observation" };
      }
      const ageDays = (Date.parse(retrievedAt.slice(0, 10)) - Date.parse(observationDate)) / 86400000;
      if (ageDays < 0 || ageDays > 7) return { currency, rate: null, observationDate, status: "stale" };
      return { currency, rate: parsed, observationDate, status: "ok" };
    } catch {
      return { currency, rate: null, observationDate: null, status: "source_unavailable" };
    }
  }));
  return json({
    status: observations.some(item => item.status === "ok") ? "ok" : "unavailable",
    source: "European Central Bank Data Portal · EXR daily reference rates",
    sourceUrl: "https://data.ecb.europa.eu/data/datasets/EXR",
    baseCurrency: "EUR",
    retrievedAt,
    freshnessPolicy: "Observations older than 7 calendar days are withheld from display.",
    observations
  }, 200, { "Cache-Control": "public, max-age=900, s-maxage=1800" });
}


const EURONEXT_TRADES_URL = "https://marketdata.euronext.com/data-reporting-service/trades-file/download/ETFS_FUNDS/LAST_HOUR/PAR";

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) { values.push(value); value = ""; }
    else value += char;
  }
  values.push(value);
  return values.map(item => item.trim());
}

async function extractZipText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Locate the ZIP central directory so data-descriptor archives are supported too.
  let eocd = -1;
  for (let offset = Math.max(0, bytes.length - 65557); offset <= bytes.length - 22; offset++) {
    if (view.getUint32(offset, true) === 0x06054b50) eocd = offset;
  }
  if (eocd < 0) throw new Error("Archive ZIP Euronext non reconnue");
  const entries = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  for (let entry = 0; entry < entries; entry++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Répertoire ZIP Euronext invalide");
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const filename = new TextDecoder().decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (filename.endsWith("/")) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Entrée ZIP Euronext invalide");
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(dataStart, dataStart + compressedSize);
    if (method === 0) return new TextDecoder("utf-8").decode(compressed);
    if (method === 8) {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new TextDecoder("utf-8").decode(await new Response(stream).arrayBuffer());
    }
    throw new Error("Compression ZIP Euronext non prise en charge");
  }
  throw new Error("Aucun fichier CSV dans l'archive Euronext");
}

async function getEuronextTrades(request: Request): Promise<Response> {
  const requested = (new URL(request.url).searchParams.get("isins") || "")
    .split(",").map(value => value.trim().toUpperCase()).filter(value => /^[A-Z]{2}[A-Z0-9]{10}$/.test(value));
  if (!requested.length) return json({ status: "invalid_request", message: "Fournir au moins un ISIN valide." }, 400);
  if (requested.length > 1000) return json({ status: "invalid_request", message: "1000 ISIN maximum par requête." }, 400);
  const retrievedAt = new Date().toISOString();
  try {
    const response = await fetch(EURONEXT_TRADES_URL, { headers: { Accept: "application/zip,text/csv,*/*", "User-Agent": "InvestPilot/0.3 personal research" } });
    if (!response.ok) return json({
      status: "source_unavailable", source: EURONEXT_TRADES_URL, retrievedAt,
      upstreamStatus: response.status, message: "Euronext n'a pas fourni de fichier de transactions pour cette période/place. Aucun cours n'est affiché."
    }, 502);
    const buffer = await response.arrayBuffer();
    const text = response.headers.get("content-type")?.includes("csv")
      ? new TextDecoder("utf-8").decode(buffer)
      : await extractZipText(buffer);
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
    const headerIndex = lines.findIndex(line => /MifidInstrumentID/i.test(line) && /MifidPrice/i.test(line));
    if (headerIndex < 0) return json({ status: "unrecognized_source_format", source: EURONEXT_TRADES_URL, retrievedAt, message: "En-tête CSV Euronext non reconnu. Données rejetées." }, 502);
    const headers = parseCsvLine(lines[headerIndex]).map(value => value.replace(/^"|"$/g, ""));
    const index = (name: string) => headers.findIndex(value => value.toLowerCase() === name.toLowerCase());
    const isinIndex = index("MifidInstrumentID");
    const idTypeIndex = index("MifidInstrumentIdType");
    const priceIndex = index("MifidPrice");
    const currencyIndex = index("MifidCurrency");
    const tradeTimeIndex = index("TradingDateTime");
    const publicationIndex = index("PublicationDateTime");
    const quantityIndex = index("MifidQuantity");
    if ([isinIndex, priceIndex, tradeTimeIndex].some(value => value < 0)) {
      return json({ status: "unrecognized_source_format", source: EURONEXT_TRADES_URL, retrievedAt, headers, message: "Champs essentiels absents. Données rejetées." }, 502);
    }
    const wanted = new Set(requested);
    const latest = new Map<string, Record<string, string>>();
    for (const line of lines.slice(headerIndex + 1)) {
      const fields = parseCsvLine(line);
      const isin = (fields[isinIndex] || "").toUpperCase();
      if (!wanted.has(isin) || (idTypeIndex >= 0 && fields[idTypeIndex] && fields[idTypeIndex] !== "ISIN")) continue;
      const price = Number(fields[priceIndex]);
      const tradeTime = fields[tradeTimeIndex] || "";
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(Date.parse(tradeTime))) continue;
      const previous = latest.get(isin);
      if (!previous || Date.parse(tradeTime) > Date.parse(previous.tradeTime)) {
        latest.set(isin, {
          isin, price: String(price), currency: currencyIndex >= 0 ? fields[currencyIndex] || "" : "",
          tradeTime, publicationTime: publicationIndex >= 0 ? fields[publicationIndex] || "" : "",
          quantity: quantityIndex >= 0 ? fields[quantityIndex] || "" : ""
        });
      }
    }
    return json({
      status: "ok", source: EURONEXT_TRADES_URL, sourceName: "Euronext · transactions différées ETFs & Funds · Paris",
      retrievedAt, delayPolicy: "Données différées d'au plus 15 minutes après publication initiale par Euronext ; horodatages UTC.",
      market: "PAR", period: "LAST_HOUR", results: requested.map(isin => {
        const trade = latest.get(isin);
        return trade ? { ...trade, status: "trade_found" } : { isin, status: "no_trade_in_period", price: null };
      })
    }, 200, { "Cache-Control": "public, max-age=60, s-maxage=60" });
  } catch (error) {
    return json({ status: "source_unavailable", source: EURONEXT_TRADES_URL, retrievedAt, message: error instanceof Error ? error.message : "Erreur de lecture Euronext." }, 502);
  }
}

async function getAmundiCatalog(request: Request): Promise<Response> {
  const search = (new URL(request.url).searchParams.get("q") || "").trim().toLocaleLowerCase("fr-FR");
  const apiUrl = new URL("/mapi/ProductAPI/getProductsData", AMUNDI_SOURCE).toString();
  const context = {
    countryName: "France",
    countryCode: "FRA",
    googleCountryCode: "FR",
    domainName: "www.amundietf.fr",
    languageName: "French",
    languageCode: "fr",
    userProfileName: "RETAIL",
    bcp47Code: "fr-FR"
  };
  const characteristics = [
    "ISIN", "TICKER", "TER", "IS_CLIMATE", "SHARE_MARKETING_NAME", "CURRENCY", "AUM", "WKN",
    "MNEMO", "INDEX_TICKER", "EXCHANGE_PLACE", "INCEPTION_DATE", "AUM_IN_EURO", "FUND_AUM_IN_EURO",
    "NAV", "NAV_DATE_DISPLAYED", "FUND_TYPE", "FUND_REPLICATION_METHODOLOGY", "FUND_SFDR_CLASSIFICATION",
    "FUND_ISR_LABEL", "STRATEGY", "SUBASSET_CLASS", "ASSET_CLASS", "ESG_SCOPE", "ESG_SCOPES",
    "INVESTMENT_ZONE", "IMPACT", "CATEGORY", "DISTRIBUTION_POLICY", "CURRENCY_HEDGE", "FUND_PEA",
    "MAIN_LISTING", "CORE", "IS_ESG", "FUND_ISSUER", "IS_THEMATIC", "MAIN_LISTINGS", "ETF_CLASSIFICATION2",
    "IS_CORE", "LEVERAGE", "OLD_ISINS", "OLD_WKNS", "OLD_SHARE_MARKETING_NAMES", "INSURANCE_CONTRACTS_COUNT",
    "INSURANCE_PAGE_URL", "FUND_DOMICILIATION_COUNTRY", "SRRI", "LISTING_PLACES", "DESCRIPTIF",
    "IS_BEING_ABSORBED", "IS_BEING_ABSORBED_BY", "MARKET", "SHARE_TYPE", "IS_ACTIVELY_MANAGED",
    "SHARE_CLASS_TYPE", "VISIBILITY_EXCEPTIONS"
  ];
  const metrics = ["ONE_YEAR", "THREE_YEARS", "FIVE_YEARS", "YEAR_TO_DATE", "TEN_YEARS"]
    .map(period => ({ indicator: "shareCumulativePerformance", period }));
  const retrievedAt = new Date().toISOString();
  const sourceHeaders = {
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    Origin: new URL(AMUNDI_SOURCE).origin,
    Referer: AMUNDI_SOURCE,
    "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.5; +catalogue source attribution)"
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: sourceHeaders,
      body: JSON.stringify({
        sortCriterias: [],
        characteristics,
        metrics,
        context,
        productType: "ALL",
        historics: [],
        url: true,
        filters: []
      })
    });
    if (!response.ok) {
      return json({
        status: "source_unavailable",
        source: AMUNDI_SOURCE,
        apiSource: apiUrl,
        retrievedAt,
        upstreamStatus: response.status,
        products: [],
        message: "L'API officielle Amundi est indisponible. Aucun ancien catalogue ni chiffre de remplacement n'est affiché."
      }, 502);
    }

    const payload = await response.json() as {
      products?: Array<{
        productId?: string;
        productType?: string;
        characteristics?: Record<string, unknown>;
        metrics?: Array<{ indicator?: string; period?: string; value?: unknown; unit?: unknown; units?: unknown; measureUnit?: unknown; unitOfMeasure?: unknown }>;
      }>;
    };
    if (!Array.isArray(payload.products)) {
      return json({
        status: "unparsed_source", source: AMUNDI_SOURCE, apiSource: apiUrl,
        retrievedAt, products: [],
        message: "Le format de réponse de l'API Amundi a changé. Aucune donnée n'a été importée."
      }, 502);
    }

    const allProducts = payload.products;
    const activeProducts = allProducts.filter(product => product.productType === "PRODUCT");
    const franceRetailVisibleProducts = activeProducts.filter(product => {
      const exceptions = product.characteristics?.VISIBILITY_EXCEPTIONS;
      if (!Array.isArray(exceptions)) return true;
      return !exceptions.some((exception: unknown) => {
        if (!exception || typeof exception !== "object") return false;
        const item = exception as { countryCode?: unknown; userProfileName?: unknown };
        return String(item.countryCode ?? "").toUpperCase() === context.countryCode
          && String(item.userProfileName ?? "").toUpperCase() === context.userProfileName;
      });
    });
    // Mirror the live Amundi finder: all PRODUCT records visible for France/RETAIL
    // are listed, including products explicitly classified by Amundi as ETP.
    const visibleProducts = franceRetailVisibleProducts;
    const asText = (value: unknown): string => {
      if (typeof value === "string") return value.trim();
      if (typeof value === "number" && Number.isFinite(value)) return String(value);
      return "";
    };
    const asNumberText = (value: unknown): string | null => {
      if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
      if (typeof value === "string") {
        const cleaned = value.trim().replace(/\s/g, "").replace(/%$/, "").replace(",", ".");
        if (!cleaned) return null;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? String(parsed) : null;
      }
      if (value && typeof value === "object") {
        const record = value as Record<string, unknown>;
        for (const key of ["value", "amount", "number", "numericValue", "rawValue", "displayValue", "formattedValue"]) {
          if (record[key] !== undefined && record[key] !== value) {
            const parsed = asNumberText(record[key]);
            if (parsed !== null) return parsed;
          }
        }
      }
      return null;
    };
    const formatDate = (value: unknown): string | null => {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        // Amundi peut fournir un timestamp en secondes ou en millisecondes.
        const milliseconds = value < 100_000_000_000 ? value * 1000 : value;
        const date = new Date(milliseconds);
        if (!Number.isFinite(date.getTime())) return null;
        return new Intl.DateTimeFormat("fr-FR", {
          timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric"
        }).format(date);
      }
      if (typeof value !== "string") return null;
      const raw = value.trim();
      if (!raw) return null;
      const frenchDate = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (frenchDate) {
        const [, day, month, year] = frenchDate;
        const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
        return date.getUTCDate() === Number(day) && date.getUTCMonth() === Number(month) - 1
          && date.getUTCFullYear() === Number(year) ? raw : null;
      }
      const parsed = Date.parse(raw);
      if (!Number.isFinite(parsed)) return null;
      return new Intl.DateTimeFormat("fr-FR", {
        timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric"
      }).format(new Date(parsed));
    };

    const exchangeBySuffix: Record<string, string> = {
      FP: "Euronext Paris", GY: "Xetra", LN: "London Stock Exchange",
      IM: "Borsa Italiana", SW: "SIX Swiss Exchange", NA: "Euronext Amsterdam",
      BB: "Euronext Brussels", SM: "BME", GR: "Frankfurt", SS: "Nasdaq Stockholm",
      BW: "BX Swiss", PW: "WSE"
    };
    const riskRegistry = etfRiskRegistry.products as Record<string, unknown>;
    const mapped = visibleProducts.flatMap(product => {
      const data = product.characteristics ?? {};
      const isin = asText(data.ISIN).toUpperCase();
      const name = asText(data.SHARE_MARKETING_NAME);
      if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin) || !name) return [];
      const listings = data.MAIN_LISTINGS && typeof data.MAIN_LISTINGS === "object"
        ? data.MAIN_LISTINGS as Record<string, unknown> : {};
      const listingCountries = new Map<string, string[]>();
      for (const [countryCode, rawTicker] of Object.entries(listings)) {
        const listingTicker = asText(rawTicker);
        if (!listingTicker) continue;
        listingCountries.set(listingTicker, [...(listingCountries.get(listingTicker) ?? []), countryCode]);
      }
      const listingRows = [...listingCountries.entries()].map(([listingTicker, countryCodes]) => {
        const suffix = listingTicker.trim().split(/\s+/).pop()?.toUpperCase() ?? "";
        return { ticker: listingTicker, exchangePlace: exchangeBySuffix[suffix] ?? null, countryCodes };
      });
      const ticker = asText(listings[context.countryCode])
        || asText(listings.DEU)
        || asText(Object.values(listings)[0])
        || asText(data.MNEMO);
      const tickerSuffix = ticker.trim().split(/\s+/).pop()?.toUpperCase() ?? "";
      const declaredListingPlaces = Array.isArray(data.LISTING_PLACES)
        ? data.LISTING_PLACES.map(asText).filter(Boolean)
        : [];
      const normalizePlace = (place: string) => {
        const value = place.trim().toUpperCase();
        if (value === "LSE") return "LONDON STOCK EXCHANGE";
        if (value === "SIX") return "SIX SWISS EXCHANGE";
        if (value === "SIX SWISS EX") return "SIX SWISS EXCHANGE";
        if (value === "OMX") return "NASDAQ STOCKHOLM";
        return value;
      };
      const inferredPlaces = [...new Set(listingRows.map(listing => listing.exchangePlace).filter((place): place is string => Boolean(place)))];
      const declaredPlaceSet = new Set(declaredListingPlaces.map(normalizePlace));
      const inferredPlaceSet = new Set(inferredPlaces.map(normalizePlace));
      // MAIN_LISTINGS ne contient que les tickers principaux par pays ;
      // LISTING_PLACES peut légitimement déclarer des places supplémentaires.
      // On vérifie donc que chaque place inférée est déclarée, sans exiger l'égalité des ensembles.
      const listingPlaceMismatch = inferredPlaceSet.size > 0
        && (declaredPlaceSet.size === 0
          || [...inferredPlaceSet].some(place => !declaredPlaceSet.has(place)));
      const primaryListing = listingRows.find(listing => listing.ticker === ticker);
      const orderedListingRows = primaryListing
        ? [primaryListing, ...listingRows.filter(listing => listing.ticker !== ticker)]
        : listingRows;
      const performance = (period: string) => {
        const value = extractAmundiCumulativePerformancePct(product.metrics, period);
        return value === null ? null : String(value);
      };
      const exposure = asText(data.INVESTMENT_ZONE)
        || asText(data.ETF_CLASSIFICATION2)
        || asText(data.ASSET_CLASS)
        || asText(data.SUBASSET_CLASS)
        || asText(data.MARKET)
        || asText(data.DESCRIPTIF);
      const ter = asNumberText(data.TER);
      return [{
        issuer: "Amundi" as const,
        instrumentType: String(data.SHARE_CLASS_TYPE ?? "").trim().toUpperCase() === "ETP" ? "ETP" as const : "ETF" as const,
        dividendDistribution: classifyDividendDistributionPolicy(data.DISTRIBUTION_POLICY),
        ticker,
        exchangePlace: exchangeBySuffix[tickerSuffix] ?? null,
        listings: orderedListingRows,
        declaredListingPlaces,
        listingPlaceMismatch,
        wkn: asText(data.WKN),
        name,
        isin,
        currency: asText(data.CURRENCY) || asText((product as any).currencies?.CURRENCY) || "",
        ongoingCharges: ter === null ? null : `${ter} %`,
        assetsUnderManagement: asNumberText(data.FUND_AUM_IN_EURO)
          ?? asNumberText(data.AUM_IN_EURO)
          ?? asNumberText(data.AUM),
        sfdr: asText(data.FUND_SFDR_CLASSIFICATION) || null,
        exposure: exposure || null,
        nav: asNumberText(data.NAV),
        navDate: formatDate(data.NAV_DATE_DISPLAYED),
        performanceYtd: performance("YEAR_TO_DATE"),
        performance1y: performance("ONE_YEAR"),
        performance3y: performance("THREE_YEARS"),
        performance5y: performance("FIVE_YEARS"),
        performance10y: performance("TEN_YEARS"),
        // Amundi publishes the SRRI on the product characteristics. Keep only
        // the official 1–7 scale; missing or malformed values remain unavailable.
        srri: /^[1-7]$/.test(asText(data.SRRI)) ? asText(data.SRRI) : null,
        riskIndicator: getVerifiedEtfRiskIndicator(riskRegistry, isin),
        sourceUrl: AMUNDI_SOURCE,
        sourceType: "amundi" as const
      }];
    });

    let uniqueProducts = [...new Map(mapped.map(product => [product.isin, product])).values()];
    // Always reconcile displayed Amundi performance with the complete public ETF finder.
    // MAPI metrics can be present yet disagree with the values exposed on Amundi's finder.
    const missingIsinCount = visibleProducts.filter(product => {
      const isin = asText(product.characteristics?.ISIN).toUpperCase();
      return !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin);
    }).length;
    const duplicateIsinCount = mapped.length - uniqueProducts.length;
    const missingNameCount = visibleProducts.filter(product => !asText(product.characteristics?.SHARE_MARKETING_NAME)).length;
    const apiDatasetConsistent = uniqueProducts.length === visibleProducts.length
      && missingIsinCount === 0
      && missingNameCount === 0
      && duplicateIsinCount === 0
      && uniqueProducts.every(product => Boolean(product.isin && product.name));
    const filtered = search
      ? uniqueProducts.filter(product => [
          product.name, product.isin, product.ticker, product.wkn, product.exposure,
          product.currency, product.sfdr
        ].some(value => (value ?? "").toLocaleLowerCase("fr-FR").includes(search)))
      : uniqueProducts;

    return json({
      status: uniqueProducts.length > 0 ? "ok" : "unparsed_source",
      source: AMUNDI_SOURCE,
      apiSource: apiUrl,
      retrievedAt,
      sourceTotal: apiDatasetConsistent ? uniqueProducts.length : null,
      productCount: uniqueProducts.length,
      listingCount: uniqueProducts.reduce((total, product) => total + (product.listings?.length ?? 0), 0),
      returnedCount: filtered.length,
      completeness: apiDatasetConsistent ? "complete" : "partial",
      audit: {
        apiProductRecords: allProducts.length,
        apiDatasetConsistent,
        activeProductRecords: activeProducts.length,
        excludedByFranceRetailVisibility: activeProducts.length - franceRetailVisibleProducts.length,
        excludedNonEtfProducts: 0,
        excludedNonEtfProductsSummary: [],
        includedEtpProducts: visibleProducts.filter(product =>
          String(product.characteristics?.SHARE_CLASS_TYPE ?? "").trim().toUpperCase() === "ETP"
        ).length,
        includedEtpProductsSummary: visibleProducts.filter(product =>
          String(product.characteristics?.SHARE_CLASS_TYPE ?? "").trim().toUpperCase() === "ETP"
        ).map(product => ({
          isin: asText(product.characteristics?.ISIN),
          name: asText(product.characteristics?.SHARE_MARKETING_NAME),
          shareClassType: asText(product.characteristics?.SHARE_CLASS_TYPE)
        })),
        visibleProductRecords: visibleProducts.length,
        uniqueVisibleIsinCount: uniqueProducts.length,
        missingNavCount: uniqueProducts.filter(product => !product.nav).length,
        navWithoutPublicationDateCount: uniqueProducts.filter(product => Boolean(product.nav) && !product.navDate).length,
        productsWithTicker: uniqueProducts.filter(product => Boolean(product.ticker)).length,
        productsWithCurrency: uniqueProducts.filter(product => /^[A-Z]{3}$/.test(product.currency)).length,
        productsWithTer: uniqueProducts.filter(product => product.ongoingCharges !== null).length,
        productsWithSrri: uniqueProducts.filter(product => product.srri !== null).length,
        productsWithListing: uniqueProducts.filter(product => Boolean(product.listings?.length)).length,
        productsWithListingPlaceMismatch: uniqueProducts.filter(product => product.listingPlaceMismatch).length,
        missingNameCount,
        totalDistinctListings: uniqueProducts.reduce((total, product) => total + (product.listings?.length ?? 0), 0),
        listingsWithoutRecognizedVenue: uniqueProducts.reduce((total, product) => total + (product.listings ?? []).filter(listing => !listing.exchangePlace).length, 0),
        performanceSource: "API MAPI Amundi · shareCumulativePerformance en ratio décimal converti en pourcentage",
        performanceCoverage: {
          ytd: uniqueProducts.filter(product => product.performanceYtd !== null).length,
          oneYear: uniqueProducts.filter(product => product.performance1y !== null).length,
          threeYears: uniqueProducts.filter(product => product.performance3y !== null).length,
          fiveYears: uniqueProducts.filter(product => product.performance5y !== null).length,
          tenYears: uniqueProducts.filter(product => product.performance10y !== null).length
        },
        missingIsinCount,
        duplicateIsinCount,
        productTypeCounts: Object.fromEntries([...new Set(allProducts.map(product => asText(product.productType)))].map(type => [type, allProducts.filter(product => asText(product.productType) === type).length])),
        specialCharacteristicCounts: Object.fromEntries(["IS_BEING_ABSORBED", "IS_BEING_ABSORBED_BY", "SHARE_TYPE", "SHARE_CLASS_TYPE", "FUND_TYPE", "ETF_CLASSIFICATION2", "FUND_ISSUER"].map(key => [key, visibleProducts.filter(product => {
          const value = product.characteristics?.[key];
          return value !== undefined && value !== null && value !== "" && value !== false;
        }).length])),
        shareTypeValueCounts: Object.fromEntries([...new Set(visibleProducts.map(product => asText(product.characteristics?.SHARE_TYPE)).filter(Boolean))].map(value => [value, visibleProducts.filter(product => asText(product.characteristics?.SHARE_TYPE) === value).length])),
        shareClassTypeValueCounts: Object.fromEntries([...new Set(visibleProducts.map(product => asText(product.characteristics?.SHARE_CLASS_TYPE)).filter(Boolean))].map(value => [value, visibleProducts.filter(product => asText(product.characteristics?.SHARE_CLASS_TYPE) === value).length])),
        productsMissingShareType: visibleProducts.filter(product => !asText(product.characteristics?.SHARE_TYPE)).map(product => ({ isin: asText(product.characteristics?.ISIN), name: asText(product.characteristics?.SHARE_MARKETING_NAME), shareClassType: asText(product.characteristics?.SHARE_CLASS_TYPE) })),
        productsMissingShareTypeSummary: visibleProducts.filter(product => !asText(product.characteristics?.SHARE_TYPE)).map(product => [asText(product.characteristics?.ISIN), asText(product.characteristics?.SHARE_MARKETING_NAME), asText(product.characteristics?.SHARE_CLASS_TYPE), asText(product.characteristics?.ETF_CLASSIFICATION2), asText(product.characteristics?.FUND_TYPE), asText(product.characteristics?.FUND_ISSUER)].join(" | ")),
        visibilityExceptionPairs: Object.fromEntries([...new Set(activeProducts.flatMap(product => Array.isArray(product.characteristics?.VISIBILITY_EXCEPTIONS) ? (product.characteristics?.VISIBILITY_EXCEPTIONS as Array<Record<string, unknown>>).map(item => `${asText(item.countryCode)}|${asText(item.userProfileName)}`) : []))].map(pair => [pair, activeProducts.reduce((total, product) => total + (Array.isArray(product.characteristics?.VISIBILITY_EXCEPTIONS) && (product.characteristics?.VISIBILITY_EXCEPTIONS as Array<Record<string, unknown>>).some(item => `${asText(item.countryCode)}|${asText(item.userProfileName)}` === pair) ? 1 : 0), 0)])),
        productsWithVisibilityExceptions: activeProducts.filter(product => Array.isArray(product.characteristics?.VISIBILITY_EXCEPTIONS) && (product.characteristics?.VISIBILITY_EXCEPTIONS as unknown[]).length > 0).map(product => ({
          isin: asText(product.characteristics?.ISIN),
          name: asText(product.characteristics?.SHARE_MARKETING_NAME),
          exceptions: product.characteristics?.VISIBILITY_EXCEPTIONS
        })),
        country: context.countryName,
        countryCode: context.countryCode,
        profile: context.userProfileName,
        completenessRule: "Rapprochement avec le finder public Amundi vérifié le 02/12/2026 : le finder conserve les enregistrements PRODUCT visibles pour le contexte France/RETAIL et classe les ETP sans les exclure. Le catalogue est complet lorsque chaque enregistrement visible possède un ISIN et un nom uniques."
      },
      notice: "Données issues de l'API officielle Amundi. Les valeurs liquidatives et performances sont celles publiées par l'émetteur, avec leur date propre ; elles ne constituent pas des cours de marché en temps réel.",
      products: filtered
    }, 200, { "Cache-Control": "public, max-age=300, s-maxage=900" });
  } catch (error) {
    return json({
      status: "source_unavailable",
      source: AMUNDI_SOURCE,
      apiSource: apiUrl,
      retrievedAt,
      products: [],
      message: error instanceof Error ? error.message : "Erreur de lecture de l'API officielle Amundi."
    }, 502);
  }
}





function normalizeFcpeLabel(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function findAmundiFcpeMatches(value: unknown, isin: string, matches: Record<string, unknown>[] = [], seen = new Set<object>()): Record<string, unknown>[] {
  if (!value || typeof value !== "object" || seen.has(value as object)) return matches;
  seen.add(value as object);
  if (!Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const isinEntry = Object.entries(record).find(([key]) => key.toLowerCase() === "isin");
    if (String(isinEntry?.[1] ?? "").toUpperCase() === isin) matches.push(record);
  }
  for (const child of Object.values(value as Record<string, unknown>)) {
    findAmundiFcpeMatches(child, isin, matches, seen);
  }
  return matches;
}

function calculateFcpePerformance(observations: Array<{ date: string; value: number; currency: string }>, years: number) {
  if (observations.length < 2) return null;
  const end = observations[observations.length - 1];
  const target = new Date(end.date + "T00:00:00.000Z");
  target.setUTCFullYear(target.getUTCFullYear() - years);
  const targetDate = target.toISOString().slice(0, 10);
  let start: typeof end | null = null;
  for (const point of observations) {
    if (point.date <= targetDate) start = point;
    else break;
  }
  if (!start) return null;
  const dayMs = 86400000;
  const targetGapDays = Math.round((Date.parse(targetDate + "T00:00:00.000Z") - Date.parse(start.date + "T00:00:00.000Z")) / dayMs);
  if (targetGapDays < 0 || targetGapDays > 10) return null;
  const elapsedDays = Math.round((Date.parse(end.date + "T00:00:00.000Z") - Date.parse(start.date + "T00:00:00.000Z")) / dayMs);
  if (elapsedDays <= 0 || start.value <= 0 || end.value <= 0) return null;
  const ratio = end.value / start.value;
  return {
    years,
    startDate: start.date,
    endDate: end.date,
    elapsedDays,
    targetDate,
    targetGapDays,
    cumulativePct: Number(((ratio - 1) * 100).toFixed(8)),
    annualizedPct: Number(((Math.pow(ratio, 365.2425 / elapsedDays) - 1) * 100).toFixed(8)),
    method: "Variation calculée sur les deux VL officielles observées ; point de départ antérieur ou égal à l'anniversaire, écart maximal 10 jours ; aucune interpolation."
  };
}

async function getAmundiFcpeHistory(request: Request): Promise<Response> {
  const isin = (new URL(request.url).searchParams.get("isin") || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{12}$/.test(isin)) return json({ status: "invalid_isin", isin: isin || null }, 400);

  const expected = salarySeed.products.find(product => product.isin === isin);
  if (!expected) return json({ status: "not_in_fcpe_catalog", isin }, 404);

  const sourceUrl = "https://funds.amundi-ee.com/product-services/fdr/share/v3/isin/" + encodeURIComponent(isin);
  const retrievedAt = new Date().toISOString();
  try {
    const requestPortal = async (referer: string) => {
      const response = await fetch(sourceUrl, {
        method: "POST",
        headers: {
          Accept: "application/json, text/plain, */*",
          "Content-Type": "application/json",
          Origin: new URL(referer).origin,
          Referer: referer,
          "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.8; public FCPE history)"
        },
        body: JSON.stringify({ fields: ["label", "isin", "shareCode", "navHistory"] }),
        signal: AbortSignal.timeout(25000)
      });
      return { response, payload: response.ok ? await response.json() as unknown : null };
    };

    let sourcePortal = "amundi-ee.com";
    let resolved = await requestPortal("https://www.amundi-ee.com/epargnant/product/view/" + isin);
    if (!resolved.response.ok) {
      return json({ status: "source_unavailable", isin, source: sourceUrl, httpStatus: resolved.response.status, retrievedAt }, 502);
    }
    let matches = findAmundiFcpeMatches(resolved.payload, isin);

    if (matches.length === 0 && expected.shareClass === "PER CA") {
      sourcePortal = "ca-els.com";
      resolved = await requestPortal("https://www.ca-els.com/epargnant/product/view/" + isin);
      if (!resolved.response.ok) {
        return json({ status: "source_unavailable", isin, source: sourceUrl, sourcePortal, httpStatus: resolved.response.status, retrievedAt }, 502);
      }
      matches = findAmundiFcpeMatches(resolved.payload, isin);
    }

    if (matches.length !== 1) {
      return json({
        status: "history_unavailable",
        isin,
        expectedName: expected.name,
        reason: matches.length === 0
          ? (expected.shareClass === "PER CA" ? "ISIN absent des réponses publiques Amundi et CA ELS." : "ISIN absent de la réponse publique Amundi.")
          : "Plusieurs objets Amundi portent le même ISIN.",
        source: sourceUrl,
        sourcePortal,
        retrievedAt
      }, 404);
    }

    const share = matches[0];
    const label = String(share.label ?? "").trim();
    if (!label || !normalizeFcpeLabel(label).startsWith(normalizeFcpeLabel(expected.name))) {
      return json({ status: "identity_mismatch", isin, expectedName: expected.name, returnedLabel: label || null, source: sourceUrl, retrievedAt }, 409);
    }
    if (!share.shareCode || !Array.isArray(share.navHistory) || share.navHistory.length === 0) {
      return json({ status: "history_unavailable", isin, label, reason: "Code technique ou historique VL absent.", source: sourceUrl, retrievedAt }, 404);
    }

    const observationsByDate = new Map<string, { date: string; value: number; currency: string }>();
    const currencies = new Set<string>();
    const conflicts: Array<{ date: string; first: unknown; duplicate: unknown }> = [];
    for (const raw of share.navHistory) {
      const item = raw as Record<string, unknown>;
      const date = String(item.date ?? "");
      const value = Number(item.value);
      const currencyRecord = item.currency && typeof item.currency === "object" ? item.currency as Record<string, unknown> : {};
      const currency = String(currencyRecord.iso3Code ?? "").toUpperCase();
      const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T00:00:00.000Z") : null;
      if (!parsedDate || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !Number.isFinite(value) || value <= 0 || !/^[A-Z]{3}$/.test(currency)) {
        return json({ status: "invalid_history", isin, label, reason: "Date, VL ou devise invalide dans l'historique Amundi.", source: sourceUrl, retrievedAt }, 502);
      }
      currencies.add(currency);
      const observation = { date, value, currency };
      const previous = observationsByDate.get(date);
      if (!previous) observationsByDate.set(date, observation);
      else if (previous.value !== value || previous.currency !== currency) conflicts.push({ date, first: previous, duplicate: observation });
    }

    const expectedCurrency = String(expected.currency ?? "").toUpperCase();
    if (currencies.size !== 1 || conflicts.length || (expectedCurrency && !currencies.has(expectedCurrency))) {
      return json({
        status: "ambiguous_history",
        isin,
        label,
        expectedCurrency: expectedCurrency || null,
        currencies: [...currencies],
        conflictingDates: conflicts.slice(0, 10).map(item => item.date),
        reason: expectedCurrency && currencies.size === 1 && !currencies.has(expectedCurrency)
          ? "La devise renvoyée par Amundi ne correspond pas à la devise du référentiel."
          : "Devise absente/incohérente ou VL contradictoires pour une même date.",
        source: sourceUrl,
        retrievedAt
      }, 502);
    }

    const observations = [...observationsByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    const latest = observations.at(-1)!;
    const first = observations[0];
    const todayUtc = retrievedAt.slice(0, 10);
    const latestNavAgeDays = Math.floor(
      (Date.parse(todayUtc + "T00:00:00.000Z") - Date.parse(latest.date + "T00:00:00.000Z")) / 86400000
    );
    if (!Number.isFinite(latestNavAgeDays) || latestNavAgeDays < 0) {
      return json({ status: "invalid_history", isin, label, latestNavDate: latest.date, reason: "La dernière VL est datée dans le futur.", source: sourceUrl, retrievedAt }, 502);
    }
    const freshness = latestNavAgeDays <= 30 ? "fresh" : "stale";
    return json({
      status: "ok",
      isin,
      expectedName: expected.name,
      label,
      shareClass: expected.shareClass,
      shareCode: String(share.shareCode),
      currency: [...currencies][0],
      latestNav: latest.value,
      latestNavDate: latest.date,
      latestNavAgeDays,
      freshness,
      freshnessPolicy: "Fraîche si la dernière VL date de 30 jours calendaires maximum ; historique conservé mais signalé ancien au-delà.",
      firstNavDate: first.date,
      observationCount: observations.length,
      duplicateRowsRemoved: share.navHistory.length - observations.length,
      performances: {
        oneYear: calculateFcpePerformance(observations, 1),
        threeYears: calculateFcpePerformance(observations, 3),
        fiveYears: calculateFcpePerformance(observations, 5)
      },
      observations,
      source: { provider: "Amundi Épargne Salariale", portal: sourcePortal, url: sourceUrl, retrievedAt, method: "POST public par ISIN ; historique VL natif Amundi ; dédoublonnage des lignes strictement identiques uniquement." }
    });
  } catch (error) {
    return json({ status: "source_unavailable", isin, source: sourceUrl, retrievedAt, message: error instanceof Error ? error.message : "Erreur de lecture Amundi." }, 502);
  }
}


const YAHOO_EXCHANGE_SUFFIXES: Record<string, string> = {
  FP: ".PA", NA: ".AS", BB: ".BR", IM: ".MI", GY: ".DE",
  LN: ".L", SW: ".SW", SM: ".MC", GR: ".F", SS: ".ST"
};

function yahooSymbolFromTicker(ticker: string): string | null {
  const parts = ticker.trim().toUpperCase().split(/\s+/);
  if (parts.length < 2) return null;
  const suffix = parts[parts.length - 1];
  const exchangeSuffix = YAHOO_EXCHANGE_SUFFIXES[suffix];
  const base = parts.slice(0, -1).join(".");
  if (!exchangeSuffix || !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(base)) return null;
  return base + exchangeSuffix;
}

async function persistEtfMarketHistory(env: Env, observation: {
  isin: string; ticker: string; symbol: string; currency: string | null; exchangeName: string | null;
  adjusted: boolean; sourceUrl: string; retrievedAt: string;
  points: Array<{ date: string; close: number; rawClose: number | null; open: number | null; high: number | null; low: number | null; volume: number | null }>;
}): Promise<{ status: "stored" | "unavailable" | "basis_mismatch"; storedCount: number; totalCount: number; latestStoredDate: string | null; archivedBasis?: string; incomingBasis?: string }> {
  if (!env.HISTORY_DB) return { status: "unavailable", storedCount: 0, totalCount: 0, latestStoredDate: null };
  const db = env.HISTORY_DB;
  const expectedBasis = observation.adjusted ? "adjusted_close" : "close";
  const existingBases = await db.prepare(
    "SELECT DISTINCT price_basis AS priceBasis FROM etf_market_history WHERE isin = ? AND yahoo_symbol = ?"
  ).bind(observation.isin, observation.symbol).all<{ priceBasis: string }>();
  const storedBases = new Set((existingBases.results ?? []).map(row => row.priceBasis));
  // Keep the first archived price basis stable. Yahoo can temporarily omit its
  // adjusted series; rewriting ten years on every fallback/recovery would cause
  // a large D1 write spike. Serve the live source response without changing the
  // archive until Yahoo again returns the archived basis.
  if (storedBases.size > 1 || (storedBases.size === 1 && !storedBases.has(expectedBasis))) {
    return {
      status: "basis_mismatch",
      storedCount: 0,
      totalCount: observation.points.length,
      latestStoredDate: null,
      archivedBasis: storedBases.size === 1 ? [...storedBases][0] : "mixed",
      incomingBasis: expectedBasis
    };
  }
  const statements = observation.points.map(point => db.prepare(
    "INSERT INTO etf_market_history (isin, ticker, yahoo_symbol, observation_date, close_value, raw_close, open_value, high_value, low_value, volume, currency, exchange_name, price_basis, source_url, source_name, source_retrieved_at, collected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Yahoo Finance', ?, ?) ON CONFLICT(isin, observation_date, yahoo_symbol) DO UPDATE SET close_value = excluded.close_value, raw_close = excluded.raw_close, open_value = excluded.open_value, high_value = excluded.high_value, low_value = excluded.low_value, volume = excluded.volume, currency = excluded.currency, exchange_name = excluded.exchange_name, price_basis = excluded.price_basis, source_retrieved_at = excluded.source_retrieved_at, collected_at = excluded.collected_at WHERE excluded.observation_date >= date('now', '-7 days') AND (etf_market_history.close_value IS NOT excluded.close_value OR etf_market_history.raw_close IS NOT excluded.raw_close OR etf_market_history.open_value IS NOT excluded.open_value OR etf_market_history.high_value IS NOT excluded.high_value OR etf_market_history.low_value IS NOT excluded.low_value OR etf_market_history.volume IS NOT excluded.volume OR etf_market_history.currency IS NOT excluded.currency OR etf_market_history.exchange_name IS NOT excluded.exchange_name OR etf_market_history.price_basis IS NOT excluded.price_basis)"
  ).bind(observation.isin, observation.ticker, observation.symbol, point.date, point.close, point.rawClose, point.open, point.high, point.low, point.volume, observation.currency, observation.exchangeName, expectedBasis, observation.sourceUrl, observation.retrievedAt, observation.retrievedAt));
  for (let offset = 0; offset < statements.length; offset += 80) {
    const batch = statements.slice(offset, offset + 80);
    const results = await db.batch(batch);
    logD1BatchUsage("etf_market_history_archive", results, batch.length);
  }
  const result = await db.prepare(
    "SELECT observation_date AS date, close_value AS close, raw_close AS rawClose, open_value AS open, high_value AS high, low_value AS low, volume, currency, exchange_name AS exchangeName, price_basis AS priceBasis, source_url AS sourceUrl, source_name AS sourceName, source_retrieved_at AS sourceRetrievedAt, collected_at AS collectedAt FROM etf_market_history WHERE isin = ? AND yahoo_symbol = ? ORDER BY observation_date"
  ).bind(observation.isin, observation.symbol).all<Record<string, unknown>>();
  const stored = result.results ?? [];
  return { status: "stored", storedCount: stored.length, totalCount: observation.points.length, latestStoredDate: typeof stored[stored.length - 1]?.date === "string" ? String(stored[stored.length - 1].date) : null };
}

async function refreshStoredEtfMarketHistory(env: Env): Promise<void> {
  if (!env.HISTORY_DB) return;
  const db = env.HISTORY_DB;

  // Validate the stored ISIN/ticker/symbol triples against one fresh issuer
  // catalogue before refreshing any archived market series.
  let verifiedProducts: Array<{
    isin: string; listings?: Array<{ ticker: string; exchangePlace: string | null }>;
  }> = [];
  try {
    const catalogueResponse = await getAmundiCatalog(
      new Request("https://investpilot.internal/api/catalog/amundi")
    );
    if (!catalogueResponse.ok) return;
    const catalogue = await catalogueResponse.json() as {
      status?: string;
      products?: Array<{ isin: string; listings?: Array<{ ticker: string; exchangePlace: string | null }> }>;
    };
    if (catalogue.status !== "ok" || !Array.isArray(catalogue.products)) return;
    verifiedProducts = catalogue.products;
    // Extend scheduled refresh verification to exact iShares ISIN/ticker pairs.
    // An iShares outage must never block the already verified Amundi refresh.
    try {
      const iSharesResponse = await getIshares({
        request: new Request("https://investpilot.internal/api/catalog/ishares")
      });
      if (iSharesResponse.ok) {
        const iSharesCatalogue = await iSharesResponse.json() as {
          status?: string;
          products?: Array<{ isin: string; ticker: string | null }>;
        };
        if (iSharesCatalogue.status === "ok" && Array.isArray(iSharesCatalogue.products)) {
          const knownIsins = new Set(verifiedProducts.map(product => product.isin.toUpperCase()));
          for (const product of iSharesCatalogue.products) {
            const isin = product.isin.trim().toUpperCase();
            const ticker = product.ticker?.trim() ?? "";
            if (!knownIsins.has(isin) && /^[A-Z]{2}[A-Z0-9]{10}$/.test(isin) && ticker) {
              verifiedProducts.push({ isin, listings: [{ ticker, exchangePlace: null }] });
              knownIsins.add(isin);
            }
          }
        }
      }
    } catch {
      // Keep Amundi verification active even if iShares is temporarily unavailable.
    }
  } catch {
    return;
  }
  const productsByIsin = new Map(verifiedProducts.map(product => [product.isin.toUpperCase(), product]));
  const normalizeTicker = (value: string) => value.trim().toUpperCase().replace(/\s+/g, " ");

  const state = await db.prepare("SELECT last_key AS lastKey FROM etf_market_history_refresh_state WHERE id = 1").all<{ lastKey: string }>();
  const lastKey = state.results?.[0]?.lastKey ?? "";
  const selectBatch = (after: string) => db.prepare(
    "SELECT isin, ticker, yahoo_symbol AS yahooSymbol, isin || '|' || yahoo_symbol AS refreshKey FROM (SELECT isin, ticker, yahoo_symbol FROM etf_market_history GROUP BY isin, ticker, yahoo_symbol) WHERE (isin || '|' || yahoo_symbol) > ? ORDER BY refreshKey LIMIT 20"
  ).bind(after).all<{ isin: string; ticker: string; yahooSymbol: string; refreshKey: string }>();
  let candidates = (await selectBatch(lastKey)).results ?? [];
  if (!candidates.length) candidates = (await selectBatch("")).results ?? [];
  if (!candidates.length) return;

  const collectedAt = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const listing of candidates) {
    try {
      const product = productsByIsin.get(listing.isin.toUpperCase());
      const officialListing = product?.listings?.find(
        item => normalizeTicker(item.ticker) === normalizeTicker(listing.ticker)
      );
      const expectedSymbol = officialListing ? yahooSymbolFromTicker(officialListing.ticker) : null;
      if (!officialListing || !expectedSymbol || expectedSymbol !== listing.yahooSymbol) {
        continue;
      }

      const sourceUrl = "https://finance.yahoo.com/quote/" + encodeURIComponent(expectedSymbol) + "/history/";
      const apiUrl = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(expectedSymbol));
      apiUrl.searchParams.set("range", "5d");
      apiUrl.searchParams.set("interval", "1d");
      apiUrl.searchParams.set("events", "div,splits");
      const response = await fetch(apiUrl.toString(), { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.6)" } });
      if (!response.ok) continue;
      const payload = await response.json() as {
        chart?: { result?: Array<{
          meta?: { currency?: string; exchangeName?: string; symbol?: string };
          timestamp?: number[];
          indicators?: { quote?: Array<{ open?: (number|null)[]; high?: (number|null)[]; low?: (number|null)[]; close?: (number|null)[]; volume?: (number|null)[] }>; adjclose?: Array<{ adjclose?: (number|null)[] }> };
        }> | null };
      };
      const result = payload.chart?.result?.[0];
      if (!result || String(result.meta?.symbol ?? "").trim().toUpperCase() !== expectedSymbol.toUpperCase()) {
        continue;
      }
      const quote = result.indicators?.quote?.[0];
      const timestamps = result.timestamp ?? [];
      const adjustedValues = result.indicators?.adjclose?.[0]?.adjclose;
      const rawCloses = quote?.close ?? [];
      const adjusted = Array.isArray(adjustedValues) && adjustedValues.length === timestamps.length && adjustedValues.every(value => typeof value === "number" && Number.isFinite(value) && value > 0);
      const expectedBasis = adjusted ? "adjusted_close" : "close";
      const existingBases = await db.prepare(
        "SELECT DISTINCT price_basis AS priceBasis FROM etf_market_history WHERE isin = ? AND yahoo_symbol = ?"
      ).bind(listing.isin, expectedSymbol).all<{ priceBasis: string }>();
      const storedBases = new Set((existingBases.results ?? []).map(row => row.priceBasis));
      // The scheduled path must preserve the same archive basis as the request
      // path. Never let a temporary Yahoo fallback mix raw and adjusted closes.
      if (storedBases.size > 1 || (storedBases.size === 1 && !storedBases.has(expectedBasis))) {
        continue;
      }
      for (let index = 0; index < timestamps.length; index++) {
        const rawClose = rawCloses[index];
        const adjustedClose = adjustedValues?.[index];
        const close = adjusted ? adjustedClose : rawClose;
        if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
        const date = new Date(timestamps[index] * 1000).toISOString().slice(0, 10);
        statements.push(db.prepare(
          "INSERT INTO etf_market_history (isin, ticker, yahoo_symbol, observation_date, close_value, raw_close, open_value, high_value, low_value, volume, currency, exchange_name, price_basis, source_url, source_name, source_retrieved_at, collected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Yahoo Finance', ?, ?) ON CONFLICT(isin, observation_date, yahoo_symbol) DO UPDATE SET close_value = excluded.close_value, raw_close = excluded.raw_close, open_value = excluded.open_value, high_value = excluded.high_value, low_value = excluded.low_value, volume = excluded.volume, currency = excluded.currency, exchange_name = excluded.exchange_name, price_basis = excluded.price_basis, source_retrieved_at = excluded.source_retrieved_at, collected_at = excluded.collected_at WHERE excluded.observation_date >= date('now', '-7 days') AND (etf_market_history.close_value IS NOT excluded.close_value OR etf_market_history.raw_close IS NOT excluded.raw_close OR etf_market_history.open_value IS NOT excluded.open_value OR etf_market_history.high_value IS NOT excluded.high_value OR etf_market_history.low_value IS NOT excluded.low_value OR etf_market_history.volume IS NOT excluded.volume OR etf_market_history.currency IS NOT excluded.currency OR etf_market_history.exchange_name IS NOT excluded.exchange_name OR etf_market_history.price_basis IS NOT excluded.price_basis)"
        ).bind(listing.isin, officialListing.ticker, expectedSymbol, date, close,
          typeof rawClose === "number" && Number.isFinite(rawClose) ? rawClose : null,
          quote?.open?.[index] ?? null, quote?.high?.[index] ?? null, quote?.low?.[index] ?? null,
          quote?.volume?.[index] ?? null, result.meta?.currency ?? null, result.meta?.exchangeName ?? null,
          adjusted ? "adjusted_close" : "close", sourceUrl, collectedAt, collectedAt));
      }
    } catch {
      // Skip this listing for the current pass; the cursor still advances so
      // one broken upstream symbol cannot starve every later instrument.
      continue;
    }
  }
  for (let offset = 0; offset < statements.length; offset += 80) {
    const batch = statements.slice(offset, offset + 80);
    const results = await db.batch(batch);
    logD1BatchUsage("etf_market_history_daily_refresh", results, batch.length);
  }
  // Always advance past this batch. Failed or unsupported symbols are retried
  // after the cursor wraps, but cannot permanently block the rest of the catalogue.
  const nextKey = candidates[candidates.length - 1].refreshKey;
  await db.prepare("UPDATE etf_market_history_refresh_state SET last_key = ?, updated_at = ? WHERE id = 1").bind(nextKey, collectedAt).all();
}

const ESMA_FIRDS_SOURCE = "https://registers.esma.europa.eu/solr/esma_registers_firds/select";
const ESMA_FIRDS_PAGE_SIZE = 200;
const ESMA_FIRDS_MAX_RECORDS = 2000;

async function getEsmaInstrumentReference(request: Request): Promise<Response> {
  const isin = (new URL(request.url).searchParams.get("isin") ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) {
    return json({ status: "invalid_request", message: "Fournir un ISIN valide de 12 caractères." }, 400);
  }

  const retrievedAt = new Date().toISOString();
  const documents: unknown[] = [];
  let totalRecords: number | null = null;

  try {
    for (let start = 0; totalRecords === null || start < totalRecords; start += ESMA_FIRDS_PAGE_SIZE) {
      if (start >= ESMA_FIRDS_MAX_RECORDS) {
        return json({
          status: "reference_incomplete", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
          expectedRecords: totalRecords, retrievedRecords: documents.length,
          message: "Le nombre de cotations dépasse la limite de sécurité. Aucune liste partielle n'est présentée comme exhaustive."
        }, 502);
      }

      const upstreamUrl = new URL(ESMA_FIRDS_SOURCE);
      upstreamUrl.searchParams.set("q", `isin:${isin} AND latest_received_flag:1`);
      upstreamUrl.searchParams.set("wt", "json");
      upstreamUrl.searchParams.set("rows", String(ESMA_FIRDS_PAGE_SIZE));
      upstreamUrl.searchParams.set("start", String(start));
      upstreamUrl.searchParams.set("fl", [
        "isin", "mic", "rca_mic", "status", "status_label", "gnr_full_name",
        "gnr_short_name", "gnr_cfi_code", "valid_from_date",
        "mrkt_trdng_start_date", "mrkt_trdng_trmination_date",
        "latest_received_flag", "publication_date"
      ].join(","));

      const response = await fetchWithRetry(upstreamUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": "InvestPilot/0.11.3 (public ESMA FIRDS reference lookup)"
        }
      }, {
        attempts: 3,
        timeoutMs: 8000,
        delaysMs: [750, 1500],
        maxRetryAfterMs: 3000
      });
      if (!response.ok) {
        return json({
          status: "source_unavailable", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
          upstreamStatus: response.status,
          message: "Le registre ESMA FIRDS est indisponible. Aucune cotation n'est certifiée."
        }, 502);
      }

      const payload = await response.json() as {
        response?: { numFound?: unknown; docs?: unknown[] };
      };
      const count = payload.response?.numFound;
      const page = payload.response?.docs;
      if (!Number.isInteger(count) || Number(count) < 0 || !Array.isArray(page)) {
        return json({
          status: "unrecognized_source_format", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
          message: "La structure renvoyée par ESMA n'est pas reconnue. Aucune cotation n'est certifiée."
        }, 502);
      }
      if (totalRecords === null) totalRecords = Number(count);
      if (Number(count) !== totalRecords || page.length === 0 && start < totalRecords) {
        return json({
          status: "reference_incomplete", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
          expectedRecords: totalRecords, retrievedRecords: documents.length + page.length,
          message: "Le registre ESMA a renvoyé un résultat incomplet ou instable. Aucune liste partielle n'est présentée comme exhaustive."
        }, 502);
      }

      documents.push(...page);
      if (documents.length > ESMA_FIRDS_MAX_RECORDS) {
        return json({
          status: "reference_incomplete", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
          expectedRecords: totalRecords, retrievedRecords: documents.length,
          message: "Le nombre de cotations dépasse la limite de sécurité. Aucune liste partielle n'est présentée comme exhaustive."
        }, 502);
      }
    }

    if (totalRecords === null || documents.length !== totalRecords) {
      return json({
        status: "reference_incomplete", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
        expectedRecords: totalRecords, retrievedRecords: documents.length,
        message: "L'exhaustivité du résultat ESMA n'est pas démontrée. Aucune cotation n'est certifiée."
      }, 502);
    }

    let listings: ReturnType<typeof normalizeEsmaFirdsListings>;
    try {
      listings = normalizeEsmaFirdsListings(documents, isin, retrievedAt);
    } catch (error) {
      return json({
        status: "invalid_reference_data", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
        message: error instanceof Error ? error.message : "Les enregistrements ESMA n'ont pas passé les contrôles d'intégrité. Aucune cotation n'est certifiée."
      }, 502);
    }
    const activeCount = listings.filter(listing => listing.state === "active").length;
    const inactiveCount = listings.filter(listing => listing.state === "inactive").length;
    const unknownCount = listings.filter(listing => listing.state === "unknown").length;

    return json({
      status: listings.length ? "ok" : "not_found",
      isin,
      source: ESMA_FIRDS_SOURCE,
      sourceName: "ESMA · FIRDS · registre public de données de référence MiFIR",
      retrievedAt,
      coverage: "Référentiel européen des instruments déclarés par les plateformes et entreprises d'investissement relevant du périmètre MiFIR. Ce n'est pas un inventaire mondial de toutes les places ni un référentiel de tickers.",
      referenceCount: totalRecords,
      listingCount: listings.length,
      activeListingCount: activeCount,
      inactiveListingCount: inactiveCount,
      unknownStatusCount: unknownCount,
      listings,
      methodology: "Interrogation par ISIN et latest_received_flag=1. Les codes de statut ESMA NEWS, UNCH, MODF, TERM et CANC doivent correspondre à leur libellé officiel respectif (New, Unchanged, Modified, Terminated, Cancelled). Seuls NEWS, UNCH et MODF peuvent être actifs, et aucune date de fin antérieure ne doit contredire ce statut. Les codes/libellés inconnus ou incohérents restent non certifiés.",
      limitations: [
        "ESMA fournit un MIC et des données de référence, pas le ticker de négociation utilisé par un fournisseur de cours.",
        "La devise notionnelle de l'instrument n'est pas assimilée à la devise de négociation de chaque place.",
        "La présence dans FIRDS ne prouve pas une cotation mondiale ni une disponibilité chez un courtier."
      ]
    }, listings.length ? 200 : 404, { "Cache-Control": "public, max-age=900, s-maxage=900" });
  } catch (error) {
    return json({
      status: "source_unavailable", isin, source: ESMA_FIRDS_SOURCE, retrievedAt,
      message: error instanceof Error ? error.message : "Erreur de lecture du registre ESMA FIRDS. Aucune cotation n'est certifiée."
    }, 502);
  }
}

async function getAmundiAdjustedHistoryResponse(
  isin: string,
  verifiedProduct: { ticker: string; exchangePlace: string | null; currency: string; verificationSource: string },
  forceRefresh: boolean
): Promise<Response> {
  const apiUrl = new URL("/mapi/ProductAPI/getProductsData", AMUNDI_SOURCE).toString();
  const retrievedAt = new Date().toISOString();
  const context = {
    countryName: "France", countryCode: "FRA", googleCountryCode: "FR",
    domainName: "www.amundietf.fr", languageName: "French", languageCode: "fr",
    userProfileName: "RETAIL", bcp47Code: "fr-FR"
  };
  const dateRange = {
    startDate: new Date("1000-01-01T00:00:00.000Z").toISOString(),
    endDate: new Date("2050-01-01T00:00:00.000Z").toISOString()
  };
  const body = {
    sortCriterias: [],
    characteristics: ["ISIN", "TICKER", "CURRENCY", "SHARE_MARKETING_NAME", "NAV_DATE_DISPLAYED"],
    metrics: ["ONE_YEAR", "THREE_YEARS", "FIVE_YEARS", "TEN_YEARS"]
      .map(period => ({ indicator: "shareCumulativePerformance", period })),
    context,
    productType: "PRODUCT",
    historics: [{ indicator: "countervalorisedAdjustedNAV", ...dateRange }],
    url: true,
    filters: [{
      filterType: "CHARACTERISTICS", fieldName: "ISIN",
      queryOperation: "IN", valid: true, values: [isin]
    }]
  };

  try {
    const response = await fetchWithRetry(apiUrl, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: new URL(AMUNDI_SOURCE).origin,
        Referer: AMUNDI_SOURCE,
        "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.12.13)"
      },
      body: JSON.stringify(body)
    }, { attempts: 2, timeoutMs: 20000, delaysMs: [1000], maxRetryAfterMs: 3000 });

    if (!response.ok) return json({
      status: "source_unavailable", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [], upstreamStatus: response.status,
      message: "Amundi ne fournit pas l'historique officiel de VL ajustée pour le moment. Aucun historique Yahoo brut n'est utilisé en remplacement."
    }, 502);

    const payload = await response.json() as {
      products?: Array<{
        characteristics?: Record<string, unknown>;
        metrics?: Array<{ indicator?: string; period?: string; value?: unknown; unit?: unknown }>;
        historics?: unknown;
      }>;
    };
    const product = payload.products?.find(item =>
      String(item.characteristics?.ISIN ?? "").trim().toUpperCase() === isin
    );
    if (!product) return json({
      status: "instrument_not_in_amundi_history_response", isin,
      ticker: verifiedProduct.ticker, source: apiUrl, retrievedAt, points: [],
      message: "L'API historique Amundi n'a pas confirmé l'ISIN demandé. Aucun historique n'est attribué."
    }, 502);

    const parsed = parseAmundiAdjustedNavHistory(product.historics);
    if (!parsed.valid) return json({
      status: "amundi_adjusted_history_invalid", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [],
      dataQuality: { status: "rejected", issues: parsed.issues },
      message: "L'historique de VL ajustée Amundi est incomplet ou incohérent. Aucune courbe n'est publiée."
    }, 502);

    const seriesAudit = auditHistoricalCloseSeries(parsed.points);
    if (!seriesAudit.valid) return json({
      status: "historical_data_integrity_failed", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [],
      dataQuality: { status: "rejected", issues: seriesAudit.issues },
      message: "La série ajustée Amundi contient des dates ou valeurs invalides. Aucune courbe n'est publiée."
    }, 502);

    const calculatedReturns = calculateTrailingReturns(parsed.points);
    const returnAudit = auditTrailingReturns(parsed.points, calculatedReturns);
    if (!returnAudit.valid) return json({
      status: "performance_integrity_failed", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [],
      dataQuality: { status: "rejected", issues: returnAudit.issues },
      message: "Les rendements calculés ne se réconcilient pas avec les observations exactes du graphique Amundi."
    }, 502);

    const reconciliation = reconcileAmundiAdjustedNavReturns(parsed.points, product.metrics, 0.01);
    if (reconciliation.status === "mismatch") return json({
      status: "performance_integrity_failed", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [],
      dataQuality: { status: "rejected", issues: reconciliation.issues, officialReconciliation: reconciliation.comparisons },
      message: "Les rendements de la VL ajustée ne concordent pas avec les performances cumulées officielles Amundi. La courbe est bloquée."
    }, 502);

    const yearEnds = new Map<number, (typeof parsed.points)[number]>();
    for (const point of parsed.points) yearEnds.set(Number(point.date.slice(0, 4)), point);
    const annualReturns = [...yearEnds.keys()].sort((a,b)=>a-b).flatMap(year => {
      const previous = yearEnds.get(year - 1);
      const current = yearEnds.get(year);
      if (!previous || !current) return [];
      const returnPct = calculateReturnPct(previous.close, current.close);
      if (returnPct === null) return [];
      return [{
        year, returnPct, fromDate: previous.date, toDate: current.date,
        period: year === new Date().getUTCFullYear() ? "year_to_date" : "calendar_year"
      }];
    });
    const points = parsed.points.map(point => ({
      ...point, rawClose: null, open: null, high: null, low: null, volume: null
    }));
    const first = points[0];
    const last = points[points.length - 1];
    const methodology = "VL ajustée officielle Amundi (countervalorisedAdjustedNAV), intégrant les distributions selon le référentiel de l'émetteur. Les valeurs sont exprimées en points d'indice ajusté et non en EUR. Les rendements 1/3/5/10 ans sont recalculés depuis cette même série puis rapprochés des métriques shareCumulativePerformance d'Amundi avec une tolérance de 0,01 point.";

    return json({
      status: "ok",
      source: apiUrl,
      sourceName: "Amundi · VL ajustée officielle",
      isin,
      ticker: verifiedProduct.ticker,
      symbol: null,
      currency: null,
      exchangeName: null,
      adjusted: true,
      adjustedFallbackReason: null,
      from: first.date,
      to: last.date,
      retrievedAt,
      points,
      annualReturns,
      trailingReturns: reconciliation.trailingReturns,
      dataQuality: {
        status: reconciliation.status,
        checkedPeriods: reconciliation.checkedPeriods,
        pointCount: seriesAudit.pointCount,
        firstDate: seriesAudit.firstDate,
        lastDate: seriesAudit.lastDate,
        checks: [
          "ISIN vérifié auprès du catalogue officiel Amundi",
          "historique countervalorisedAdjustedNAV récupéré auprès d'Amundi",
          "dates ISO valides, strictement chronologiques et sans doublons",
          "valeurs ajustées positives et finies",
          "rendements recalculés depuis les mêmes points que le graphique",
          "rendements rapprochés des métriques shareCumulativePerformance Amundi"
        ],
        officialReconciliation: {
          status: reconciliation.status,
          tolerancePp: 0.01,
          comparisons: reconciliation.comparisons,
          issues: reconciliation.issues
        }
      },
      returnBasis: "amundi_countervalorised_adjusted_nav",
      verifiedListing: {
        isin, ticker: verifiedProduct.ticker, exchangePlace: verifiedProduct.exchangePlace,
        verificationSource: verifiedProduct.verificationSource, verifiedAt: retrievedAt
      },
      shareClassCurrency: verifiedProduct.currency || null,
      storage: {
        status: "skipped", storedCount: 0, totalCount: points.length, latestStoredDate: null,
        layer: "amundi_adjusted_nav",
        methodology: "Historique officiel récupéré à la demande depuis Amundi ; aucune écriture D1 afin de préserver le quota gratuit."
      },
      methodology
    }, 200, { "Cache-Control": forceRefresh ? "no-store" : "public, max-age=21600, s-maxage=21600" });
  } catch (error) {
    return json({
      status: "source_unavailable", isin, ticker: verifiedProduct.ticker,
      source: apiUrl, retrievedAt, points: [],
      message: error instanceof Error ? error.message : "Erreur de lecture de l'historique ajusté Amundi."
    }, 502);
  }
}

async function getEtfHistory(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const archiveRequested = url.searchParams.get("archive") !== "0";
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const isin = (url.searchParams.get("isin") ?? "").trim().toUpperCase();
  const requestedTicker = (url.searchParams.get("ticker") ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) {
    return json({ status: "invalid_request", message: "ISIN invalide." }, 400);
  }
  if (!requestedTicker) {
    return json({ status: "invalid_request", message: "Ticker de cotation manquant." }, 400);
  }

  // Verify against the official catalogue of the issuer, not Amundi alone.
  // Amundi remains the first source; iShares is checked when no exact Amundi
  // ISIN/ticker pair exists. No browser-provided ticker is trusted by itself.
  let verifiedProduct: {
    isin: string; ticker: string; exchangePlace: string | null; currency: string; mic?: string | null;
    listings?: Array<{ ticker: string; exchangePlace: string | null }>;
    verificationSource: string;
  } | undefined;
  try {
    const normalizeTicker = (value: string) => value.trim().toUpperCase().replace(/\s+/g, " ");
    const amundiProducts = await getCachedAmundiHistoryCatalogue(url.origin);
    const amundiProduct = amundiProducts.find(product => product.isin.toUpperCase() === isin);
    const amundiListing = amundiProduct && (
      amundiProduct.listings?.find(listing => normalizeTicker(listing.ticker) === requestedTicker)
      ?? (normalizeTicker(amundiProduct.ticker) === requestedTicker
        ? { ticker: amundiProduct.ticker, exchangePlace: amundiProduct.exchangePlace }
        : undefined)
    );
    if (amundiProduct && amundiListing) {
      verifiedProduct = { ...amundiProduct, ...amundiListing, verificationSource: AMUNDI_SOURCE };
    }

    if (!verifiedProduct) {
      const bnpProducts = await getCachedBnpHistoryCatalogue(url.origin);
      const bnpProduct = bnpProducts.find(product =>
        product.isin.trim().toUpperCase() === isin
        && normalizeTicker(product.ticker) === requestedTicker
      );
      if (bnpProduct) verifiedProduct = { ...bnpProduct, verificationSource: bnpProduct.verificationSource ?? "https://www.bnpparibas-am.com/" };
    }

    if (!verifiedProduct) {
      const iSharesProducts = await getCachedIsharesHistoryCatalogue(url.origin);
      const iSharesProduct = iSharesProducts.find(product =>
        product.isin.trim().toUpperCase() === isin
        && normalizeTicker(product.ticker) === requestedTicker
      );
      if (iSharesProduct) {
        verifiedProduct = { ...iSharesProduct, verificationSource: "https://www.ishares.com/" };
      }
    }
  } catch {
    return json({
      status: "instrument_verification_unavailable", isin, ticker: requestedTicker,
      message: "Impossible de vérifier l'identité de l'instrument auprès des catalogues officiels."
    }, 503);
  }

  if (!verifiedProduct) {
    return json({
      status: "instrument_not_in_verified_catalogue", isin, ticker: requestedTicker,
      message: "La paire ISIN / ticker n'a pas été retrouvée dans un catalogue officiel vérifié. Aucun historique n'est attribué."
    }, 404);
  }

  if (verifiedProduct.verificationSource === AMUNDI_SOURCE) {
    return getAmundiAdjustedHistoryResponse(isin, verifiedProduct, forceRefresh);
  }

  const verifiedListing = { ticker: verifiedProduct.ticker, exchangePlace: verifiedProduct.exchangePlace, mic: verifiedProduct.mic ?? null };

  const verifiedTicker = verifiedListing.ticker;
  const verifiedExchangePlace = verifiedListing.exchangePlace;
  const symbol = yahooSymbolFromTicker(verifiedTicker);
  if (!symbol) {
    return json({
      status: "unsupported_verified_listing", isin, ticker: verifiedTicker,
      exchangePlace: verifiedExchangePlace, verificationSource: verifiedProduct.verificationSource,
      message: "La cotation est identifiée par l'émetteur, mais sa correspondance Yahoo n'est pas prise en charge. Aucun symbole de remplacement n'est inventé."
    }, 200);
  }
  const sourceUrl = "https://finance.yahoo.com/quote/" + encodeURIComponent(symbol) + "/history/";
  const apiUrl = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(symbol));
  // Request a 14-day buffer before the 10-year anniversary. Yahoo's range=10y
  // starts at the request date, which can omit the prior trading close needed
  // for a valid 10-year calculation when the latest session is not today.
  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() - 14));
  const periodEnd = new Date(now.getTime() + 86400000);
  apiUrl.searchParams.set("period1", String(Math.floor(periodStart.getTime() / 1000)));
  apiUrl.searchParams.set("period2", String(Math.floor(periodEnd.getTime() / 1000)));
  apiUrl.searchParams.set("interval", "1d");
  apiUrl.searchParams.set("events", "div,splits");
  const retrievedAt = new Date().toISOString();
  try {
    const response = await fetchWithRetry(apiUrl.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.6)"
      }
    }, { attempts: 2, timeoutMs: 15000, delaysMs: [1000], maxRetryAfterMs: 3000 });
    if (!response.ok) return json({
      status: "source_unavailable", source: sourceUrl, retrievedAt, points: [],
      upstreamStatus: response.status,
      message: "Yahoo Finance ne fournit pas l'historique de cette cotation pour le moment. Aucun cours n'est inventé."
    }, 502);
    const payload = await response.json() as {
      chart?: {
        error?: { code?: string; description?: string } | null;
        result?: Array<{
          meta?: { currency?: string; exchangeName?: string; symbol?: string };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{ open?: (number|null)[]; high?: (number|null)[]; low?: (number|null)[]; close?: (number|null)[]; volume?: (number|null)[] }>;
            adjclose?: Array<{ adjclose?: (number|null)[] }>;
          };
        }> | null;
      };
    };
    const result = payload.chart?.result?.[0];
    const returnedSymbol = String(result?.meta?.symbol ?? "").trim().toUpperCase();
    if (returnedSymbol !== symbol.toUpperCase()) {
      return json({
        status: "yahoo_symbol_mismatch", isin, ticker: verifiedTicker, symbol,
        yahooReturnedSymbol: returnedSymbol || null,
        exchangePlace: verifiedExchangePlace,
        source: sourceUrl, retrievedAt,
        message: "Yahoo Finance n'a pas confirmé le symbole exact attendu. Les données reçues sont rejetées et ne sont pas archivées."
      }, 502);
    }
    const quote = result?.indicators?.quote?.[0];
    const timestamps = result?.timestamp ?? [];
    const adjustedValues = result?.indicators?.adjclose?.[0]?.adjclose;
    const rawCloses = quote?.close ?? [];
    const adjusted = Array.isArray(adjustedValues) && adjustedValues.length === timestamps.length && adjustedValues.every(value => typeof value === "number" && Number.isFinite(value) && value > 0);
    const adjustedFallbackReason = Array.isArray(adjustedValues) && !adjusted ? "incomplete_adjusted_series" : null;
    const points = timestamps.flatMap((timestamp, index) => {
      const rawClose = rawCloses[index];
      const adjustedClose = adjustedValues?.[index];
      const close = adjusted ? adjustedClose : rawClose;
      if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) return [];
      return [{
        date: new Date(timestamp * 1000).toISOString().slice(0,10),
        close,
        rawClose: typeof rawClose === "number" && Number.isFinite(rawClose) ? rawClose : null,
        open: quote?.open?.[index] ?? null,
        high: quote?.high?.[index] ?? null,
        low: quote?.low?.[index] ?? null,
        volume: quote?.volume?.[index] ?? null
      }];
    }).sort((a,b)=>a.date.localeCompare(b.date));
    if (!points.length) return json({
      status: "no_history", source: sourceUrl, retrievedAt, points: [],
      message: payload.chart?.error?.description || "Yahoo Finance n'a retourné aucun cours historique exploitable pour cette cotation."
    }, 200, { "Cache-Control": "public, max-age=3600, s-maxage=3600" });
    let storage: { status: "stored" | "unavailable" | "basis_mismatch" | "skipped"; storedCount: number; totalCount: number; latestStoredDate: string | null; archivedBasis?: string; incomingBasis?: string } = archiveRequested
      ? { status: "unavailable", storedCount: 0, totalCount: 0, latestStoredDate: null }
      : { status: "skipped", storedCount: 0, totalCount: points.length, latestStoredDate: null };
    let displayedPoints = points;
    if (archiveRequested && env.HISTORY_DB) {
      try {
        storage = await persistEtfMarketHistory(env, {
          isin, ticker: verifiedTicker, symbol, currency: result?.meta?.currency ?? null,
          exchangeName: result?.meta?.exchangeName ?? null, adjusted, sourceUrl, retrievedAt, points
        });
        if (storage.status === "stored") {
          const stored = await env.HISTORY_DB.prepare(
            "SELECT observation_date AS date, close_value AS close, raw_close AS rawClose, open_value AS open, high_value AS high, low_value AS low, volume FROM etf_market_history WHERE isin = ? AND yahoo_symbol = ? AND observation_date >= date('now', '-10 years', '-14 days') ORDER BY observation_date"
          ).bind(isin, symbol).all<{ date: string; close: number; rawClose: number | null; open: number | null; high: number | null; low: number | null; volume: number | null }>();
          if (stored.results?.length) displayedPoints = stored.results;
        }
      } catch {
        storage = { status: "unavailable", storedCount: 0, totalCount: points.length, latestStoredDate: null };
      }
    }
    const seriesAudit = auditHistoricalCloseSeries(displayedPoints);
    if (!seriesAudit.valid) {
      return json({
        status: "historical_data_integrity_failed", isin, ticker: verifiedTicker, symbol,
        source: sourceUrl, retrievedAt, points: [],
        dataQuality: { status: "rejected", issues: seriesAudit.issues },
        message: "L’historique contient des observations invalides, dupliquées ou non chronologiques. Aucune courbe ni performance n’est publiée."
      }, 502);
    }
    const trailingReturns = calculateTrailingReturns(displayedPoints);
    const trailingAudit = auditTrailingReturns(displayedPoints, trailingReturns);
    if (!trailingAudit.valid) {
      return json({
        status: "performance_integrity_failed", isin, ticker: verifiedTicker, symbol,
        source: sourceUrl, retrievedAt, points: [],
        dataQuality: { status: "rejected", issues: trailingAudit.issues },
        message: "Les rendements calculés ne se réconcilient pas avec les observations exactes du graphique. Les résultats sont bloqués."
      }, 502);
    }
    const displayYearEnds = new Map<number, (typeof displayedPoints)[number]>();
    for (const point of displayedPoints) displayYearEnds.set(Number(point.date.slice(0,4)), point);
    const displayAnnualReturns = [...displayYearEnds.keys()].sort((a,b)=>a-b).flatMap(year => {
      const previousYearEnd = displayYearEnds.get(year - 1);
      const currentYearEnd = displayYearEnds.get(year);
      if (!previousYearEnd || !currentYearEnd) return [];
      const returnPct = calculateReturnPct(previousYearEnd.close, currentYearEnd.close);
      if (returnPct === null) return [];
      return [{ year, returnPct,
        fromDate: previousYearEnd.date, toDate: currentYearEnd.date,
        period: year === new Date().getUTCFullYear() ? "year_to_date" : "calendar_year" }];
    });
    return json({
      status: "ok", source: sourceUrl, sourceName: "Yahoo Finance · historique quotidien",
      isin, ticker: verifiedTicker, symbol, currency: result?.meta?.currency ?? null,
      exchangeName: result?.meta?.exchangeName ?? null,
      adjusted, from: displayedPoints[0].date, to: displayedPoints[displayedPoints.length-1].date,
      retrievedAt, points: displayedPoints, annualReturns: displayAnnualReturns,
      trailingReturns,
      dataQuality: { status: "validated", checkedPeriods: trailingAudit.checkedPeriods, pointCount: seriesAudit.pointCount, firstDate: seriesAudit.firstDate, lastDate: seriesAudit.lastDate, checks: ["dates ISO valides", "ordre chronologique strict", "absence de dates dupliquées", "cours positifs et finis", "rendements 1/3/5/10 ans recalculés depuis les mêmes points que le graphique"] },
      returnBasis: adjusted ? "yahoo_adjusted_close" : "yahoo_raw_close_ex_distributions",
      verifiedListing: {
        isin, ticker: verifiedTicker, exchangePlace: verifiedExchangePlace, mic: verifiedListing.mic,
        yahooSymbol: symbol, verificationSource: verifiedProduct.verificationSource, verifiedAt: retrievedAt
      },
      shareClassCurrency: verifiedProduct.currency || null,
      storage: { ...storage, layer: "etf_market_history", methodology: storage.status === "skipped" ? "Préchargement automatique sans archivage D1 afin de préserver les quotas gratuits ; l'historique complet est utilisé pour calculer et afficher les rendements." : "Observations quotidiennes Yahoo Finance archivées dans D1 par ISIN, symbole de cotation et date. La première consultation importe l'historique fourni par la source ; les consultations suivantes actualisent uniquement la séance courante et conservent les dates historiques." },
      adjustedFallbackReason,
      methodology: adjusted
        ? "Cours de clôture ajustés retournés par la source, avec les événements de dividendes et de fractionnement demandés. Historique disponible jusqu'à dix ans selon l'ancienneté de la cotation."
        : adjustedFallbackReason
          ? "La série ajustée fournie par la source est incomplète. Toute la courbe utilise donc les clôtures brutes ; aucun point ajusté et non ajusté n'est mélangé."
          : "Cours de clôture bruts retournés par la source : la série n'intègre pas les distributions. Historique disponible jusqu'à dix ans selon l'ancienneté de la cotation."
    }, 200, { "Cache-Control": forceRefresh ? "no-store" : "public, max-age=21600, s-maxage=21600" });
  } catch (error) {
    return json({ status: "source_unavailable", source: sourceUrl, retrievedAt, points: [],
      message: error instanceof Error ? error.message : "Erreur de lecture de l'historique Yahoo Finance." }, 502);
  }
}

const INSURANCE_FEES_CSV = "https://www.data.gouv.fr/api/1/datasets/r/3a1608bf-25e2-421f-bbd5-e46ae42256ab";
const INSURANCE_EURO_CSV = "https://www.data.gouv.fr/api/1/datasets/r/d6c8853b-b38e-4aa3-a119-4cb7935429a6";

function parseCsvDocument(input: string): Record<string, string>[] {
  const source = input.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (() => {
    const counts = [",", ";", "\t"].map(separator => {
      let quoted = false, count = 0;
      for (let i = 0; i < firstLine.length; i++) {
        if (firstLine[i] === '"') quoted = !quoted;
        else if (firstLine[i] === separator && !quoted) count++;
      }
      return count;
    });
    return [",", ";", "\t"][counts.indexOf(Math.max(...counts))];
  })();
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(field.trim()); field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field.trim()); field = "";
      if (row.some(value => value.length)) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(value => value.length)) rows.push(row);
  if (rows.length < 2) throw new Error("CSV assurance-vie vide ou non reconnu");
  const headers = rows[0].map(value => value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  if (!headers.includes("slug") || !headers.includes("contrat")) throw new Error("En-têtes CSV assurance-vie non reconnus");
  return rows.slice(1).map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function nullableNumber(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const compact = value.trim().replace(/\s/g, "").replace(/%$/, "");
  const normalized = compact.includes(",") && !compact.includes(".")
    ? (/,\d{3}$/.test(compact) ? compact.replace(/,/g, "") : compact.replace(",", "."))
    : compact.replace(/,/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function assuranceVieType(value: string): boolean {
  const normalized = value.toLowerCase().replace(/[\s_-]/g, "");
  return normalized === "av" || normalized.includes("assurancevie");
}

const INSURANCE_EURO_SOURCE_URL = "https://www.data.gouv.fr/api/1/datasets/r/d6c8853b-b38e-4aa3-a119-4cb7935429a6";

async function persistAssuranceEuroRates(env: Env, rows: Record<string, string>[]): Promise<number> {
  if (!env.HISTORY_DB) throw new Error("Binding D1 HISTORY_DB absent");
  const database = env.HISTORY_DB;
  const collectedAt = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const row of rows) {
    if (!row.slug || !assuranceVieType(row.type ?? "")) continue;
    for (const [key, raw] of Object.entries(row)) {
      const match = /^taux_(\d{4})_pct$/.exec(key);
      if (!match) continue;
      const rate = nullableNumber(raw);
      if (rate === null || rate <= -100 || rate >= 1000) continue;
      const sql = "INSERT INTO assurance_euro_rates (contract_slug, fund_name, rate_year, rate_pct, source_url, source_checked_at, collected_date, collected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(contract_slug, rate_year, source_url, collected_date) DO NOTHING";
      statements.push(database.prepare(sql).bind(row.slug, row.fonds_euros || null, Number(match[1]), rate, row.url_source_principale || INSURANCE_EURO_SOURCE_URL, row.date_releve || null, collectedAt.slice(0, 10), collectedAt));
    }
  }
  for (let offset = 0; offset < statements.length; offset += 80) {
    const batch = statements.slice(offset, offset + 80);
    const results = await database.batch(batch);
    logD1BatchUsage("assurance_euro_rate_snapshot", results, batch.length);
  }
  return statements.length;
}

async function getAssuranceVieHistory(request: Request, env: Env): Promise<Response> {
  const slug = (new URL(request.url).searchParams.get("slug") ?? "").trim();
  if (!slug || slug.length > 200) return json({ status: "invalid_request", message: "Fournir le slug du contrat." }, 400);
  try {
    if (!env.HISTORY_DB) throw new Error("Binding D1 HISTORY_DB absent");
    const result = await env.HISTORY_DB.prepare("SELECT contract_slug AS slug, fund_name AS fundName, rate_year AS year, rate_pct AS ratePct, source_url AS sourceUrl, source_checked_at AS sourceCheckedAt, collected_date AS collectedDate, collected_at AS collectedAt FROM assurance_euro_rates WHERE contract_slug = ? ORDER BY rate_year, collected_at").bind(slug).all();
    return json({ status: "ok", layer: "euro_fund", slug, count: result.results.length, observations: result.results, methodology: "Taux annuels publiés par année source, archivés sous forme de snapshots datés lors des collectes quotidiennes. La date de collecte InvestPilot est distincte de l’année de rendement ; ces snapshots ne constituent pas des rendements quotidiens." }, 200, { "Cache-Control": "public, max-age=300, s-maxage=600" });
  } catch (error) {
    return json({ status: "database_unavailable", message: error instanceof Error ? error.message : "Lecture D1 impossible." }, 503);
  }
}

async function getAssuranceVieContracts(env: Env): Promise<Response> {
  const retrievedAt = new Date().toISOString();
  try {
    const [feesResponse, euroResponse] = await Promise.all([
      fetch(INSURANCE_FEES_CSV, { headers: { Accept: "text/csv,*/*" } }),
      fetch(INSURANCE_EURO_CSV, { headers: { Accept: "text/csv,*/*" } })
    ]);
    if (!feesResponse.ok || !euroResponse.ok) {
      return json({ status: "source_unavailable", retrievedAt, message: "Un des jeux de données publics assurance-vie est indisponible. Aucune donnée partielle n'est affichée." }, 502);
    }
    const [feeRows, euroRows] = await Promise.all([
      feesResponse.text().then(parseCsvDocument),
      euroResponse.text().then(parseCsvDocument)
    ]);
    let historyStored = 0;
    let historyStatus = "ok";
    try {
      historyStored = await persistAssuranceEuroRates(env, euroRows);
    } catch {
      // A D1 migration or transient database issue must not hide valid public contract data.
      historyStatus = "database_unavailable";
    }
    const feeBySlug = new Map(feeRows.filter(row => row.slug && assuranceVieType(row.type ?? "")).map(row => [row.slug, row] as const));
    const euroBySlug = new Map(euroRows.filter(row => row.slug && assuranceVieType(row.type ?? "")).map(row => [row.slug, row] as const));
    const assuranceSlugs = [...new Set([...feeBySlug.keys(), ...euroBySlug.keys()])];
    const availableRateYears = Array.from({ length: 16 }, (_, index) => 2015 + index)
      .filter(year => year <= new Date().getUTCFullYear() - 1 && euroRows.some(row => nullableNumber(row[`taux_${year}_pct`]) !== null));
    const performanceEndYear = availableRateYears.length ? Math.max(...availableRateYears) : 2025;
    const buildEuroPerformance = (euro: Record<string, string>, years: number) => {
      const fromYear = performanceEndYear - years + 1;
      const annualRates = Array.from({ length: years }, (_, index) => nullableNumber(euro[`taux_${fromYear + index}_pct`]));
      const observations = annualRates.filter((rate): rate is number => rate !== null).length;
      if (observations !== years || annualRates.some(rate => rate === null || rate <= -100)) {
        return { annualizedPct: null, cumulativePct: null, years, fromYear, toYear: performanceEndYear, observations };
      }
      const growth = (annualRates as number[]).reduce((factor, rate) => factor * (1 + rate / 100), 1);
      return {
        annualizedPct: (Math.pow(growth, 1 / years) - 1) * 100,
        cumulativePct: (growth - 1) * 100,
        years, fromYear, toYear: performanceEndYear, observations
      };
    };
    const contracts = assuranceSlugs.map(slug => {
      const row: Record<string, string> = feeBySlug.get(slug) ?? {};
      const euro: Record<string, string> = euroBySlug.get(slug) ?? {};
      return {
        slug,
        name: row.contrat || euro.contrat || slug,
        insurer: row.assureur || euro.assureur || null,
        distributor: row.courtier || euro.courtier || null,
        management: row.gestion || euro.gestion || null,
        entryFeePct: nullableNumber(row.frais_versement_pct),
        ucManagementFeePct: nullableNumber(row.frais_gestion_uc_pct),
        euroManagementFeePct: nullableNumber(row.frais_gestion_fonds_euros_pct),
        arbitrationFeePct: nullableNumber(row.frais_arbitrage_pct),
        supportCount: nullableNumber(row.nombre_supports),
        etfCount: nullableNumber(row.nombre_etf),
        scpiCount: nullableNumber(row.nombre_scpi),
        minimumInitialEur: nullableNumber(row.versement_initial_min_eur),
        euroFund: euro.fonds_euros || null,
        euroRate2025Pct: nullableNumber(euro.taux_2025_pct),
        euroRate2024Pct: nullableNumber(euro.taux_2024_pct),
        euroRate2023Pct: nullableNumber(euro.taux_2023_pct),
        annualRates: Array.from({ length: performanceEndYear - 2015 + 1 }, (_, index) => {
          const year = 2015 + index;
          return { year, ratePct: nullableNumber(euro["taux_" + year + "_pct"]) };
        }),
        euroPerformance: {
          "1": buildEuroPerformance(euro, 1),
          "3": buildEuroPerformance(euro, 3),
          "5": buildEuroPerformance(euro, 5),
          "8": buildEuroPerformance(euro, 8)
        },
        feeCheckedAt: row.date_releve || null,
        rateCheckedAt: euro.date_releve || null,
        contractSourceUrl: row.url_source_principale || null,
        rateSourceUrl: euro.url_source_principale || null,
        detailUrl: row.url_fiche_savoirplacer || euro.url_fiche_savoirplacer || null
      };
    }).sort((a, b) => a.name.localeCompare(b.name, "fr"));
    if (!contracts.length) throw new Error("Aucun contrat d'assurance-vie reconnu dans les fichiers sources");
    return json({
      status: "ok",
      sourceName: "Savoir Placer · jeux de données ouverts publiés sur data.gouv.fr",
      retrievedAt,
      sourceLicense: "Licence Ouverte / Open Licence 2.0",
      sourceUrls: {
        fees: "https://www.data.gouv.fr/datasets/frais-des-contrats-dassurance-vie-et-per-contrat-par-contrat",
        euroRates: "https://www.data.gouv.fr/datasets/taux-des-fonds-euros-des-contrats-dassurance-vie-et-per"
      },
      methodology: "Tous les contrats identifiés comme assurance-vie dans le fichier des frais sont conservés, sans filtre sur le nombre d'ETF ni sur le nombre de supports. Le classement porte uniquement sur le fonds euros : rendement annualisé composé (CAGR) et rendement cumulé calculés à partir des taux annuels publiés. Une période n'est classable que si toutes ses années sont renseignées ; les données manquantes restent nulles. Les performances des unités de compte et des gestions pilotées ne sont pas assimilées à celles du contrat.",
      performanceEndYear,
      rateDefinition: "Taux du fonds euros nets des frais de gestion du contrat et bruts des prélèvements sociaux ; bonus conditionnels non inclus.",
      contractCount: contracts.length,
      sourceCoverage: {
        feeRows: feeRows.length,
        feeAssuranceVieRows: feeRows.filter(row => assuranceVieType(row.type ?? "")).length,
        euroRows: euroRows.length,
        euroAssuranceVieRows: euroRows.filter(row => assuranceVieType(row.type ?? "")).length,
        coverageNotice: "Référentiel issu des contrats recensés dans les deux jeux de données Savoir Placer ; il ne constitue pas un inventaire exhaustif et certifié de tout le marché français."
      },
      history: { layer: 'euro_fund', status: historyStatus, processedRows: historyStored, endpoint: '/api/assurance-vie/history?slug={contract_slug}' },
      contracts
    }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({
      status: "source_unavailable",
      retrievedAt,
      message: error instanceof Error ? error.message : "Erreur de lecture des jeux de données assurance-vie."
    }, 502);
  }
}


export default {
  async scheduled(_event: { cron?: string }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil((async () => {
      const tasks = await Promise.allSettled([
        (async () => {
          const response = await fetch(INSURANCE_EURO_CSV, { headers: { Accept: "text/csv,*/*" } });
          if (!response.ok) throw new Error("Source fonds euros indisponible: HTTP " + response.status);
          const rows = parseCsvDocument(await response.text());
          await persistAssuranceEuroRates(env, rows);
        })(),
        refreshStoredEtfMarketHistory(env)
      ]);
      for (const task of tasks) {
        if (task.status === "rejected") {
          console.error("Échec d'une collecte planifiée InvestPilot:", task.reason);
        }
      }
    })());
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "GET") return json({ status: "method_not_allowed" }, 405, { Allow: "GET" });
      if (url.pathname === "/api/health") {
        return json({ status: "ok", service: "investpilot-api", version: APP_VERSION, timestamp: new Date().toISOString() });
      }
      if (url.pathname === "/api/catalog/amundi") return getAmundiCatalog(request);
      if (url.pathname === "/api/catalog/amundi-pea") return getAmundiPea({ request });
      if (url.pathname === "/api/catalog/amundi-av") return getAmundiAv({ request });
      if (url.pathname === "/api/catalog/bnp-paribas") return getBnpParibas({ request });
      if (url.pathname === "/api/catalog/ishares") return getIshares({ request });
      if (url.pathname === "/api/catalog/xtrackers") return getXtrackers({ request });
      if (url.pathname === "/api/catalog/fortuneo") return getFortuneo({ request });
      if (url.pathname === "/api/fcpe/history") return getAmundiFcpeHistory(request);
      if (url.pathname === "/api/market/fx") return getEcbFx();
      if (url.pathname === "/api/assurance-vie/contracts") return getAssuranceVieContracts(env);
      if (url.pathname === "/api/assurance-vie/history") return getAssuranceVieHistory(request, env);
      if (url.pathname === "/api/market/euronext") return getEuronextTrades(request);
      if (url.pathname === "/api/market/reference/esma") return getEsmaInstrumentReference(request);
      if (url.pathname === "/api/market/history") return getEtfHistory(request, env);
      return json({ status: "not_found", path: url.pathname }, 404);
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    // Always revalidate the SPA document so browsers cannot keep an old
    // app-version bundle after a successful Worker deployment. Hashed assets
    // retain their normal cache policy.
    if ((headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      headers.set("Cache-Control", "no-store, max-age=0");
    }
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(name)) headers.set(name, value);
    }
    if (url.protocol === "https:" && !headers.has("Strict-Transport-Security")) {
      headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
};
