import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "./retry-fetch";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fetchWithRetry", () => {
  it("retries a transient 503 and returns the successful response", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("temporarily unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("<html>catalogue</html>", { status: 200 }));

    const response = await fetchWithRetry("https://issuer.example/catalogue", {}, {
      attempts: 2,
      timeoutMs: 1000,
      delaysMs: [0],
      sleep: async () => undefined
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("catalogue");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("does not retry a non-transient 404 response", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));

    const response = await fetchWithRetry("https://issuer.example/missing", {}, {
      attempts: 3,
      timeoutMs: 1000,
      delaysMs: [0],
      sleep: async () => undefined
    });

    expect(response.status).toBe(404);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("retries a transient network failure within the configured attempt limit", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("temporary network failure"))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const response = await fetchWithRetry("https://issuer.example/catalogue", {}, {
      attempts: 2,
      timeoutMs: 1000,
      delaysMs: [0],
      sleep: async () => undefined
    });

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
