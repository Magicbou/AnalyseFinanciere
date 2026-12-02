import type { AmundiCatalogProduct } from "./catalog";

export type CertificationStatus = "certified" | "partial" | "unverified";
export type QualityBadge = {
  name: string;
  status: CertificationStatus;
  label: string;
  detail: string;
};
export type ProductQualityReport = {
  fiche: QualityBadge;
  nav: QualityBadge;
  srri: QualityBadge;
  performances: QualityBadge[];
  listings: QualityBadge;
  history: QualityBadge;
};

const OFFICIAL_AMUNDI_ORIGIN = "https://www.amundietf.fr";
const OFFICIAL_AMUNDI_PATH = "/fr/particuliers/produits-etf/recherche";

function isOfficialAmundiSource(sourceUrl: string): boolean {
  try {
    const url = new URL(sourceUrl);
    return url.origin === OFFICIAL_AMUNDI_ORIGIN
      && url.pathname.replace(/\/$/, "") === OFFICIAL_AMUNDI_PATH;
  } catch {
    return false;
  }
}

function hasValidIsinFormat(value: string): boolean {
  return /^[A-Z]{2}[A-Z0-9]{10}$/.test(value.trim().toUpperCase());
}

function hasValidFrenchDate(value: string | null): boolean {
  if (!value) return false;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

function hasFiniteNumericValue(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === "") return false;
  return Number.isFinite(Number(value.replace(",", ".")));
}

function badge(name: string, status: CertificationStatus, label: string, detail: string): QualityBadge {
  return { name, status, label, detail };
}

/**
 * Builds field-level quality states. A published issuer value is not confused
 * with a fully independently validated market series or performance method.
 */
export function getProductQualityReport(product: AmundiCatalogProduct): ProductQualityReport {
  const manual = product.sourceType === "manual";
  const officialSource = !manual && product.sourceType === "amundi" && isOfficialAmundiSource(product.sourceUrl);
  const validIdentity = hasValidIsinFormat(product.isin) && Boolean(product.name.trim());
  const fiche = officialSource && validIdentity
    ? badge(
        "Fiche", "certified", "Vérifiée",
        "Fiche issue de l'API officielle Amundi ; format ISIN conforme et nom présent. Cette validation porte sur l'identité de la fiche, pas sur les cotations ou historiques tiers."
      )
    : officialSource
      ? badge(
          "Fiche", "partial", "À compléter",
          "La source est Amundi, mais le nom ou le format de l'ISIN est absent ou invalide."
        )
      : badge(
          "Fiche", "unverified", "Non vérifiée",
          manual
            ? "Ajout manuel : la source et les justificatifs n'ont pas été contrôlés."
            : "La provenance officielle Amundi de cette fiche n'est pas démontrée."
        );

  const validNav = !manual
    && officialSource
    && hasFiniteNumericValue(product.nav)
    && Number(product.nav) > 0
    && hasValidFrenchDate(product.navDate);
  const nav = validNav
    ? badge(
        "VL Amundi", "certified", "Publiée",
        "Valeur liquidative numérique positive et date calendaire publiées par l'API officielle Amundi."
      )
    : badge(
        "VL Amundi", "unverified", "Non publiée",
        "Valeur ou date de VL absente, invalide, ou non issue de la source officielle Amundi."
      );

  const validSrri = !manual && officialSource && /^[1-7]$/.test(product.srri ?? "");
  const srri = validSrri
    ? badge("SRRI", "certified", "Publié", "Valeur SRRI comprise entre 1 et 7, publiée par l'API officielle Amundi.")
    : badge("SRRI", "unverified", "Non publié", "Aucune valeur SRRI officielle exploitable sur l'échelle de 1 à 7.");

  const performanceDefinitions = [
    { key: "performanceYtd", label: "YTD", period: "depuis le début de l'année" },
    { key: "performance1y", label: "1 an", period: "1 an" },
    { key: "performance3y", label: "3 ans", period: "3 ans" },
    { key: "performance5y", label: "5 ans", period: "5 ans" },
    { key: "performance10y", label: "10 ans", period: "10 ans" }
  ] as const;
  const performances = performanceDefinitions.map(({ key, label, period }) => {
    const published = !manual && officialSource && hasFiniteNumericValue(product[key]);
    return published
      ? badge(
          `Perf. ${label}`, "partial", "Publiée",
          `Valeur numérique de performance ${period} fournie par l'API officielle Amundi. Elle n'est pas recalculée ; la date de référence et la méthode ne sont pas validées indépendamment.`
        )
      : badge(
          `Perf. ${label}`, "unverified", "Non publiée",
          `Aucune valeur officielle exploitable n'est fournie pour l'horizon ${period}. Aucune estimation ni interpolation n'est réalisée.`
        );
  });

  const listings = product.listings ?? [];
  const unknownListings = listings.filter(listing => !listing.exchangePlace).length;
  const validListings = !manual && officialSource && listings.length > 0
    && unknownListings === 0 && !product.listingPlaceMismatch;
  const listingBadge = validListings
    ? badge(
        "Cotations", "partial", "MIC à confirmer",
        `${listings.length} ticker(s) distinct(s) disposent d'une place reconnue et cohérente avec les places déclarées par Amundi. Le rapprochement indépendant du MIC reste à effectuer.`
      )
    : badge(
        "Cotations", "unverified", "À contrôler",
        listings.length
          ? `${unknownListings} suffixe(s) sans place reconnue et/ou écart avec les places déclarées par Amundi. Aucune certification de cotation n'est attribuée.`
          : "Aucune ligne de cotation officielle exploitable n'est disponible."
      );

  const history = badge(
    "Cours / historique", "unverified", "Non vérifié",
    "Le triplet ISIN + ticker + MIC, la nature du prix, la fraîcheur, la méthode et les droits d'utilisation de la source historique ne sont pas tous validés. Ne pas traiter cette série comme certifiée."
  );

  return { fiche, nav, srri, performances, listings: listingBadge, history };
}
