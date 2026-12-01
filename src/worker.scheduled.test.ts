import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const euroCsvUrl = "https://www.data.gouv.fr/api/1/datasets/r/d6c8853b-b38e-4aa3-a119-4cb7935429a6";
const amundiApiUrl = "https://www.amundietf.fr/mapi/ProductAPI/getProductsData";

function cataloguePayload() {
  const products = Array.from({ length: 501 }, (_, index) => {
    const isin = index === 0 ? "LU1681043599"
      : index === 1 ? "IE00B4L5Y983"
      : "FR" + String(index).padStart(10, "0");
    const ticker = index === 0 ? "CW8 FP" : index === 1 ? "IWDA NA" : "ETF" + index + " FP";
    const place = ticker.endsWith(" NA") ? "Euronext Amsterdam" : "Euronext Paris";
    return {
      productType: "PRODUCT",
      characteristics: {
        ISIN: isin,
        SHARE_MARKETING_NAME: "ETF test " + index,
        CURRENCY: "EUR",
        MAIN_LISTINGS: { FRA: ticker },
        LISTING_PLACES: [place]
      },
      metrics: []
    };
  });
  return { products };
}

afterEach(() => vi.unstubAllGlobals());

describe("scheduled ETF history refresh", () => {
  it("refreshes ETF history even when the annual euro-rate source is unavailable", async () => {
    const requestedYahooSymbols: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === euroCsvUrl) return new Response("temporarily unavailable", { status: 503 });
      if (url === amundiApiUrl) {
        return new Response(JSON.stringify(cataloguePayload()), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (url.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
        const symbol = new URL(url).pathname.split("/").pop() ?? "";
        requestedYahooSymbols.push(symbol);
        const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        return new Response(JSON.stringify({
          chart: { result: [{
            meta: { symbol, currency: "EUR", exchangeName: "PAR" },
            timestamp: [Date.parse(date + "T12:00:00Z") / 1000],
            indicators: {
              quote: [{ open: [99], high: [101], low: [98], close: [100], volume: [1000] }],
              adjclose: [{ adjclose: [100] }]
            }
          }] }
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error("Unexpected upstream request: " + url);
    }));

    const storedListings = [{
      isin: "LU1681043599", ticker: "CW8 FP", yahooSymbol: "CW8.PA",
      refreshKey: "LU1681043599|CW8.PA"
    }];
    const db = {
      prepare(sql: string) {
        const all = async () => {
          if (sql.includes("SELECT last_key AS lastKey")) return { results: [{ lastKey: "" }] };
          if (sql.includes("SELECT isin, ticker, yahoo_symbol AS yahooSymbol")) return { results: storedListings };
          return { results: [] };
        };
        return { all, bind(..._values: unknown[]) { return { all }; } };
      },
      batch: async (_statements: unknown[]) => []
    };

    const pending: Promise<unknown>[] = [];
    await worker.scheduled(
      { cron: "15 6 * * *" } as any,
      { HISTORY_DB: db } as any,
      { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } } as any
    );
    await Promise.all(pending);

    expect(requestedYahooSymbols).toEqual(["CW8.PA"]);
  });

  it("preserves the archived adjusted basis when scheduled Yahoo data falls back to raw closes", async () => {
    const requestedYahooSymbols: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === euroCsvUrl) return new Response("temporarily unavailable", { status: 503 });
      if (url === amundiApiUrl) {
        return new Response(JSON.stringify(cataloguePayload()), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (url.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
        const symbol = new URL(url).pathname.split("/").pop() ?? "";
        requestedYahooSymbols.push(symbol);
        const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        return new Response(JSON.stringify({
          chart: { result: [{
            meta: { symbol, currency: "EUR", exchangeName: "PAR" },
            timestamp: [Date.parse(date + "T12:00:00Z") / 1000],
            indicators: {
              quote: [{ open: [99], high: [101], low: [98], close: [100], volume: [1000] }],
              adjclose: [{ adjclose: [null] }]
            }
          }] }
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error("Unexpected upstream request: " + url);
    }));

    const storedListings = [{
      isin: "LU1681043599", ticker: "CW8 FP", yahooSymbol: "CW8.PA",
      refreshKey: "LU1681043599|CW8.PA"
    }];
    const statements: string[] = [];
    const batches: number[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        const all = async () => {
          if (sql.includes("SELECT last_key AS lastKey")) return { results: [{ lastKey: "" }] };
          if (sql.includes("SELECT isin, ticker, yahoo_symbol AS yahooSymbol")) return { results: storedListings };
          if (sql.includes("SELECT DISTINCT price_basis AS priceBasis")) return { results: [{ priceBasis: "adjusted_close" }] };
          return { results: [] };
        };
        return { all, bind(..._values: unknown[]) { return { all }; } };
      },
      batch: async (items: unknown[]) => { batches.push(items.length); return []; }
    };

    const pending: Promise<unknown>[] = [];
    await worker.scheduled(
      { cron: "15 6 * * *" } as any,
      { HISTORY_DB: db } as any,
      { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } } as any
    );
    await Promise.all(pending);

    expect(requestedYahooSymbols).toEqual(["CW8.PA"]);
    expect(batches).toEqual([]);
    expect(statements.some(sql => sql.startsWith("INSERT INTO etf_market_history"))).toBe(false);
    expect(statements.some(sql => sql.includes("UPDATE etf_market_history_refresh_state"))).toBe(true);
  });

  it("preserves a raw archive when scheduled Yahoo data switches back to adjusted closes", async () => {
    const requestedYahooSymbols: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === euroCsvUrl) return new Response("temporarily unavailable", { status: 503 });
      if (url === amundiApiUrl) {
        return new Response(JSON.stringify(cataloguePayload()), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (url.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
        const symbol = new URL(url).pathname.split("/").pop() ?? "";
        requestedYahooSymbols.push(symbol);
        const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        return new Response(JSON.stringify({
          chart: { result: [{
            meta: { symbol, currency: "EUR", exchangeName: "PAR" },
            timestamp: [Date.parse(date + "T12:00:00Z") / 1000],
            indicators: {
              quote: [{ open: [99], high: [101], low: [98], close: [100], volume: [1000] }],
              adjclose: [{ adjclose: [99] }]
            }
          }] }
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error("Unexpected upstream request: " + url);
    }));

    const storedListings = [{
      isin: "LU1681043599", ticker: "CW8 FP", yahooSymbol: "CW8.PA",
      refreshKey: "LU1681043599|CW8.PA"
    }];
    const statements: string[] = [];
    const batches: number[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        const all = async () => {
          if (sql.includes("SELECT last_key AS lastKey")) return { results: [{ lastKey: "" }] };
          if (sql.includes("SELECT isin, ticker, yahoo_symbol AS yahooSymbol")) return { results: storedListings };
          if (sql.includes("SELECT DISTINCT price_basis AS priceBasis")) return { results: [{ priceBasis: "close" }] };
          return { results: [] };
        };
        return { all, bind(..._values: unknown[]) { return { all }; } };
      },
      batch: async (items: unknown[]) => { batches.push(items.length); return []; }
    };

    const pending: Promise<unknown>[] = [];
    await worker.scheduled(
      { cron: "15 6 * * *" } as any,
      { HISTORY_DB: db } as any,
      { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } } as any
    );
    await Promise.all(pending);

    expect(requestedYahooSymbols).toEqual(["CW8.PA"]);
    expect(batches).toEqual([]);
    expect(statements.some(sql => sql.startsWith("INSERT INTO etf_market_history"))).toBe(false);
    expect(statements.some(sql => sql.includes("UPDATE etf_market_history_refresh_state"))).toBe(true);
  });

  it("continues after one unsupported stored symbol and advances the cursor", async () => {
    const requestedYahooSymbols: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === euroCsvUrl) {
        return new Response("slug;contrat;type\nsample;Sample;assurance-vie", { status: 200 });
      }
      if (url === amundiApiUrl) {
        return new Response(JSON.stringify(cataloguePayload()), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (url.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
        const symbol = new URL(url).pathname.split("/").pop() ?? "";
        requestedYahooSymbols.push(symbol);
        return new Response(JSON.stringify({
          chart: {
            result: [{
              meta: { symbol, currency: "EUR", exchangeName: "AMS" },
              timestamp: [Date.parse("2026-11-27T12:00:00Z") / 1000],
              indicators: {
                quote: [{ open: [99], high: [101], low: [98], close: [100], volume: [1000] }],
                adjclose: [{ adjclose: [100] }]
              }
            }]
          }
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error("Unexpected upstream request: " + url);
    }));

    const statements: string[] = [];
    const batches: number[] = [];
    const storedListings = [
      { isin: "LU1681043599", ticker: "CW8 FP", yahooSymbol: "WRONG.PA", refreshKey: "LU1681043599|WRONG.PA" },
      { isin: "IE00B4L5Y983", ticker: "IWDA NA", yahooSymbol: "IWDA.AS", refreshKey: "IE00B4L5Y983|IWDA.AS" }
    ];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        const all = async () => {
          if (sql.includes("SELECT last_key AS lastKey")) return { results: [{ lastKey: "" }] };
          if (sql.includes("SELECT isin, ticker, yahoo_symbol AS yahooSymbol")) return { results: storedListings };
          return { results: [] };
        };
        return {
          all,
          bind(..._values: unknown[]) { return { all }; }
        };
      },
      batch: async (items: unknown[]) => { batches.push(items.length); return []; }
    };

    const pending: Promise<unknown>[] = [];
    await worker.scheduled(
      { cron: "15 6 * * *" } as any,
      { HISTORY_DB: db } as any,
      { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } } as any
    );
    await Promise.all(pending);

    expect(requestedYahooSymbols).toEqual(["IWDA.AS"]);
    expect(batches).toEqual([1]);
    expect(statements.some(sql => sql.includes("UPDATE etf_market_history_refresh_state"))).toBe(true);
    expect(statements.some(sql => sql.includes("etf_market_history.close_value IS NOT excluded.close_value"))).toBe(true);
  });
});
