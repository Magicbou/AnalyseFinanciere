import { describe, expect, it } from "vitest";
import { parseFortuneoEtfPage } from "./fortuneo-parser";

const source = "https://www.fortuneo.fr/assurance-vie/etf";

describe("Fortuneo official ETF selection parser", () => {
  it("extracts the identity, manager, asset class, descriptive text and official factsheet link", () => {
    const html = `<table><tr><th>Libellé et code ISIN</th><th>Fournisseur</th><th>Classe d'actif</th><th>Documentation</th><th>Commentaire</th></tr>
      <tr><td>Amundi MSCI World II UCITS ETF DIST FR0010315770</td><td>Amundi</td><td>ACTIONS Monde</td><td><a href="https://funds.example/fiche">Fiche descriptive</a><a href="https://funds.example/dic">DIC</a></td><td>Cet ETF permet d’investir sur les marchés actions mondiaux.</td></tr></table>`;
    expect(parseFortuneoEtfPage(html, source)).toEqual([{
      issuer: "Fortuneo",
      name: "Amundi MSCI World II UCITS ETF DIST",
      isin: "FR0010315770",
      instrumentType: "ETF",
      provider: "Amundi",
      assetClass: "ACTIONS Monde",
      description: "Cet ETF permet d’investir sur les marchés actions mondiaux.",
      sourceUrl: source,
      productUrl: "https://funds.example/fiche"
    }]);
  });

  it("deduplicates ISINs and ignores rows without a valid ISIN", () => {
    const html = `<table>
      <tr><td>Produit sans ISIN</td><td>Amundi</td><td>Actions</td><td></td><td>Description</td></tr>
      <tr><td>ETF exemple FR0010315770</td><td>Amundi</td><td>ACTIONS Monde</td><td></td><td>Texte source</td></tr>
      <tr><td>ETF exemple bis FR0010315770</td><td>Autre</td><td>Actions</td><td></td><td>Autre texte</td></tr>
    </table>`;
    const products = parseFortuneoEtfPage(html, source);
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ isin: "FR0010315770", instrumentType: "ETF", provider: "Amundi" });
  });


  it("marks an explicitly named ETC as an ETP instead of calling it an ETF", () => {
    const html = `<table><tr><td>Xtrackers Physical Gold EUR Hedged ETC DE000A1EK0G3</td><td>DWS</td><td>Matière première</td><td></td><td>Exposition à l'or.</td></tr></table>`;
    expect(parseFortuneoEtfPage(html, source)[0]).toMatchObject({ isin: "DE000A1EK0G3", instrumentType: "ETP" });
  });

  it("returns an empty result for a changed page instead of inventing a catalogue", () => {
    expect(parseFortuneoEtfPage("<main>Page indisponible</main>", source)).toEqual([]);
  });
});
