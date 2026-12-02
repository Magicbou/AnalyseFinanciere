import { describe, expect, it } from "vitest";
import { parseBnpEasyPublicSelection } from "./bnp-easy-parser";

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
});
