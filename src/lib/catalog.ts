export type EtfRiskIndicator = { value: number; type: "SRI" | "SRRI"; sourceUrl: string; documentDate: string; checkedAt: string };
export type AmundiCatalogProduct = {
  issuer: "Amundi" | "Xtrackers" | "iShares" | "BNP Paribas";
  instrumentType?: "ETF" | "ETP";
  ticker: string; wkn: string; name: string; isin: string; currency: string;
  ongoingCharges: string | null; assetsUnderManagement: string | null; sfdr: string | null;
  exposure: string | null; nav: string | null; navDate: string | null;
  performanceYtd: string | null; performance1y: string | null; sourceUrl: string;
  listings?: Array<{ ticker: string; exchangePlace: string | null; countryCodes: string[] }>;
  riskIndicator?: EtfRiskIndicator | null;
};
export type AmundiCatalogResponse = {
  status: "ok" | "source_unavailable" | "unparsed_source";
  source: string; retrievedAt?: string; sourceTotal?: number | null; productCount?: number;
  listingCount?: number; returnedCount?: number; pageCount?: number; failedPageCount?: number; paginationTruncated?: boolean;
  completeness?: "complete" | "partial";
  audit?: {
    officialProductTotal: number | null;
    uniqueIsinCount: number;
    parsedListingCount: number;
    uniqueListingCount: number;
    duplicateListingRows: number;
    discoveredAdditionalPages: number;
    fetchedPages: number;
    failedPages: number;
    missingNavCount: number;
    navWithoutPublicationDateCount: number;
    oldestNavDate: string | null;
    newestNavDate: string | null;
    completenessRule: string;
  };
  notice?: string;
  products: AmundiCatalogProduct[];
};
