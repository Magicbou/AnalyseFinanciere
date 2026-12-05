/**
 * Conservative GLEIF RR-CDF relationship model.
 *
 * This module does not import data, resolve LEIs, or infer commercial issuers.
 * It preserves source orientation and raw status values; findings are advisory.
 */
export const GLEIF_FUND_RELATIONSHIP_TYPES = [
  "IS_FUND-MANAGED_BY",
  "IS_SUBFUND_OF",
  "IS_FEEDER_TO"
] as const;

export type GleifFundRelationshipType = typeof GLEIF_FUND_RELATIONSHIP_TYPES[number];
export type GleifRelationshipStatus = "ACTIVE" | "INACTIVE" | "NULL";
export type GleifRegistrationStatus =
  | "PUBLISHED" | "RETIRED" | "LAPSED" | "ANNULLED" | "DUPLICATE"
  | "PENDING_TRANSFER" | "PENDING_ARCHIVAL" | "PENDING"
  | (string & {});

export type GleifRelationshipRecord = {
  /** RR-CDF StartNode: never reverse this direction. */
  startNodeLei: string;
  /** RR-CDF EndNode: never reverse this direction. */
  endNodeLei: string;
  relationshipType: string;
  /** Raw source value, including null and unknown future values. */
  relationshipStatus: string | null;
  /** Raw source value; deliberately independent from relationshipStatus. */
  registrationStatus: string | null;
  startDate?: string | null;
  endDate?: string | null;
  source: {
    fileName: string;
    contentDate: string;
    retrievedAt: string;
    sha256: string;
    sourceUrl: string;
  };
};

export type GleifFindingCode =
  | "unsupported_relationship_type"
  | "invalid_start_lei"
  | "invalid_end_lei"
  | "unknown_relationship_status"
  | "unknown_registration_status"
  | "published_not_active"
  | "retired_not_inactive"
  | "inactive_registration_mismatch"
  | "cancelled_registration"
  | "active_missing_start_date"
  | "active_has_end_date";

export type GleifFinding = {
  code: GleifFindingCode;
  outcome: "issue" | "review";
  message: string;
};

const LEI_PATTERN = /^[A-Z0-9]{18}[0-9]{2}$/;
const RELATIONSHIP_STATUSES = new Set(["ACTIVE", "INACTIVE", "NULL"]);
const REGISTRATION_STATUSES = new Set([
  "PUBLISHED", "RETIRED", "LAPSED", "ANNULLED", "DUPLICATE",
  "PENDING_TRANSFER", "PENDING_ARCHIVAL", "PENDING",
  "CANCELLED", "MERGED", "OBSOLETE"
]);

/** Returns a normalized LEI only when its 20-character syntax is valid. */
export function normalizeGleifLei(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return LEI_PATTERN.test(normalized) ? normalized : null;
}

/**
 * Evaluate only checks supported by the relationship record itself.
 * Context-dependent GLEIF rules (fund formation, Level 1 node category,
 * jurisdiction, Managing LOU and cross-record cardinality) are not guessed.
 */
export function auditGleifFundRelationship(record: GleifRelationshipRecord): GleifFinding[] {
  const findings: GleifFinding[] = [];
  const add = (code: GleifFindingCode, outcome: GleifFinding["outcome"], message: string) =>
    findings.push({ code, outcome, message });

  if (!(GLEIF_FUND_RELATIONSHIP_TYPES as readonly string[]).includes(record.relationshipType)) {
    add("unsupported_relationship_type", "review", "Relationship type is outside the three fund relationships covered by this model.");
  }
  if (!normalizeGleifLei(record.startNodeLei)) {
    add("invalid_start_lei", "issue", "StartNode LEI does not match the 20-character LEI syntax.");
  }
  if (!normalizeGleifLei(record.endNodeLei)) {
    add("invalid_end_lei", "issue", "EndNode LEI does not match the 20-character LEI syntax.");
  }

  const relationshipStatus = record.relationshipStatus?.trim().toUpperCase() ?? null;
  const registrationStatus = record.registrationStatus?.trim().toUpperCase() ?? null;

  if (relationshipStatus !== null && !RELATIONSHIP_STATUSES.has(relationshipStatus)) {
    add("unknown_relationship_status", "review", "Unknown RelationshipStatus is preserved and requires rule-version review.");
  }
  if (registrationStatus !== null && !REGISTRATION_STATUSES.has(registrationStatus)) {
    add("unknown_registration_status", "review", "Unknown RegistrationStatus is preserved and requires rule-version review.");
  }

  if (registrationStatus === "PUBLISHED" && relationshipStatus !== "ACTIVE" && relationshipStatus !== "NULL") {
    add("published_not_active", "issue", "PUBLISHED normally requires ACTIVE; NULL is retained for contextual fund-formation checks.");
  }
  if (registrationStatus === "RETIRED" && relationshipStatus !== "INACTIVE") {
    add("retired_not_inactive", "issue", "RETIRED requires INACTIVE under the applicable transition rule.");
  }
  if (relationshipStatus === "INACTIVE"
    && !["RETIRED", "PENDING_TRANSFER", "PENDING_ARCHIVAL"].includes(registrationStatus ?? "")) {
    add("inactive_registration_mismatch", "issue", "INACTIVE requires an allowed retirement or pending-transition registration status.");
  }
  if (registrationStatus === "CANCELLED") {
    add("cancelled_registration", "issue", "CANCELLED must not be published as a relationship registration status.");
  }

  if (relationshipStatus === "ACTIVE" && !record.startDate) {
    add("active_missing_start_date", "issue", "An ACTIVE fund relationship requires a RELATIONSHIP_PERIOD StartDate.");
  }
  if (relationshipStatus === "ACTIVE" && record.endDate) {
    add("active_has_end_date", "issue", "An ACTIVE fund relationship must not have a RELATIONSHIP_PERIOD EndDate.");
  }

  return findings;
}

/** Exact source-oriented identity; status and dates are intentionally not collapsed. */
export function gleifRelationshipIdentity(record: GleifRelationshipRecord): string {
  return [
    record.startNodeLei.trim().toUpperCase(),
    record.relationshipType,
    record.endNodeLei.trim().toUpperCase(),
    record.startDate ?? "",
    record.endDate ?? "",
    record.relationshipStatus ?? "",
    record.registrationStatus ?? ""
  ].join("|");
}
