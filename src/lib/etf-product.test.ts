import { describe, expect, it } from "vitest";
import { createEtfListing, groupEtfListings, isValidIsin, type EtfSourceEvidence } from "./etf-product";

const evidence: EtfSourceEvidence = {
  sourceUrl: "https://issuer.example/fund",
  retrievedAt: "2026-12-01T20:00:00Z",
  documentDate: "2026-11-30",
  evidenceType: "official_catalogue"
};

describe("canonical multi-issuer ETF model", () => {
  it("validates ISIN shape without inventing identities", () => {
    expect(isValidIsin("LU1135865084")).toBe(true);
    expect(isValidIsin("not-an-isin")).toBe(false);
    expect(isValidIsin(" lu1135865084 ")).toBe(true);
    expect(isValidIsin("LU1135865085")).toBe(false); // Correct shape, invalid ISO 6166 check digit.
  });

  it("keeps listings on different exchanges and currencies distinct for one ISIN", () => {
    const paris = createEtfListing({ ticker: "ABC", mic: "XPAR", exchangeName: "Euronext Paris", tradingCurrency: "EUR", sourceEvidence: evidence });
    const xetra = createEtfListing({ ticker: "ABC", mic: "XETR", exchangeName: "Xetra", tradingCurrency: "EUR", sourceEvidence: evidence });
    expect(paris).not.toBeNull();
    expect(xetra).not.toBeNull();
    const products = groupEtfListings([
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", shareCurrency: "USD", listing: paris!, identityEvidence: evidence },
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", shareCurrency: "USD", listing: xetra!, identityEvidence: evidence }
    ]);
    expect(products).toHaveLength(1);
    expect(products[0].listings).toHaveLength(2);
    expect(products[0].listings.map(item => item.mic)).toEqual(["XPAR", "XETR"]);
    expect(products[0].shareCurrency).toBe("USD");
  });

  it("does not collapse same ticker with different trading currencies", () => {
    const eur = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EUR", sourceEvidence: evidence });
    const usd = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "USD", sourceEvidence: evidence });
    expect(eur?.listingId).not.toBe(usd?.listingId);
  });

  it("rejects malformed MIC, currency, missing ticker and invalid ISIN rows", () => {
    expect(createEtfListing({ ticker: "ABC", mic: "PAR", tradingCurrency: "EUR", sourceEvidence: evidence })).toBeNull();
    expect(createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EURO", sourceEvidence: evidence })).toBeNull();
    expect(createEtfListing({ ticker: " ", sourceEvidence: evidence })).toBeNull();
    const listing = createEtfListing({ ticker: "ABC", sourceEvidence: evidence })!;
    expect(groupEtfListings([{ isin: "bad", issuer: "Amundi", name: "bad", listing, identityEvidence: evidence }])).toEqual([]);
  });

  it("quarantines conflicting issuer attribution for an existing ISIN", () => {
    const listing = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EUR", sourceEvidence: evidence })!;
    const products = groupEtfListings([
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", listing, identityEvidence: evidence },
      { isin: "LU1135865084", issuer: "HSBC", name: "Fund", listing, identityEvidence: evidence }
    ]);
    expect(products).toHaveLength(1);
    expect(products[0].issuer).toBe("Amundi");
  });
});
