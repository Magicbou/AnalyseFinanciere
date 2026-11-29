import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const isin = "IE00B4L5Y983";
const retrievedAt = new Date().toISOString();

function esmaRow(
  mic: string,
  status: string,
  statusLabel: string,
  terminationDate: string | null = null,
  recordIsin = isin
) {
  return {
    isin: recordIsin,
    mic,
    rca_mic: "XETA",
    status,
    status_label: statusLabel,
    gnr_full_name: "iShares Core MSCI World UCITS ETF",
    gnr_short_name: "ISHS III/SHS CL-ACC USD",
    gnr_cfi_code: "CEOGES",
    valid_from_date: "2026-01-01T00:00:00Z",
    mrkt_trdng_start_date: "2020-01-01T00:00:00Z",
    mrkt_trdng_trmination_date: terminationDate,
    latest_received_flag: "1",
    publication_date: retrievedAt
  };
}

function stubEsma(docs: unknown[], status = 200) {
  const upstream = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://registers.esma.europa.eu/solr/esma_registers_firds/select");
    expect(url.searchParams.get("q")).toBe(`isin:${isin} AND latest_received_flag:1`);
    expect(url.searchParams.get("wt")).toBe("json");
    expect(url.searchParams.get("fl")).toContain("mic");
    return new Response(JSON.stringify({ response: { numFound: docs.length, docs } }), {
      status, headers: { "Content-Type": "application/json" }
    });
  });
  vi.stubGlobal("fetch", upstream);
  return upstream;
}

async function requestReference(value = isin) {
  return worker.fetch(
    new Request("https://investpilot.test/api/market/reference/esma?isin=" + encodeURIComponent(value)),
    { ASSETS: { fetch: async (request: Request) => new Response(request.url) } } as any
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("ESMA FIRDS listing reference", () => {
  it("returns latest MIC records and separates active, terminated and unknown states", async () => {
    const upstream = stubEsma([
      esmaRow("XETR", "UNCH", "Unchanged"),
      esmaRow("XAMS", "MODF", "Modified", "9999-12-31T23:59:59Z"),
      esmaRow("XLON", "TERM", "Terminated", "2020-12-31T22:59:59Z"),
      esmaRow("XPAR", "SUSP", "Suspended")
    ]);

    const response = await requestReference();
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body).toMatchObject({
      isin,
      referenceCount: 4,
      listingCount: 4,
      activeListingCount: 2,
      inactiveListingCount: 1,
      unknownStatusCount: 1
    });
    expect(body.listings.map((listing: any) => listing.mic)).toEqual(["XAMS", "XETR", "XLON", "XPAR"]);
    expect(body.listings.find((listing: any) => listing.mic === "XLON").state).toBe("inactive");
    expect(body.listings.find((listing: any) => listing.mic === "XPAR").state).toBe("unknown");
    expect(body.listings.every((listing: any) => !("ticker" in listing))).toBe(true);
    expect(body.listings.every((listing: any) => !("tradingCurrency" in listing))).toBe(true);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("does not certify a status that conflicts with a past termination date", async () => {
    stubEsma([esmaRow("XETR", "UNCH", "Unchanged", "2020-12-31T22:59:59Z")]);

    const response = await requestReference();
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.activeListingCount).toBe(0);
    expect(body.unknownStatusCount).toBe(1);
    expect(body.listings[0].state).toBe("unknown");
  });

  it("rejects malformed ISINs without calling ESMA", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const response = await requestReference("NOT-AN-ISIN");
    const body = await response.json() as any;

    expect(response.status).toBe(400);
    expect(body.status).toBe("invalid_request");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("returns not_found when ESMA has no record for the ISIN", async () => {
    stubEsma([]);

    const response = await requestReference();
    const body = await response.json() as any;

    expect(response.status).toBe(404);
    expect(body.status).toBe("not_found");
    expect(body.listings).toEqual([]);
  });

  it("does not return listings when the public ESMA source is unavailable", async () => {
    const upstream = vi.fn(async () => new Response("unavailable", { status: 503 }));
    vi.stubGlobal("fetch", upstream);

    const response = await requestReference();
    const body = await response.json() as any;

    expect(response.status).toBe(502);
    expect(body.status).toBe("source_unavailable");
    expect(body.listings).toBeUndefined();
  });

  it("rejects an ESMA record for a different ISIN", async () => {
    stubEsma([esmaRow("XETR", "UNCH", "Unchanged", null, "IE00B4L5Y984")]);

    const response = await requestReference();
    const body = await response.json() as any;

    expect(response.status).toBe(502);
    expect(body.status).toBe("invalid_reference_data");
  });
});
