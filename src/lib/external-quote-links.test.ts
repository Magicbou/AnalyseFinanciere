import { describe, expect, it } from "vitest";
import { buildFortuneoQuoteUrl } from "./external-quote-links";

describe("Fortuneo ETF quote links", () => {
  it("builds the verified Euronext Paris quote route from product identity", () => {
    expect(buildFortuneoQuoteUrl({
      name: "BNP PARIBAS EASY S&P 500 UCITS ETF - C EUR ACC",
      ticker: "ESE FP",
      isin: "FR0011550185",
      exchangePlace: "Euronext Paris"
    })).toBe("https://bourse.fortuneo.fr/trackers/cours-bnp-paribas-easy-s-p-500-ucits-etf-c-eur-acc-ESE-FR0011550185-23");
  });

  it("does not infer a Fortuneo market identifier for another exchange", () => {
    expect(buildFortuneoQuoteUrl({
      name: "Example UCITS ETF",
      ticker: "EXM NA",
      isin: "IE00B4L5Y983",
      exchangePlace: "Euronext Amsterdam"
    })).toBeNull();
  });

  it("rejects incomplete or invalid product identifiers", () => {
    expect(buildFortuneoQuoteUrl({
      name: "Example UCITS ETF",
      ticker: "EXM",
      isin: "INVALID",
      exchangePlace: "Euronext Paris"
    })).toBeNull();
  });
});
