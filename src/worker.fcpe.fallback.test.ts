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
