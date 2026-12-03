import { describe, expect, it } from "vitest";
import { parseIsharesPublicProducts } from "./ishares-parser";

describe("iShares official JSON catalogue parser", () => {
  it("parses the current BlackRock EMEA screener contract", () => {
    const [product] = parseIsharesPublicProducts({
      "123456": {
        productType: "ISHARES_FUND_DATA",
        productView: ["etf"],
        isin: "IE00B86MWN23",
        fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
        localExchangeTicker: "MVEU",
        seriesBaseCurrency: "EUR",
        domicile: "Ireland",
        ter: { d: "0.25", r: 0.25 },
        productPageUrl: "/es/profesionales/productos/123456/example"
      },
      "123457": {
        productType: "ISHARES_FUND_DATA",
        productView: ["mutualfund"],
        isin: "LU0171306680",
        fundName: "BGF World Gold Fund"
      }
    }, source);
    expect(product).toMatchObject({
      isin: "IE00B86MWN23",
      ticker: "MVEU",
      baseCurrency: "EUR",
      productUrl: "https://www.blackrock.com/es/profesionales/productos/123456/example"
    });
    expect(parseIsharesPublicProducts({
      "123457": {
        productType: "ISHARES_FUND_DATA",
        productView: ["mutualfund"],
        isin: "LU0171306680",
        fundName: "BGF World Gold Fund"
      }
    }, source)).toEqual([]);
  });

  const source = "https://www.blackrock.com/varnish-api/product-data";

  it("extracts only official iShares ETF share classes and their published fields", () => {
    const payload = {
      "251381": {
        isin: "IE00B86MWN23",
        fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
        localExchangeTicker: "MVEU",
        seriesBaseCurrency: "Euro",
        domicile: "Irlande",
        ter: { d: "0,25", r: 0.25 },
        totalFundSizeInMillions: { d: "1 032,70", r: 1032.7 },
        totalFundSizeInMillionsAsOf: { d: "01-déc-2026", r: 20261201 },
        distributionFrequency: "Pas de distribution",
        productPageUrl: "/fr/particuliers/products/251381/ishares-msci-europe",
        productView: ["all", "ishares"]
      },
      "251382": {
        isin: "LU0171306680",
        fundName: "BGF World Gold Fund",
        productView: ["all", "mutualFunds"]
      },
      "251383": {
        isin: "IE00B4ND3602",
        fundName: "iShares Physical Gold ETC",
        productView: ["all", "ishares"]
      },
      "251384": {
        isin: "IE0000000000",
        fundName: "iShares Invalid UCITS ETF",
        productView: ["all", "ishares"]
      }
    };

    expect(parseIsharesPublicProducts(payload, source)).toEqual([{
      issuer: "iShares",
      name: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
      ticker: "MVEU",
      isin: "IE00B86MWN23",
      baseCurrency: "Euro",
      domicile: "Irlande",
      terPct: 0.25,
      assetsUnderManagement: "1 032,70 M",
      aumDate: "01-déc-2026",
      distributionType: "Pas de distribution",
      sourceUrl: source,
      productUrl: "https://www.blackrock.com/fr/particuliers/products/251381/ishares-msci-europe"
    }]);
  });

  it("does not expose a product URL from another locale or host", () => {
    const [polish] = parseIsharesPublicProducts({
      "251386": {
        isin: "IE00B86MWN23",
        fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
        productPageUrl: "/pl/inwestorzy-indywidualni/pl/produits/251386/example",
        productView: ["ishares"]
      }
    }, source);
    expect(polish.productUrl).toBeNull();

    const [foreignHost] = parseIsharesPublicProducts({
      "251387": {
        isin: "IE00B86MWN23",
        fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
        productPageUrl: "https://example.com/fr/particuliers/products/251387/example",
        productView: ["ishares"]
      }
    }, source);
    expect(foreignHost.productUrl).toBeNull();
  });

  it("deduplicates share classes by ISIN and safely rejects malformed payloads", () => {
    const product = {
      isin: "IE00B86MWN23",
      fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
      productView: ["all", "ishares"]
    };
    expect(parseIsharesPublicProducts({ a: product, b: product }, source)).toHaveLength(1);
    expect(parseIsharesPublicProducts(null, source)).toEqual([]);
    expect(parseIsharesPublicProducts({ products: "not-an-object-list" }, source)).toEqual([]);
  });

  it("does not invent optional data when the source omits it", () => {
    const [product] = parseIsharesPublicProducts({
      "251385": {
        isin: "IE00B86MWN23",
        fundName: "iShares Edge MSCI Europe Minimum Volatility UCITS ETF",
        productView: ["ishares"]
      }
    }, source);
    expect(product).toMatchObject({
      ticker: null,
      baseCurrency: null,
      domicile: null,
      terPct: null,
      assetsUnderManagement: null,
      aumDate: null,
      distributionType: null,
      productUrl: null
    });
  });
});
