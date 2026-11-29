export type EsmaListingState = "active" | "inactive" | "unknown";

export type EsmaFirdsListing = {
  isin: string;
  mic: string;
  referenceMic: string | null;
  statusCode: string;
  statusLabel: string;
  state: EsmaListingState;
  fullName: string | null;
  shortName: string | null;
  cfiCode: string | null;
  validFromDate: string | null;
  tradingStartDate: string | null;
  tradingTerminationDate: string | null;
  publicationDate: string | null;
};

const STATUS_LABELS_BY_CODE: Record<string, string> = {
  NEWS: "new",
  UNCH: "unchanged",
  MODF: "modified",
  TERM: "terminated",
  CANC: "cancelled"
};
const ACTIVE_STATUS_LABELS = new Set(["new", "unchanged", "modified"]);
const INACTIVE_STATUS_LABELS = new Set(["terminated", "cancelled"]);

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function sourceText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function nullableText(value: unknown): string | null {
  const result = sourceText(value);
  return result || null;
}

function validIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/.test(value)
    && Number.isFinite(Date.parse(value));
}

/**
 * Normalise the latest FIRDS records for one ISIN.
 * The ESMA status label is authoritative; unknown labels and conflicting
 * termination dates remain unknown instead of being treated as tradable.
 */
export function normalizeEsmaFirdsListings(
  rawRecords: unknown[],
  requestedIsin: string,
  retrievedAt: string
): EsmaFirdsListing[] {
  if (!Number.isFinite(Date.parse(retrievedAt))) throw new Error("Invalid ESMA retrieval timestamp.");

  const listings: EsmaFirdsListing[] = [];
  for (const raw of rawRecords) {
    const item = record(raw);
    if (!item) throw new Error("Invalid ESMA FIRDS record.");

    const isin = sourceText(item.isin).toUpperCase();
    if (isin !== requestedIsin) throw new Error("ESMA FIRDS returned a different ISIN.");
    const latestFlag = sourceText(item.latest_received_flag);
    if (latestFlag !== "1" && latestFlag.toLowerCase() !== "true") {
      throw new Error("ESMA FIRDS returned a record that is not marked as latest.");
    }

    const mic = sourceText(item.mic).toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(mic)) throw new Error("ESMA FIRDS returned an invalid MIC.");
    const statusCode = sourceText(item.status).toUpperCase();
    const statusLabel = sourceText(item.status_label);
    const normalizedLabel = statusLabel.toLocaleLowerCase("en-US");
    const tradingTerminationDate = nullableText(item.mrkt_trdng_trmination_date);
    const expectedLabel = STATUS_LABELS_BY_CODE[statusCode];
    let state: EsmaListingState = expectedLabel !== normalizedLabel
      ? "unknown"
      : ACTIVE_STATUS_LABELS.has(normalizedLabel)
        ? "active"
        : INACTIVE_STATUS_LABELS.has(normalizedLabel)
          ? "inactive"
          : "unknown";

    if (tradingTerminationDate) {
      if (!validIsoDate(tradingTerminationDate)) {
        state = "unknown";
      } else if (state === "active" && Date.parse(tradingTerminationDate) < Date.parse(retrievedAt)) {
        // Do not certify a listing when the status label and termination
        // timestamp contradict one another.
        state = "unknown";
      }
    }

    listings.push({
      isin,
      mic,
      referenceMic: nullableText(item.rca_mic)?.toUpperCase() ?? null,
      statusCode,
      statusLabel,
      state,
      fullName: nullableText(item.gnr_full_name),
      shortName: nullableText(item.gnr_short_name),
      cfiCode: nullableText(item.gnr_cfi_code),
      validFromDate: nullableText(item.valid_from_date),
      tradingStartDate: nullableText(item.mrkt_trdng_start_date),
      tradingTerminationDate,
      publicationDate: nullableText(item.publication_date)
    });
  }

  return listings.sort((left, right) =>
    left.mic.localeCompare(right.mic)
    || (left.publicationDate ?? "").localeCompare(right.publicationDate ?? "")
  );
}
