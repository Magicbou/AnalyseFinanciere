import { describe, expect, it } from "vitest";
import worker from "./worker";

describe("Worker security response headers", () => {
  it("adds baseline security headers to static assets and HSTS on HTTPS", async () => {
    const response = await worker.fetch(new Request("https://investpilot.test/"), {
      ASSETS: {
        fetch: async () => new Response("<html>InvestPilot</html>", {
          headers: { "Content-Type": "text/html; charset=utf-8" }
        })
      }
    } as any);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("Permissions-Policy")).toContain("camera=()");
    expect(response.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
  });

  it("adds the same browser security headers to JSON API responses", async () => {
    const response = await worker.fetch(new Request("https://investpilot.test/api/health"), {
      ASSETS: { fetch: async () => new Response("asset") }
    } as any);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("Permissions-Policy")).toContain("geolocation=()");
  });
});
