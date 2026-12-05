import { describe, expect, it, vi } from "vitest";
import { fetchEcbFxObservation } from "./ecb-fx";

describe("ECB FX observations", () => {
  const retrievedAt = "2026-12-05T12:00:00.000Z";

  it("parses a dated positive ECB reference rate", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      "TIME_PERIOD,OBS_VALUE\n2026-12-04,1.1642\n",
      { status: 200 }
    ));
    const result = await fetchEcbFxObservation("usd", retrievedAt, fetcher);
    expect(result).toEqual({
      currency: "USD",
      rate: 1.1642,
      observationDate: "2026-12-04",
      status: "ok"
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("withholds stale or future observations", async () => {
    const staleFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      "TIME_PERIOD,OBS_VALUE\n2026-11-20,1.1642\n",
      { status: 200 }
    ));
    const futureFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      "TIME_PERIOD,OBS_VALUE\n2026-12-06,1.1642\n",
      { status: 200 }
    ));
    expect((await fetchEcbFxObservation("USD", retrievedAt, staleFetcher)).status).toBe("stale");
    expect((await fetchEcbFxObservation("USD", retrievedAt, futureFetcher)).status).toBe("stale");
  });

  it("returns explicit unavailable status for HTTP errors and request timeouts", async () => {
    const failedFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 503 }));
    expect((await fetchEcbFxObservation("USD", retrievedAt, failedFetcher)).status).toBe("source_unavailable");

    const timeoutFetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    expect((await fetchEcbFxObservation("USD", retrievedAt, timeoutFetcher, 20)).status).toBe("source_unavailable");
  });

  it("rejects malformed rows, unrecognized CSV and invalid currencies without inventing a rate", async () => {
    const malformedFetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(
      "TIME_PERIOD,OBS_VALUE\nnot-a-date,not-a-rate\n",
      { status: 200 }
    ));
    const unknownFormatFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      "DATE,RATE\n2026-12-04,1.2\n",
      { status: 200 }
    ));
    expect((await fetchEcbFxObservation("USD", retrievedAt, malformedFetcher)).rate).toBeNull();
    expect((await fetchEcbFxObservation("USD", retrievedAt, malformedFetcher)).status).toBe("invalid_observation");
    expect((await fetchEcbFxObservation("USD", retrievedAt, unknownFormatFetcher)).status).toBe("unrecognized_format");
    expect(await fetchEcbFxObservation("US", retrievedAt)).toMatchObject({
      currency: "US", rate: null, status: "invalid_observation"
    });
  });
});
