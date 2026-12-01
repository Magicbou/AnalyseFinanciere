import { describe, expect, it } from "vitest";
import { createEtfListing, groupEtfListings, groupEtfListingsDetailed, isValidIsin, type EtfSourceEvidence } from "./etf-product";

const evidence: EtfSourceEvidence = {
  sourceUrl: "https://issuer.example/fund",
  retrievedAt: "2026-12-01T20:00:00Z",
  documentDate: "2026-11-30",
  evidenceType: "official_catalogue"
};
const secondEvidence: EtfSourceEvidence = {
  sourceUrl: "https://issuer.example/factsheet",
  retrievedAt: "2026-12-01T20:05:00Z",
  documentDate: "2026-11-29",
  evidenceType: "official_factsheet"
};

describe("canonical multi-issuer ETF model", () => {
  it("validates ISIN shape and ISO 6166 check digit", () => {
    expect(isValidIsin("LU1135865084")).toBe(true);
    expect(isValidIsin("not-an-isin")).toBe(false);
    expect(isValidIsin(" lu1135865084 ")).toBe(true);
    expect(isValidIsin("LU1135865085")).toBe(false);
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

  it("retains all distinct evidence for a repeated listing and product identity", () => {
    const listingOne = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EUR", sourceEvidence: evidence })!;
    const listingTwo = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EUR", sourceEvidence: secondEvidence })!;
    const result = groupEtfListingsDetailed([
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", listing: listingOne, identityEvidence: evidence },
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", listing: listingTwo, identityEvidence: secondEvidence }
    ]);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].identityEvidence).toHaveLength(2);
    expect(result.products[0].listings).toHaveLength(1);
    expect(result.products[0].listings[0].sourceEvidence).toHaveLength(2);
    expect(result.quarantinedRows).toHaveLength(0);
  });

  it("returns conflicting issuer attribution in an explicit quarantine", () => {
    const listing = createEtfListing({ ticker: "ABC", mic: "XPAR", tradingCurrency: "EUR", sourceEvidence: evidence })!;
    const result = groupEtfListingsDetailed([
      { isin: "LU1135865084", issuer: "Amundi", name: "Fund", listing, identityEvidence: evidence },
      { isin: "LU1135865084", issuer: "HSBC", name: "Fund", listing, identityEvidence: secondEvidence }
    ]);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].issuer).toBe("Amundi");
    expect(result.quarantinedRows).toHaveLength(1);
    expect(result.quarantinedRows[0].acceptedIssuer).toBe("Amundi");
    expect(result.quarantinedRows[0].row.issuer).toBe("HSBC");
  });
});
