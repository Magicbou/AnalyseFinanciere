import { describe, expect, it } from "vitest";
import { parseXtrackersPublicProducts } from "./xtrackers-parser";

const source = "https://etf.deutsche-am.com/fr-fr/rechercher-des-produits/";
const html = `<table><tr><th>Action</th><th>Nom/ISIN</th><th>Classe d'actifs</th><th>TER</th><th>Devise</th><th>AUM</th><th>FX</th><th>Distribution</th><th>Lancement</th></tr>
<tr><td></td><td><a>Xtrackers MSCI World UCITS ETF 1C</a> IE00BJ0KDQ92 Core</td><td>Actions</td><td>0,12</td><td>USD</td><td>27,86 Mrd</td><td>Multiple</td><td>Capitalisation</td><td>22/07/2014</td></tr>
<tr><td></td><td>Produit sans ISIN</td><td>Actions</td><td>0,12</td><td>USD</td><td>—</td><td>USD</td><td>Capitalisation</td><td>01/01/2020</td></tr></table>`;

describe("Xtrackers public product parser", () => {
  it("extracts only rows with a valid ISIN and preserves source-published fields", () => {
    expect(parseXtrackersPublicProducts(html.replace("<a>Xtrackers MSCI World UCITS ETF 1C</a>", '<a href="/en-be/IE00BJ0KDQ92-msci-world-ucits-etf-1c/">Xtrackers MSCI World UCITS ETF 1C</a>'), source)).toEqual([{
      issuer: "Xtrackers",
      name: "Xtrackers MSCI World UCITS ETF 1C",
      isin: "IE00BJ0KDQ92",
      assetClass: "Actions",
      terPct: 0.12,
      shareCurrency: "USD",
      assetsUnderManagement: "27,86 Mrd",
      currencyExposure: "Multiple",
      distributionPolicy: "Capitalisation",
      launchDate: "22/07/2014",
      sourceUrl: source,
      productUrl: "https://etf.deutsche-am.com/en-be/IE00BJ0KDQ92-msci-world-ucits-etf-1c/"
    }]);
  });

  it("accepts the current official DWS Xtrackers host when the ISIN is in the path", () => {
    const currentHost = html.replace("<a>Xtrackers MSCI World UCITS ETF 1C</a>", '<a href="https://etf.dws.com/en/IE00BJ0KDQ92-msci-world-ucits-etf-1c/">Xtrackers MSCI World UCITS ETF 1C</a>');
    const [product] = parseXtrackersPublicProducts(currentHost, source);
    expect(product.productUrl).toBe("https://etf.dws.com/en/IE00BJ0KDQ92-msci-world-ucits-etf-1c/");
  });

  it("does not invent missing trading listings", () => {
    const [product] = parseXtrackersPublicProducts(html, source);
    expect(product).not.toHaveProperty("ticker");
    expect(product).not.toHaveProperty("mic");
    expect(product.productUrl).toBeNull();
  });

  it("rejects product links outside the official Xtrackers host", () => {
    const malicious = html.replace("<a>Xtrackers MSCI World UCITS ETF 1C</a>", '<a href="https://example.com/IE00BJ0KDQ92">Xtrackers MSCI World UCITS ETF 1C</a>');
    const [product] = parseXtrackersPublicProducts(malicious, source);
    expect(product.productUrl).toBeNull();
  });
});
