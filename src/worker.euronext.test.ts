import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const isin = "LU1681043599";
const url = "https://marketdata.euronext.com/data-reporting-service/trades-file/download/ETFS_FUNDS/LAST_HOUR/PAR";

function csv(rows: string[]) {
  return [
    "MifidInstrumentID,MifidInstrumentIdType,MifidPrice,MifidCurrency,TradingDateTime,PublicationDateTime,MifidQuantity",
    ...rows
  ].join("\n");
}

async function request(isins = isin) {
  return worker.fetch(new Request(
    "https://investpilot.test/api/market/euronext?isins=" + encodeURIComponent(isins)
  ), { ASSETS: { fetch: async request => new Response(request.url) } } as any);
}

afterEach(() => vi.unstubAllGlobals());

describe("Euronext delayed ETF trades", () => {
  it("returns the latest valid Paris trade for each requested ISIN", async () => {
    const body = csv([
      `${isin},ISIN,100.10,EUR,2026-11-29T10:00:00Z,2026-11-29T10:15:00Z,12`,
      `${isin},ISIN,101.25,EUR,2026-11-29T10:30:00Z,2026-11-29T10:45:00Z,8`,
      `IE00B4L5Y983,ISIN,50.00,EUR,2026-11-29T10:40:00Z,2026-11-29T10:55:00Z,4`,
      `${isin},BIC,999.00,USD,2026-11-29T10:50:00Z,2026-11-29T11:05:00Z,1`,
      `${isin},ISIN,not-a-price,EUR,2026-11-29T10:55:00Z,2026-11-29T11:10:00Z,1`
    ]);
    const upstream = vi.fn(async () => new Response(body, {
      status: 200, headers: { "Content-Type": "text/csv" }
    }));
    vi.stubGlobal("fetch", upstream);

    const response = await request();
    const data = await response.json() as any;

    expect(response.status).toBe(200);
    expect(data.status).toBe("ok");
    expect(data.market).toBe("PAR");
    expect(data.results).toHaveLength(1);
    expect(data.results[0]).toMatchObject({
      isin, status: "trade_found", price: "101.25", currency: "EUR",
      tradeTime: "2026-11-29T10:30:00Z", publicationTime: "2026-11-29T10:45:00Z"
    });
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("reports no trade instead of inventing a price", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(csv([]), {
      status: 200, headers: { "Content-Type": "text/csv" }
    })));
    const response = await request();
    const data = await response.json() as any;
    expect(data.results[0]).toMatchObject({ isin, status: "no_trade_in_period", price: null });
  });

  it("rejects malformed requests and unexpected source formats", async () => {
    expect((await request("invalid")).status).toBe(400);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("wrong,headers", {
      status: 200, headers: { "Content-Type": "text/csv" }
    })));
    const response = await request();
    expect(response.status).toBe(502);
    expect((await response.json() as any).status).toBe("unrecognized_source_format");
  });

  it("fails closed when Euronext is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
    const response = await request();
    expect(response.status).toBe(502);
    expect((await response.json() as any).status).toBe("source_unavailable");
  });
});
