import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

afterEach(() => vi.unstubAllGlobals());

describe("Amundi PER CA incomplete-history fallback", () => {
  it("retries CA ELS when Amundi has the exact ISIN but no usable NAV history", async () => {
    const isin = "FR0014001B81";
    const today = new Date().toISOString().slice(0, 10);
    const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input, init });
      if (calls.length === 1) {
        return new Response(JSON.stringify([{
          isin,
          label: "AMUNDI ACTIONS INTERNATIONALES ESR - PER CA (C)"
          // Amundi portal knows the share identity but omits shareCode/navHistory.
        }]), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify([{
        isin,
        label: "AMUNDI ACTIONS INTERNATIONALES ESR - PER CA (C)",
        shareCode: "ca-per-share-code",
        navHistory: [{ date: today, value: 101.25, currency: { iso3Code: "EUR" } }]
      }]), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: "ok",
      isin,
      shareClass: "PER CA",
      shareCode: "ca-per-share-code",
      latestNav: 101.25,
      latestNavDate: today,
      source: { portal: "ca-els.com" }
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(calls[1].init?.headers).get("origin")).toBe("https://www.ca-els.com");
    expect(new Headers(calls[1].init?.headers).get("referer")).toBe("https://www.ca-els.com/epargnant/product/view/" + isin);
  });
});
 
describe("FCPE identity matching against the official Amundi label", () => {
  it("accepts harmless spacing differences around the share-class hyphen", async () => {
    const isin = "FR0014001D63";
    const today = new Date().toISOString().slice(0, 10);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{
      isin,
      label: "AMUNDI LABEL MODERATO ESR- PER CA (C)",
      shareCode: "moderato-per-ca",
      navHistory: [{ date: today, value: 104.5, currency: { iso3Code: "EUR" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: "ok", isin, shareClass: "PER CA", shareCode: "moderato-per-ca" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses the current official Amundi label for the same verified ISIN", async () => {
    const isin = "QS0009130087";
    const today = new Date().toISOString().slice(0, 10);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{
      isin,
      label: "AMUNDI IMPACT OBLIG VERTES ESR - F (C)",
      shareCode: "impact-oblig-vertes-f",
      navHistory: [{ date: today, value: 99.75, currency: { iso3Code: "EUR" } }]
    }]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: "ok", isin, label: "AMUNDI IMPACT OBLIG VERTES ESR - F (C)" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
 
describe("FCPE fallback source diagnostics", () => {
  it("reports CA ELS as the source when it returns the exact share identity without a usable history", async () => {
    const isin = "FR0014001A74";
    const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input, init });
      return new Response(JSON.stringify([{
        isin,
        label: "AMUNDI LABEL EQUILIBRE SOLIDAIRE ESR - PER CA (C)"
      }]), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const response = await worker.fetch(
      new Request("https://investpilot.test/api/fcpe/history?isin=" + isin),
      { ASSETS: { fetch: async request => new Response(request.url) } }
    );
    const body = await response.json() as any;
    expect(response.status).toBe(404);
    expect(body).toMatchObject({
      status: "history_unavailable",
      isin,
      sourcePortal: "ca-els.com",
      shareCodeAvailable: false,
      navHistoryCount: 0
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(calls[1].init?.headers).get("referer")).toBe("https://www.ca-els.com/epargnant/product/view/" + isin);
  });
});

