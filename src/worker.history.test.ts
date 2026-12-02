import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const targetIsin = "LU1681043599";
const amundiUrl = "https://www.amundietf.fr/mapi/ProductAPI/getProductsData";

function amundiCatalogue(targetTicker = "CW8 FP") {
  return {
    products: Array.from({ length: 501 }, (_, index) => {
      const isTarget = index === 0;
      return {
        productType: "PRODUCT",
        characteristics: {
          ISIN: isTarget ? targetIsin : "FR" + String(index).padStart(10, "0"),
          SHARE_MARKETING_NAME: isTarget ? "Amundi MSCI World Swap UCITS ETF" : "ETF de test " + index,
          CURRENCY: "EUR",
          MAIN_LISTINGS: { FRA: isTarget ? targetTicker : "TEST" + index + " FP" },
          LISTING_PLACES: targetTicker.endsWith(" FP") ? ["Euronext Paris"] : []
        },
        metrics: []
      };
    })
  };
}

function mockSources(yahooPayload: unknown, targetTicker = "CW8 FP") {
  const upstream = vi.fn(async (input: RequestInfo | URL) => {
    const requestUrl = String(input);
    if (requestUrl.includes(amundiUrl)) {
      return new Response(JSON.stringify(amundiCatalogue(targetTicker)), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    if (requestUrl.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
      return new Response(JSON.stringify(yahooPayload), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error("Unexpected upstream request: " + requestUrl);
  });
  vi.stubGlobal("fetch", upstream);
  return upstream;
}

afterEach(() => vi.unstubAllGlobals());

describe("ETF historical prices from Yahoo Finance", () => {
  it("retrieves adjusted daily prices and calculates calendar-year returns", async () => {
    const currentYear = new Date().getUTCFullYear();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const previous = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const priorYearEnd = (currentYear - 1) + "-12-31";
    const yearBeforeEnd = (currentYear - 2) + "-12-31";
    const dates = [yearBeforeEnd, priorYearEnd, previous, yesterday];
    const payload = {
      chart: {
        error: null,
        result: [{
          meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
          timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
          indicators: {
            quote: [{
              open: [89, 99.1, 100.5, 100.5],
              high: [91, 101, 103, 103],
              low: [88, 98.5, 100, 100],
              close: [90, 100, 100.5, 102.34],
              volume: [900, 1200, 2000, 2400]
            }],
            adjclose: [{ adjclose: [90, 100, 100.5, 102.34] }]
          }
        }]
      }
    };
    const upstream = mockSources(payload);

    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=CW8%20FP"
    ), { ASSETS: { fetch: async request => new Response(request.url) } });
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.symbol).toBe("CW8.PA");
    expect(body.adjusted).toBe(true);
    expect(body.currency).toBe("EUR");
    expect(body.points).toHaveLength(4);
    expect(body.points[0].date).toBe(yearBeforeEnd);
    expect(body.points[3].close).toBe(102.34);
    expect(body.points[3].volume).toBe(2400);
    expect(body.annualReturns[0].year).toBe(currentYear - 1);
    expect(body.annualReturns[0].returnPct).toBeCloseTo((100 / 90 - 1) * 100, 8);
    expect(body.annualReturns[1].period).toBe("year_to_date");
    expect(body.annualReturns[1].returnPct).toBeCloseTo(2.34, 8);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(String(upstream.mock.calls[1][0])).toContain("includeAdjustedClose=true");
  });

  it("uses one consistent raw series when adjusted values are incomplete", async () => {
    const dates = [
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    ];
    const payload = {
      chart: { error: null, result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
        timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
        indicators: {
          quote: [{ open: [99, 100], high: [101, 102], low: [98, 99], close: [100, 101], volume: [1000, 1100] }],
          adjclose: [{ adjclose: [99, null] }]
        }
      }] }
    };
    mockSources(payload);
    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=CW8%20FP"
    ), { ASSETS: { fetch: async request => new Response(request.url) } });
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.adjusted).toBe(false);
    expect(body.adjustedFallbackReason).toBe("incomplete_adjusted_series");
    expect(body.points).toHaveLength(2);
    expect(body.points.map((point: any) => point.close)).toEqual([100, 101]);
    expect(body.methodology).toContain("aucun point ajusté et non ajusté n'est mélangé");
  });

  it("archives the verified daily price observations in D1", async () => {
    const currentYear = new Date().getUTCFullYear();
    const dates = [(currentYear - 1) + "-12-31", currentYear + "-01-02"];
    const payload = {
      chart: { error: null, result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
        timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
        indicators: {
          quote: [{ open: [99, 100], high: [101, 103], low: [98, 99], close: [100, 102], volume: [1000, 1200] }],
          adjclose: [{ adjclose: [100, 102] }]
        }
      }] }
    };
    mockSources(payload);
    const batches: number[] = [];
    const preparedSql: string[] = [];
    const selected = dates.map((date, index) => ({
      date, close: index ? 102 : 100, rawClose: index ? 102 : 100,
      open: index ? 100 : 99, high: index ? 103 : 101, low: index ? 99 : 98, volume: index ? 1200 : 1000
    }));
    const db = {
      prepare: (sql: string) => {
        preparedSql.push(sql);
        return {
          bind: (..._values: unknown[]) => ({
            all: async () => ({ results: sql.includes("SELECT observation_date") ? selected : [] })
          })
        };
      },
      batch: async (statements: unknown[]) => { batches.push(statements.length); return []; }
    };
    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=CW8%20FP"
    ), { ASSETS: { fetch: async request => new Response(request.url) }, HISTORY_DB: db as any });
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body.storage.status).toBe("stored");
    expect(body.storage.storedCount).toBe(2);
    expect(body.points).toHaveLength(2);
    expect(batches).toEqual([2]);
    expect(preparedSql.some(sql => sql.includes("etf_market_history.close_value IS NOT excluded.close_value"))).toBe(true);
  });

  it("keeps the existing archive intact when Yahoo falls back from adjusted to raw closes", async () => {
    const dates = [
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    ];
    const payload = {
      chart: { error: null, result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
        timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
        indicators: {
          quote: [{ open: [99, 100], high: [101, 102], low: [98, 99], close: [100, 101], volume: [1000, 1100] }],
          adjclose: [{ adjclose: [99, null] }]
        }
      }] }
    };
    mockSources(payload);
    const insertBindings: unknown[][] = [];
    const batches: number[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            if (sql.startsWith("INSERT INTO etf_market_history")) insertBindings.push(values);
            return {
              all: async () => ({
                results: sql.includes("SELECT DISTINCT price_basis")
                  ? [{ priceBasis: "adjusted_close" }]
                  : []
              })
            };
          }
        };
      },
      batch: async (statements: unknown[]) => { batches.push(statements.length); return []; }
    };
    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=CW8%20FP"
    ), { ASSETS: { fetch: async request => new Response(request.url) }, HISTORY_DB: db as any });
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.adjusted).toBe(false);
    expect(body.points.map((point: any) => point.close)).toEqual([100, 101]);
    expect(body.storage.status).toBe("basis_mismatch");
    expect(body.storage.archivedBasis).toBe("adjusted_close");
    expect(body.storage.incomingBasis).toBe("close");
    expect(insertBindings).toHaveLength(0);
    expect(batches).toEqual([]);
  });

  it("does not replace a raw archive when Yahoo switches back to adjusted closes", async () => {
    const dates = [
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    ];
    const payload = {
      chart: { error: null, result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
        timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
        indicators: {
          quote: [{ open: [99, 100], high: [101, 102], low: [98, 99], close: [100, 101], volume: [1000, 1100] }],
          adjclose: [{ adjclose: [99, 100] }]
        }
      }] }
    };
    mockSources(payload);
    const insertBindings: unknown[][] = [];
    const batches: number[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            if (sql.startsWith("INSERT INTO etf_market_history")) insertBindings.push(values);
            return {
              all: async () => ({
                results: sql.includes("SELECT DISTINCT price_basis")
                  ? [{ priceBasis: "close" }]
                  : []
              })
            };
          }
        };
      },
      batch: async (statements: unknown[]) => { batches.push(statements.length); return []; }
    };
    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=CW8%20FP"
    ), { ASSETS: { fetch: async request => new Response(request.url) }, HISTORY_DB: db as any });
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.adjusted).toBe(true);
    expect(body.points.map((point: any) => point.close)).toEqual([99, 100]);
    expect(body.storage.status).toBe("basis_mismatch");
    expect(body.storage.archivedBasis).toBe("close");
    expect(body.storage.incomingBasis).toBe("adjusted_close");
    expect(insertBindings).toHaveLength(0);
    expect(batches).toEqual([]);
  });

  it("does not invent a Yahoo symbol when the Amundi ticker suffix is unknown", async () => {
    const upstream = mockSources({}, "UNKNOWN ZZ");
    const response = await worker.fetch(new Request(
      "https://investpilot.test/api/market/history?isin=LU1681043599&ticker=UNKNOWN%20ZZ"
    ), { ASSETS: { fetch: async request => new Response(request.url) } });
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body.status).toBe("unsupported_verified_listing");
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("requests adjusted closes in the scheduled Yahoo refresh before archiving", async () => {
    const dates = [
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    ];
    const yahooPayload = {
      chart: { error: null, result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol: "CW8.PA" },
        timestamp: dates.map(date => Date.parse(date + "T12:00:00Z") / 1000),
        indicators: {
          quote: [{ open: [99, 100], high: [101, 102], low: [98, 99], close: [100, 101], volume: [1000, 1100] }],
          adjclose: [{ adjclose: [99.5, 100.5] }]
        }
      }] }
    };
    const upstream = vi.fn(async (input: RequestInfo | URL) => {
      const requestUrl = String(input);
      if (requestUrl.includes(amundiUrl)) {
        return new Response(JSON.stringify(amundiCatalogue()), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (requestUrl.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
        return new Response(JSON.stringify(yahooPayload), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      return new Response("source unavailable", { status: 503 });
    });
    vi.stubGlobal("fetch", upstream);

    const insertBindings: unknown[][] = [];
    const batchSizes: number[] = [];
    const candidate = {
      isin: targetIsin, ticker: "CW8 FP", yahooSymbol: "CW8.PA",
      refreshKey: targetIsin + "|CW8.PA"
    };
    const db = {
      prepare(sql: string) {
        const statement: any = {
          bind(...values: unknown[]) {
            if (sql.startsWith("INSERT INTO etf_market_history")) insertBindings.push(values);
            return statement;
          },
          all: async () => {
            if (sql.includes("SELECT last_key AS lastKey")) return { results: [{ lastKey: "" }] };
            if (sql.includes("SELECT isin, ticker, yahoo_symbol AS yahooSymbol")) return { results: [candidate] };
            if (sql.includes("SELECT DISTINCT price_basis")) return { results: [] };
            return { results: [] };
          }
        };
        return statement;
      },
      batch: async (statements: unknown[]) => { batchSizes.push(statements.length); return []; }
    };

    let scheduledTask: Promise<unknown> | undefined;
    await worker.scheduled({}, { ASSETS: { fetch: async request => new Response(request.url) }, HISTORY_DB: db as any }, {
      waitUntil: promise => { scheduledTask = promise; }
    });
    await scheduledTask;

    const yahooRequest = upstream.mock.calls
      .map(call => String(call[0]))
      .find(url => url.includes("query1.finance.yahoo.com/v8/finance/chart/"));
    expect(yahooRequest).toContain("includeAdjustedClose=true");
    expect(insertBindings).toHaveLength(2);
    expect(insertBindings.map(values => values[12])).toEqual(["adjusted_close", "adjusted_close"]);
    expect(batchSizes).toEqual([2]);
  });
});
