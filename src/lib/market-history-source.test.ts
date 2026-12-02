import { describe, expect, it } from "vitest";
import { resolveVerifiedHistoryListing } from "./market-history-source";
import type { AmundiCatalogProduct } from "./catalog";

const amundiProduct = (overrides: Partial<AmundiCatalogProduct> = {}): AmundiCatalogProduct => ({
  issuer: "Amundi", name: "Amundi test ETF", isin: "FR0010315770",
  ticker: "MWE FP", wkn: "", currency: "EUR", ongoingCharges: null,
  assetsUnderManagement: null, sfdr: null, exposure: null, nav: null,
  navDate: null, performanceYtd: null, performance1y: null, sourceUrl: "https://www.amundietf.fr/",
  ...overrides
});

describe("resolveVerifiedHistoryListing", () => {
  it("resolves a Fortuneo-style row by exact ISIN against the verified Amundi catalogue", () => {
    expect(resolveVerifiedHistoryListing(
      { isin: "FR0010315770" },
      [amundiProduct()]
    )).toEqual({ isin: "FR0010315770", ticker: "MWE FP" });
  });

  it("uses an explicitly published listing when the primary ticker is absent", () => {
    expect(resolveVerifiedHistoryListing(
      { isin: "FR0010315770" },
      [amundiProduct({ ticker: "", listings: [{ ticker: "MWE FP", exchangePlace: "Euronext Paris", countryCodes: ["FR"] }] })]
    )).toEqual({ isin: "FR0010315770", ticker: "MWE FP" });
  });

  it("does not borrow a ticker from a different ISIN or trust the unverified row", () => {
    expect(resolveVerifiedHistoryListing(
      { isin: "LU0000000001" },
      [amundiProduct()]
    )).toBeNull();
  });

  it("rejects malformed ISINs", () => {
    expect(resolveVerifiedHistoryListing(
      { isin: "not-an-isin" },
      [amundiProduct()]
    )).toBeNull();
  });
});
