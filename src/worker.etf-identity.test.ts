import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const targetIsin = "LU1681043599";

function amundiPayload() {
  const products = Array.from({ length: 501 }, (_, index) => {
    const isin = index === 0 ? targetIsin : "FR" + String(index).padStart(10, "0");
    const isTarget = index === 0;
    return {
      productType: "PRODUCT",
      characteristics: {
        ISIN: isin,
        SHARE_MARKETING_NAME: isTarget ? "Amundi MSCI World Swap UCITS ETF" : "ETF de test " + index,
        CURRENCY: "EUR",
        MAIN_LISTINGS: isTarget ? { FRA: "CW8 FP" } : { FRA: "TEST" + index + " FP" },
        LISTING_PLACES: ["Euronext Paris"]
      },
      metrics: []
    };
  });
  return { products };
}

function yahooPayload(symbol: string) {
  return {
    chart: {
      error: null,
      result: [{
        meta: { currency: "EUR", exchangeName: "PAR", symbol },
        timestamp: [Date.parse("2026-11-27T12:00:00Z") / 1000],
        indicators: {
          quote: [{ open: [99], high: [101], low: [98], close: [100], volume: [1000] }],
          adjclose: [{ adjclose: [100] }]
        }
      }]
    }
  };
}

function stubSources(yahooSymbol: string) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const requestUrl = String(input);
    if (requestUrl.includes("amundietf.fr/mapi/ProductAPI/getProductsData")) {
      return new Response(JSON.stringify(amundiPayload()), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    if (requestUrl.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
      return new Response(JSON.stringify(yahooPayload(yahooSymbol)), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error("Unexpected upstream request: " + requestUrl);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function requestHistory(ticker: string) {
  return worker.fetch(
    new Request("https://investpilot.test/api/market/history?isin=" + targetIsin + "&ticker=" + encodeURIComponent(ticker)),
    { ASSETS: { fetch: async (request: Request) => new Response(request.url) } } as any
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("ETF market-history instrument identity", () => {
  it("rejects an ISIN/ticker pair not published together by the issuer", async () => {
    const fetchMock = stubSources("CSH2.PA");
    const response = await requestHistory("CSH2 FP");
    const body = await response.json() as any;

    expect(response.status).toBe(409);
    expect(body.status).toBe("isin_ticker_mismatch");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("amundietf.fr");
  });

  it("rejects a Yahoo response whose symbol differs from the verified listing", async () => {
    const fetchMock = stubSources("CSH2.PA");
    const response = await requestHistory("CW8 FP");
    const body = await response.json() as any;

    expect(response.status).toBe(502);
    expect(body.status).toBe("yahoo_symbol_mismatch");
    expect(body.symbol).toBe("CW8.PA");
    expect(body.yahooReturnedSymbol).toBe("CSH2.PA");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns history only after issuer and Yahoo symbol checks both pass", async () => {
    stubSources("CW8.PA");
    const response = await requestHistory("CW8 FP");
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.verifiedListing).toMatchObject({
      isin: targetIsin,
      ticker: "CW8 FP",
      exchangePlace: "Euronext Paris",
      yahooSymbol: "CW8.PA"
    });
    expect(body.points).toHaveLength(1);
  });
});
