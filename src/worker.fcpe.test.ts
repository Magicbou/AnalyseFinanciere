import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const isin = "QS0009046184";
const apiUrl = "https://funds.amundi-ee.com/product-services/fdr/share/v3/isin/" + isin;

afterEach(() => vi.unstubAllGlobals());

describe("Amundi FCPE history Worker endpoint", () => {
  it("returns the exact ISIN share history, sorted and with only identical duplicate rows removed", async () => {
    let postedBody: any;
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(apiUrl);
      expect(init?.method).toBe("POST");
      postedBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify([{
        isin,
        label: "AMUNDI ACTIONS FRANCE ESR - F (C)",
        shareCode: "2209",
        navHistory: [
          { date: today, value: 36.82, currency: { iso3Code: "EUR" } },
          { date: yesterday, value: 36.7, currency: { iso3Code: "EUR" } },
          { date: yesterday, value: 36.7, currency: { iso3Code: "EUR" } }
        ]
      }]), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: "ok",
      isin,
      label: "AMUNDI ACTIONS FRANCE ESR - F (C)",
      shareCode: "2209",
      currency: "EUR",
      latestNav: 36.82,
      latestNavDate: today,
      latestNavAgeDays: 0,
      freshness: "fresh",
      observationCount: 2,
      duplicateRowsRemoved: 1
    });
    expect(body.observations.map((item: any) => item.date)).toEqual([yesterday, today]);
    expect(postedBody.fields).toEqual(["label", "isin", "shareCode", "navHistory"]);
  });


  it("calculates 1-, 3- and 5-year performance from observed NAVs without interpolation", async () => {
    const end = new Date();
    const endDate = end.toISOString().slice(0, 10);
    const starts = [1, 3, 5].map(years => {
      const date = new Date(end);
      date.setUTCFullYear(date.getUTCFullYear() - years);
      return date.toISOString().slice(0, 10);
    });
    const dates = [...new Set([...starts, endDate])].sort();
    const navHistory = dates.map((date, index) => ({
      date, value: index === dates.length - 1 ? 120 : 100,
      currency: { iso3Code: "EUR" }
    }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{
      isin, label: "AMUNDI ACTIONS FRANCE ESR - F (C)", shareCode: "2209", navHistory
    }]), { status: 200, headers: { "Content-Type": "application/json" } })));
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body.performances.oneYear).toMatchObject({ cumulativePct: 20, annualizedPct: expect.any(Number) });
    expect(body.performances.threeYears).toMatchObject({ cumulativePct: 20, startDate: starts[1], endDate: endDate });
    expect(body.performances.fiveYears).toMatchObject({ cumulativePct: 20, startDate: starts[2], endDate: endDate });
  });

  it("rejects a source currency that conflicts with the verified FCPE reference", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{
      isin, label: "AMUNDI ACTIONS FRANCE ESR - F (C)", shareCode: "2209",
      navHistory: [{ date: "2026-11-26", value: 36.7, currency: { iso3Code: "GBP" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } })));
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(502);
    expect(body.status).toBe("ambiguous_history");
    expect(body.expectedCurrency).toBe("EUR");
    expect(body.currencies).toEqual(["GBP"]);
  });

  it("keeps an old history but explicitly marks its latest NAV as stale", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{
      isin,
      label: "AMUNDI ACTIONS FRANCE ESR - F (C)",
      shareCode: "2209",
      navHistory: [{ date: "2024-07-04", value: 31.25, currency: { iso3Code: "EUR" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } })));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: "ok",
      latestNavDate: "2024-07-04",
      freshness: "stale",
      latestNavAgeDays: expect.any(Number)
    });
    expect(body.latestNavAgeDays).toBeGreaterThan(30);
    expect(body.observations).toHaveLength(1);
  });

  it("rejects a future-dated latest NAV instead of marking it fresh", async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{
      isin,
      label: "AMUNDI ACTIONS FRANCE ESR - F (C)",
      shareCode: "2209",
      navHistory: [{ date: tomorrow, value: 37, currency: { iso3Code: "EUR" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } })));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;

    expect(response.status).toBe(502);
    expect(body.status).toBe("invalid_history");
  });

  it("rejects a different share class even when Amundi returns a valid ISIN", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{
      isin,
      label: "AMUNDI ACTIONS FRANCE ESR - E (C)",
      shareCode: "wrong-class",
      navHistory: [{ date: "2026-11-27", value: 36.82, currency: { iso3Code: "EUR" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } })));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(409);
    expect(body.status).toBe("identity_mismatch");
  });

  it("retries PER CA through the CA ELS portal and still requires the exact ISIN", async () => {
    const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input, init });
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=FR0014001B81"),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(404);
    expect(body.status).toBe("history_unavailable");
    expect(body.isin).toBe("FR0014001B81");
    expect(body.reason).toContain("CA ELS");
    expect(calls).toHaveLength(2);
    expect(new Headers(calls[1].init?.headers).get("origin")).toBe("https://www.ca-els.com");
    expect(new Headers(calls[1].init?.headers).get("referer")).toBe("https://www.ca-els.com/epargnant/product/view/FR0014001B81");
  });

  it("accepts a PER CA share only when the CA ELS portal returns the exact ISIN and category", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{
        isin: "FR0014001B81",
        label: "AMUNDI ACTIONS INTERNATIONALES ESR - PER CA (C)",
        shareCode: "per-ca-code",
        navHistory: [{ date: today, value: 101.25, currency: { iso3Code: "EUR" } }]
      }]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=FR0014001B81"),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: "ok",
      isin: "FR0014001B81",
      shareClass: "PER CA",
      shareCode: "per-ca-code",
      source: { portal: "ca-els.com" }
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects malformed ISINs before calling Amundi", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=not-an-isin"),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
