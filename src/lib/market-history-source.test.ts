import { describe, expect, it } from "vitest";
import { hasCompleteVerifiedMarketListing, resolveVerifiedHistoryListing } from "./market-history-source";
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

  it("resolves an iShares listing from its own verified catalogue by exact ISIN", () => {
    const iSharesProduct = amundiProduct({
      issuer: "iShares", name: "iShares Core MSCI World UCITS ETF",
      isin: "IE00B4L5Y983", ticker: "IWDA NA", currency: "USD"
    });
    expect(resolveVerifiedHistoryListing(
      { isin: "IE00B4L5Y983" },
      [iSharesProduct]
    )).toEqual({ isin: "IE00B4L5Y983", ticker: "IWDA NA" });
  });

  it("uses an explicitly published listing when the primary ticker is absent", () => {
    expect(resolveVerifiedHistoryListing(
      { isin: "FR0010315770" },
      [amundiProduct({ ticker: "", listings: [{ ticker: "MWE FP", exchangePlace: "Euronext Paris", countryCodes: ["FR"] }] })]
    )).toEqual({ isin: "FR0010315770", ticker: "MWE FP" });
  });

  it("skips an exact-ISIN row without a ticker and uses the next verified exact match", () => {
    const noTicker = amundiProduct({ issuer: "Fortuneo", ticker: "" });
    expect(resolveVerifiedHistoryListing(
      { isin: "FR0010315770" },
      [noTicker, amundiProduct({ ticker: "MWE FP" })]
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


describe("BNP official market-history listing requirements", () => {
  const validListing = {
    ticker: "E40 FP",
    mic: "XPAR",
    currency: "EUR",
    verificationSource: "https://www.bnpparibas-am.com/fr-fr/fundsheet/equity/example"
  };

  it("accepts only a complete official ticker, MIC, currency and source tuple", async () => {
    const { hasCompleteVerifiedMarketListing } = await import("./market-history-source");
    expect(hasCompleteVerifiedMarketListing(validListing)).toBe(true);
  });

  it("rejects ticker-only BNP rows and incomplete market metadata", async () => {
    const { hasCompleteVerifiedMarketListing } = await import("./market-history-source");
    expect(hasCompleteVerifiedMarketListing({ ...validListing, mic: null })).toBe(false);
    expect(hasCompleteVerifiedMarketListing({ ...validListing, currency: "" })).toBe(false);
    expect(hasCompleteVerifiedMarketListing({ ...validListing, ticker: "" })).toBe(false);
    expect(hasCompleteVerifiedMarketListing({ ...validListing, mic: "FP" })).toBe(false);
  });

  it("rejects guessed or non-official metadata sources", async () => {
    const { hasCompleteVerifiedMarketListing } = await import("./market-history-source");
    expect(hasCompleteVerifiedMarketListing({ ...validListing, verificationSource: "https://example.com/fund" })).toBe(false);
    expect(hasCompleteVerifiedMarketListing({ ...validListing, verificationSource: "http://www.bnpparibas-am.com/fund" })).toBe(false);
  });
});
