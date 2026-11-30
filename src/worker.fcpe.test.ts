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

  it("reports unavailable history instead of substituting another FCPE", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", {
      status: 200, headers: { "Content-Type": "application/json" }
    })));

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=FR0014001B81"),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(404);
    expect(body.status).toBe("history_unavailable");
    expect(body.isin).toBe("FR0014001B81");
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
