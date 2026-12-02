import { onRequestGet as getAmundiPea } from "../functions/api/catalog/amundi-pea";
import { onRequestGet as getAmundiAv } from "../functions/api/catalog/amundi-av";
import { onRequestGet as getBnpParibas } from "../functions/api/catalog/bnp-paribas";
import { onRequestGet as getIshares } from "../functions/api/catalog/ishares";
import { onRequestGet as getXtrackers } from "../functions/api/catalog/xtrackers";
import { getVerifiedEtfRiskIndicator } from "./lib/etf-risk";
import { buildAmundiPageUrls, countUniqueAmundiProducts, extractAmundiTotal, parseAmundiRows } from "./lib/amundi-parser";
import etfRiskRegistry from "../data/amundi-etf-risk-verified.json";
import insuranceRiskRegistry from "../data/assurance-vie-uc-risk-verified.json";

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const AMUNDI_SOURCE = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche";
const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });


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
        metrics?: Array<{ indicator?: string; period?: string; value?: unknown }>;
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
    // The generic MAPI PRODUCT feed also contains non-ETF ETPs. The finder
    // catalogue must not expose them as ETFs; retain ETCs because Amundi lists
    // its Physical Gold ETC in the public finder.
    const visibleProducts = franceRetailVisibleProducts.filter(product =>
      String(product.characteristics?.SHARE_CLASS_TYPE ?? "").trim().toUpperCase() !== "ETP"
    );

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
      const productMetrics = Array.isArray(product.metrics) ? product.metrics : [];
      const performance = (period: string) => {
        const aliases: Record<string, string[]> = {
          YEAR_TO_DATE: ["YEAR_TO_DATE", "YTD", "YTD_PERFORMANCE"],
          ONE_YEAR: ["ONE_YEAR", "1_YEAR", "1Y", "ONE_YEAR_PERFORMANCE"],
          THREE_YEARS: ["THREE_YEARS", "3_YEARS", "3Y", "THREE_YEARS_PERFORMANCE"],
          FIVE_YEARS: ["FIVE_YEARS", "5_YEARS", "5Y", "FIVE_YEARS_PERFORMANCE"],
          TEN_YEARS: ["TEN_YEARS", "10_YEARS", "10Y", "TEN_YEARS_PERFORMANCE"]
        };
        const acceptedPeriods = aliases[period] ?? [period];
        const metric = productMetrics.find(item =>
          ["SHARECUMULATIVEPERFORMANCE", "PERFORMANCE"].includes(String(item.indicator ?? "").toUpperCase())
          && acceptedPeriods.includes(String(item.period ?? "").toUpperCase())
        ) as Record<string, unknown> | undefined;
        const metricValue = metric?.value ?? metric?.values ?? metric?.performance ?? metric?.result;
        const directValue = asNumberText(metricValue);
        if (directValue !== null) {
          const alreadyPercent = typeof metricValue === "string" && metricValue.includes("%");
          return alreadyPercent ? directValue : String(Number(directValue) * 100);
        }
        const characteristicKeys = [
          `PERFORMANCE_${period}`, `PERF_${period}`, period,
          ...acceptedPeriods.map(alias => `PERFORMANCE_${alias}`)
        ];
        for (const key of characteristicKeys) {
          const parsed = asNumberText(data[key]);
          if (parsed !== null) return String(Number(parsed) * 100);
        }
        return null;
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

    // ProductAPI can return only one batch. The official HTML finder exposes
    // the total and its 50-row pages; crawl them to recover missing ISINs.
    const apiUniqueProducts = [...new Map(mapped.map(product => [product.isin, product])).values()];
    const htmlHeaders = {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
      "User-Agent": "Mozilla/5.0 (compatible; InvestPilot/0.11.1; +catalogue source attribution)",
      Referer: AMUNDI_SOURCE,
      "Cache-Control": "no-cache"
    };
    let officialSourceTotal: number | null = null;
    let htmlPagesFetched = 0;
    let failedHtmlPages = 0;
    let paginationTruncated = false;
    const htmlProducts: Array<(typeof mapped)[number]> = [];
    try {
      const firstHtmlResponse = await fetch(AMUNDI_SOURCE, { headers: htmlHeaders });
      if (firstHtmlResponse.ok) {
        const firstHtml = await firstHtmlResponse.text();
        officialSourceTotal = extractAmundiTotal(firstHtml);
        const pageUrls = buildAmundiPageUrls(AMUNDI_SOURCE, officialSourceTotal, 50);
        const pageResults = await Promise.all(pageUrls.map(async pageUrl => {
          try {
            const pageResponse = await fetch(pageUrl, { headers: htmlHeaders });
            return pageResponse.ok
              ? { html: await pageResponse.text(), failed: false }
              : { html: "", failed: true };
          } catch {
            return { html: "", failed: true };
          }
        }));
        const htmlDocuments = [firstHtml];
        const seenBodies = new Set([firstHtml]);
        for (const result of pageResults) {
          if (result.failed || !result.html) {
            failedHtmlPages += 1;
            continue;
          }
          if (seenBodies.has(result.html)) {
            failedHtmlPages += 1;
            continue;
          }
          seenBodies.add(result.html);
          htmlDocuments.push(result.html);
        }
        htmlPagesFetched = htmlDocuments.length;
        paginationTruncated = officialSourceTotal === null
          || htmlPagesFetched !== Math.ceil(officialSourceTotal / 50)
          || failedHtmlPages > 0;
        const htmlRows = htmlDocuments.flatMap(html => parseAmundiRows(html, AMUNDI_SOURCE));
        for (const row of htmlRows) {
          htmlProducts.push({
            issuer: "Amundi", ticker: row.ticker, wkn: row.wkn, name: row.name,
            isin: row.isin, currency: row.currency, ongoingCharges: row.ongoingCharges,
            exchangePlace: exchangeBySuffix[row.ticker.trim().split(/\s+/).pop()?.toUpperCase() ?? ""] ?? "Non identifiée",
            listings: [{
              ticker: row.ticker,
              exchangePlace: exchangeBySuffix[row.ticker.trim().split(/\s+/).pop()?.toUpperCase() ?? ""] ?? "Non identifiée",
              countryCodes: ["FRA"]
            }],
            declaredListingPlaces: [],
            listingPlaceMismatch: false,
            assetsUnderManagement: row.assetsUnderManagement, sfdr: row.sfdr,
            exposure: row.exposure, nav: row.nav, navDate: row.navDate,
            performanceYtd: row.performanceYtd, performance1y: row.performance1y,
            performance3y: null, performance5y: null, performance10y: null,
            srri: null,
            riskIndicator: getVerifiedEtfRiskIndicator(riskRegistry, row.isin),
            sourceUrl: AMUNDI_SOURCE,
            sourceType: "amundi" as const
          });
        }
      } else {
        failedHtmlPages += 1;
        paginationTruncated = true;
      }
    } catch {
      failedHtmlPages += 1;
      paginationTruncated = true;
    }

    // ProductAPI fields take precedence; HTML fills missing products and dated NAVs.
    const mergedByIsin = new Map(apiUniqueProducts.map(product => [product.isin, product]));
    for (const htmlProduct of htmlProducts) {
      const current = mergedByIsin.get(htmlProduct.isin);
      if (!current) {
        mergedByIsin.set(htmlProduct.isin, htmlProduct);
        continue;
      }
      mergedByIsin.set(htmlProduct.isin, {
        ...htmlProduct, ...current,
        listings: [...new Map([...(current.listings ?? []), ...(htmlProduct.listings ?? [])].map(listing => [listing.ticker, listing])).values()],
        nav: current.nav ?? htmlProduct.nav,
        navDate: current.navDate ?? htmlProduct.navDate,
        performanceYtd: current.performanceYtd ?? htmlProduct.performanceYtd,
        performance1y: current.performance1y ?? htmlProduct.performance1y
      });
    }
    const uniqueProducts = [...mergedByIsin.values()];
    const missingIsinCount = visibleProducts.filter(product => {
      const isin = asText(product.characteristics?.ISIN).toUpperCase();
      return !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin);
    }).length;
    const duplicateIsinCount = mapped.length - apiUniqueProducts.length;
    const missingNameCount = visibleProducts.filter(product => !asText(product.characteristics?.SHARE_MARKETING_NAME)).length;
    const htmlUniqueIsinCount = countUniqueAmundiProducts(htmlProducts);
    const complete = officialSourceTotal !== null
      && htmlUniqueIsinCount === officialSourceTotal
      && uniqueProducts.length === officialSourceTotal
      && !paginationTruncated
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
      // Une réponse partielle reste affichable avec un avertissement : ne pas masquer
      // tous les ETF valides simplement parce que le contrôle d’exhaustivité échoue.
      status: uniqueProducts.length > 0 ? "ok" : "unparsed_source",
      source: AMUNDI_SOURCE,
      apiSource: apiUrl,
      retrievedAt,
      sourceTotal: officialSourceTotal,
      productCount: uniqueProducts.length,
      listingCount: Math.max(uniqueProducts.reduce((total, product) => total + (product.listings?.length ?? 0), 0), htmlProducts.length),
      returnedCount: filtered.length,
      pageCount: htmlPagesFetched,
      failedPageCount: failedHtmlPages,
      paginationTruncated,
      completeness: complete ? "complete" : "partial",
      audit: {
        publicFinderReference: { productCount: officialSourceTotal, checkedAt: retrievedAt, difference: officialSourceTotal === null ? null : uniqueProducts.length - officialSourceTotal, status: officialSourceTotal !== null && uniqueProducts.length === officialSourceTotal ? "count_matches" : "count_mismatch" },
        apiProductRecords: allProducts.length,
        htmlProductRecords: htmlProducts.length,
        htmlUniqueIsinCount,
        htmlPagesFetched,
        failedHtmlPages,
        paginationTruncated,
        activeProductRecords: activeProducts.length,
        excludedByFranceRetailVisibility: activeProducts.length - franceRetailVisibleProducts.length,
        excludedNonEtfProducts: franceRetailVisibleProducts.length - visibleProducts.length,
        excludedNonEtfProductsSummary: franceRetailVisibleProducts.filter(product =>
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
        completenessRule: "Catalogue ETF complet si tous les produits actifs visibles pour France/RETAIL, hors produits explicitement classés ETP, ont un ISIN valide et qu'aucun ISIN n'est dupliqué. Les ETC restent inclus lorsqu'ils figurent dans le finder public."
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

async function getAssuranceVieContracts(): Promise<Response> {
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
    const euroBySlug = new Map(euroRows.filter(row => row.slug && assuranceVieType(row.type ?? "")).map(row => [row.slug, row] as const));
    const insuranceRegistry = insuranceRiskRegistry.contracts as Record<string, unknown>;
    const contracts = feeRows.filter(row => row.slug && assuranceVieType(row.type ?? "")).map(row => {
      const euro = euroBySlug.get(row.slug) ?? {};
      return {
        slug: row.slug,
        name: row.contrat || euro.contrat || row.slug,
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
        feeCheckedAt: row.date_releve || null,
        rateCheckedAt: euro.date_releve || null,
        contractSourceUrl: row.url_source_principale || null,
        rateSourceUrl: euro.url_source_principale || null,
        detailUrl: row.url_fiche_savoirplacer || euro.url_fiche_savoirplacer || null,
        riskSupports: (() => {
          const raw = insuranceRegistry[row.slug];
          if (!Array.isArray(raw)) return [];
          return raw.flatMap((entry): Array<{ isin: string; name: string; riskIndicator: ReturnType<typeof getVerifiedEtfRiskIndicator> }> => {
            if (!entry || typeof entry !== "object") return [];
            const support = entry as Record<string, unknown>;
            if (typeof support.isin !== "string" || !/^[A-Z]{2}[A-Z0-9]{10}$/.test(support.isin) || typeof support.name !== "string" || !support.name.trim()) return [];
            return [{ isin: support.isin, name: support.name, riskIndicator: getVerifiedEtfRiskIndicator({ [support.isin]: support }, support.isin) }];
          });
        })()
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
      methodology: "Comparaison descriptive, sans note ni classement. Frais et taux proviennent de deux fichiers distincts et sont rapprochés par slug. Les cases vides restent nulles et ne sont jamais transformées en zéro.",
      rateDefinition: "Taux du fonds euros nets des frais de gestion du contrat et bruts des prélèvements sociaux ; bonus conditionnels non inclus.",
      contractCount: contracts.length,
      contracts
    }, 200, { "Cache-Control": "public, max-age=300, s-maxage=900" });
  } catch (error) {
    return json({
      status: "source_unavailable",
      retrievedAt,
      message: error instanceof Error ? error.message : "Erreur de lecture des jeux de données assurance-vie."
    }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "GET") return json({ status: "method_not_allowed" }, 405, { Allow: "GET" });
      if (url.pathname === "/api/health") {
        return json({ status: "ok", service: "investpilot-api", version: "0.11.1", timestamp: new Date().toISOString() });
      }
      if (url.pathname === "/api/catalog/amundi") return getAmundiCatalog(request);
      if (url.pathname === "/api/catalog/amundi-pea") return getAmundiPea({ request });
      if (url.pathname === "/api/catalog/amundi-av") return getAmundiAv({ request });
      if (url.pathname === "/api/catalog/bnp-paribas") return getBnpParibas({ request });
      if (url.pathname === "/api/catalog/ishares") return getIshares({ request });
      if (url.pathname === "/api/catalog/xtrackers") return getXtrackers({ request });
      if (url.pathname === "/api/market/fx") return getEcbFx();
      if (url.pathname === "/api/assurance-vie/contracts") return getAssuranceVieContracts();
      if (url.pathname === "/api/market/euronext") return getEuronextTrades(request);
      return json({ status: "not_found", path: url.pathname }, 404);
    }
    return env.ASSETS.fetch(request);
  }
};
