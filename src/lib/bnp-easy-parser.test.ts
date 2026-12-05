import { describe, expect, it } from "vitest";
import { parseBnpBloombergTicker, parseBnpEasyPublicSelection } from "./bnp-easy-parser";

const source = "https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/";
const html = `<section><h3>BNP Paribas Easy CAC40 ESG UCITS ETF</h3><a href="https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-cac-40-esg-ucits-etf-classique-d-fr0010150458/">Découvrir</a></section>
<section><h3>BNP Paribas Easy Euro Stoxx 50 UCITS ETF EUR C</h3><a href="https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-euro-stoxx-50-ucits-etf-eur-c-c-fr0012739431/">Découvrir</a></section>
<section><h3>Fonds sans ISIN</h3><a href="https://example.com/fund">Découvrir</a></section>`;

describe("BNP Paribas retail ETF selection parser", () => {
  it("extracts only fund selections with a valid ISIN in the official product URL", () => {
    expect(parseBnpEasyPublicSelection(html, source)).toEqual([
      { issuer:"BNP Paribas", name:"BNP Paribas Easy CAC40 ESG UCITS ETF", isin:"FR0010150458", sourceUrl:source, productUrl:"https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-cac-40-esg-ucits-etf-classique-d-fr0010150458/" },
      { issuer:"BNP Paribas", name:"BNP Paribas Easy Euro Stoxx 50 UCITS ETF EUR C", isin:"FR0012739431", sourceUrl:source, productUrl:"https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-euro-stoxx-50-ucits-etf-eur-c-c-fr0012739431/" }
    ]);
  });

  it("uses the product heading and never the section heading for the first ETF", () => {
    const page = `<h2>Découvrir nos ETF</h2>
      <h3>BNP Paribas Easy CAC40 ESG UCITS ETF</h3>
      <a href="https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-cac-40-esg-ucits-etf-classique-d-fr0010150458/">Découvrir</a>`;
    const [product] = parseBnpEasyPublicSelection(page, source);
    expect(product?.name).toBe("BNP Paribas Easy CAC40 ESG UCITS ETF");
  });

});


describe("BNP official Bloomberg ticker parser", () => {
  it("extracts a Bloomberg listing code only from a matching official product page", () => {
    const detail = `<html><body><h1>BNP PARIBAS EASY CAC 40 ESG UCITS ETF</h1><div>Code ISIN</div><div>FR0010150458</div><div>Code Bloomberg</div><div>E40 FP</div><div>Code Telekurs</div><div>2049831</div></body></html>`;
    expect(parseBnpBloombergTicker(detail, "FR0010150458")).toBe("E40 FP");
  });
  it("does not accept a ticker when the product page ISIN does not match", () => {
    expect(parseBnpBloombergTicker("<div>Code Bloomberg E40 FP</div>", "FR0010150458")).toBeNull();
  });
  it("does not infer a ticker when the official page does not publish one", () => {
    expect(parseBnpBloombergTicker("<div>Code ISIN FR0010150458</div><div>Code Telekurs 2049831</div>", "FR0010150458")).toBeNull();
  });
});
