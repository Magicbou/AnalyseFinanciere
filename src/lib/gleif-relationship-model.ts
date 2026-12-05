/**
 * Conservative GLEIF RR-CDF fund relationship model.
 *
 * This module validates only supplied fields. Missing Level 1 or cross-record
 * context is reported as not verifiable; it is never treated as compliant.
 * Raw source values and StartNode -> EndNode orientation are preserved.
 */
export const GLEIF_FUND_RELATIONSHIP_TYPES = [
  "IS_FUND-MANAGED_BY",
  "IS_SUBFUND_OF",
  "IS_FEEDER_TO"
] as const;

export type GleifFundRelationshipType = typeof GLEIF_FUND_RELATIONSHIP_TYPES[number];
export type GleifRelationshipStatus = "ACTIVE" | "INACTIVE" | "NULL";
export type GleifRegistrationStatus = string;

export type GleifPeriod = {
  periodType: string;
  startDate?: string | null;
  endDate?: string | null;
};

export type GleifRelationshipRecord = {
  /** RR-CDF StartNode: never reverse this direction. */
  startNodeLei: string;
  /** RR-CDF EndNode: never reverse this direction. */
  endNodeLei: string;
  relationshipType: string;
  /** Raw source value, including null and unknown future values. */
  relationshipStatus: string | null;
  /** Raw source value; deliberately distinct from relationshipStatus. */
  registrationStatus: string | null;
  /** RR-CDF ValidationSources, when present in the source. */
  validationSources?: string | null;
  /** Managing LOU identifier as published in the relationship record. */
  managingLou?: string | null;
  /** All source periods; do not flatten ACCOUNTING/DOCUMENT_FILING periods. */
  periods?: readonly GleifPeriod[];
  /** Legacy convenience fields; used only when periods are not supplied. */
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

export type GleifNodeContext = {
  lei: string;
  entityCategory?: string | null;
  entityStatus?: string | null;
  registrationStatus?: string | null;
  entityCreationDate?: string | null;
  entityLegalFormCode?: string | null;
  jurisdiction?: string | null;
};

export type GleifAuditContext = {
  /** Level 1 context for the declaring StartNode. */
  startNode?: GleifNodeContext | null;
  /** Level 1 context for the target EndNode. */
  endNode?: GleifNodeContext | null;
  /** Versioned vocabulary supplied by the caller, never guessed here. */
  recognizedRegistrationStatuses?: readonly string[];
  /** GLEIF rule-set identifier/date used for this evaluation. */
  ruleSetVersion?: string;
};

export type GleifFindingCode =
  | "unsupported_relationship_type" | "invalid_start_lei" | "invalid_end_lei"
  | "unknown_relationship_status" | "unknown_registration_status"
  | "published_not_active" | "pending_validation_in_published_file" | "null_status_registration_mismatch"
  | "retired_not_inactive" | "inactive_registration_mismatch"
  | "cancelled_registration" | "duplicate_or_annulled_not_null"
  | "published_pending_validation_sources" | "null_published_context_unverified"
  | "null_status_context_mismatch" | "missing_relationship_period"
  | "multiple_relationship_periods" | "active_missing_start_date" | "active_has_end_date"
  | "retired_missing_period_end_date" | "fund_accounting_period_present"
  | "invalid_period_date" | "invalid_source_sha256" | "invalid_source_timestamp" | "invalid_source_url"
  | "start_node_context_unverified" | "start_node_context_lei_mismatch" | "start_node_not_fund"
  | "end_node_context_unverified" | "end_node_context_lei_mismatch" | "end_node_not_fund"
  | "manager_node_category_review";

export type GleifFindingOutcome = "issue" | "review" | "not_verifiable";
export type GleifFinding = {
  code: GleifFindingCode;
  outcome: GleifFindingOutcome;
  message: string;
};

export type GleifAuditStatus = "conformant" | "issue" | "review" | "not_applicable" | "not_verifiable";

/** Summarize a control run without treating missing context as success. */
export function summarizeGleifAudit(
  findings: readonly GleifFinding[],
  applicable = true
): GleifAuditStatus {
  if (!applicable) return "not_applicable";
  if (findings.some(f => f.outcome === "issue")) return "issue";
  if (findings.some(f => f.outcome === "not_verifiable")) return "not_verifiable";
  if (findings.some(f => f.outcome === "review")) return "review";
  return "conformant";
}

const LEI_PATTERN = /^[A-Z0-9]{18}[0-9]{2}$/;
const RELATIONSHIP_STATUSES = new Set(["ACTIVE", "INACTIVE", "NULL"]);
const RELATIONSHIP_PERIOD = "RELATIONSHIP_PERIOD";
const ACCOUNTING_PERIOD = "ACCOUNTING_PERIOD";
const FUND_TYPES = GLEIF_FUND_RELATIONSHIP_TYPES as readonly string[];

export function normalizeGleifLei(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return LEI_PATTERN.test(normalized) ? normalized : null;
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidTimestamp(value: string): boolean {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match || !isValidDateOnly(match[1])) return false;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = Number(match[4]);
  const offsetHour = match[6] ? Number(match[6]) : 0;
  const offsetMinute = match[7] ? Number(match[7]) : 0;
  return hour <= 23 && minute <= 59 && second <= 59
    && offsetHour <= 14 && offsetMinute <= 59 && (offsetHour !== 14 || offsetMinute === 0)
    && Number.isFinite(Date.parse(value));
}

function normalized(value: string | null | undefined): string | null {
  return value?.trim().toUpperCase() ?? null;
}

/**
 * Apply record-local checks and only those contextual checks for which Level 1
 * data was explicitly supplied. This is not a full GLEIF certification engine.
 */
export function auditGleifFundRelationship(
  record: GleifRelationshipRecord,
  context: GleifAuditContext = {}
): GleifFinding[] {
  const findings: GleifFinding[] = [];
  const add = (code: GleifFindingCode, outcome: GleifFindingOutcome, message: string) =>
    findings.push({ code, outcome, message });

  if (!FUND_TYPES.includes(record.relationshipType)) {
    add("unsupported_relationship_type", "review", "Relationship type is outside the three fund relationships covered by this model.");
  }
  if (!normalizeGleifLei(record.startNodeLei)) add("invalid_start_lei", "issue", "StartNode LEI does not match the 20-character LEI syntax.");
  if (!normalizeGleifLei(record.endNodeLei)) add("invalid_end_lei", "issue", "EndNode LEI does not match the 20-character LEI syntax.");

  const rs = normalized(record.relationshipStatus);
  const reg = normalized(record.registrationStatus);
  const validationSources = normalized(record.validationSources);

  if (rs !== null && !RELATIONSHIP_STATUSES.has(rs)) {
    add("unknown_relationship_status", "review", "Unknown RelationshipStatus is preserved; review against the versioned GLEIF rules.");
  }
  if (reg !== null && context.recognizedRegistrationStatuses && !context.recognizedRegistrationStatuses.includes(reg)) {
    add("unknown_registration_status", "review", "RegistrationStatus is outside the caller-supplied versioned vocabulary; raw value is preserved.");
  }

  if (reg === "PUBLISHED" && rs !== "ACTIVE" && rs !== "NULL") {
    add("published_not_active", "issue", "PUBLISHED normally requires ACTIVE; only the contextual fund-formation exception may use NULL.");
  }
  if (reg === "PENDING_VALIDATION") {
    add("pending_validation_in_published_file", "issue", "PENDING_VALIDATION records must not appear in published RR-CDF files.");
  }
  if (rs === "NULL" && reg !== "DUPLICATE" && reg !== "ANNULLED" && reg !== "PUBLISHED") {
    add("null_status_registration_mismatch", "issue", "RelationshipStatus=NULL is reserved for DUPLICATE/ANNULLED records or the documented PUBLISHED fund-formation exception.");
  }
  if (reg === "PUBLISHED" && validationSources === "PENDING") {
    add("published_pending_validation_sources", "issue", "PUBLISHED is inconsistent with ValidationSources=PENDING under the documented transition rule.");
  }
  if (reg === "RETIRED" && rs !== "INACTIVE") {
    add("retired_not_inactive", "issue", "RETIRED requires RelationshipStatus=INACTIVE.");
  }
  if (rs === "INACTIVE" && !["RETIRED", "PENDING_TRANSFER", "PENDING_ARCHIVAL"].includes(reg ?? "")) {
    add("inactive_registration_mismatch", "issue", "INACTIVE requires RETIRED, PENDING_TRANSFER or PENDING_ARCHIVAL under the applicable transition rule.");
  }
  if (reg === "CANCELLED") add("cancelled_registration", "issue", "CANCELLED must not be published as a relationship registration status.");
  if (["DUPLICATE", "ANNULLED"].includes(reg ?? "") && rs !== "NULL") {
    add("duplicate_or_annulled_not_null", "issue", "DUPLICATE and ANNULLED require RelationshipStatus=NULL (GLEIF C000331).");
  }

  if (rs === "NULL" && reg === "PUBLISHED") {
    const node = context.startNode;
    if (!node) {
      add("null_published_context_unverified", "not_verifiable", "NULL/PUBLISHED is only a possible fund-formation exception; StartNode Level 1 context is missing (C000326/C000472).");
    } else if (normalized(node.entityCategory) !== "FUND"
      || normalized(node.entityStatus) !== "NULL"
      || Boolean(node.entityCreationDate)) {
      add("null_status_context_mismatch", "issue", "NULL/PUBLISHED fund-formation exception requires StartNode category FUND, EntityStatus=NULL and no EntityCreationDate (C000326/C000356/C000472).");
    }
  }

  const periods = record.periods;
  if (periods) {
    const relationshipPeriods = periods.filter(p => normalized(p.periodType) === RELATIONSHIP_PERIOD);
    if (relationshipPeriods.length === 0 && !["ANNULLED", "DUPLICATE", "PENDING_TRANSFER", "PENDING_ARCHIVAL"].includes(reg ?? "")) {
      add("missing_relationship_period", "issue", "No RELATIONSHIP_PERIOD supplied for this applicable relationship record.");
    }
    if (relationshipPeriods.length > 1) {
      add("multiple_relationship_periods", "issue", "Exactly one RELATIONSHIP_PERIOD is permitted per Relationship Record (C000353).");
    }
    if (periods.some(p => normalized(p.periodType) === ACCOUNTING_PERIOD)) {
      add("fund_accounting_period_present", "issue", "ACCOUNTING_PERIOD is prohibited for the three fund relationship types (C000365).");
    }
    const period = relationshipPeriods[0];
    const startDate = period?.startDate ?? null;
    const endDate = period?.endDate ?? null;
    if ((startDate && !isValidDateOnly(startDate))
      || (endDate && !isValidDateOnly(endDate))
      || (startDate && endDate && isValidDateOnly(startDate)
        && isValidDateOnly(endDate) && endDate < startDate)) {
      add("invalid_period_date", "issue", "RELATIONSHIP_PERIOD dates must be real calendar dates in YYYY-MM-DD format and EndDate must not precede StartDate.");
    }
    if (rs === "ACTIVE" && !startDate) add("active_missing_start_date", "issue", "ACTIVE relationship requires RELATIONSHIP_PERIOD StartDate.");
    if (rs === "ACTIVE" && endDate) add("active_has_end_date", "issue", "ACTIVE relationship must not have RELATIONSHIP_PERIOD EndDate.");
    if (reg === "RETIRED" && (!startDate || !endDate)) {
      add("retired_missing_period_end_date", "issue", "RETIRED relationship requires RELATIONSHIP_PERIOD StartDate and EndDate (C000252).");
    }
  } else {
    add("missing_relationship_period", "not_verifiable", "Period details were not supplied; cardinality, PeriodType and date rules cannot be evaluated.");
    if (rs === "ACTIVE" && !record.startDate) add("active_missing_start_date", "not_verifiable", "ACTIVE period StartDate cannot be checked without period data.");
    if (rs === "ACTIVE" && record.endDate) add("active_has_end_date", "issue", "ACTIVE relationship has an EndDate in the supplied legacy fields.");
    if (reg === "RETIRED") add("retired_missing_period_end_date", "not_verifiable", "RETIRED period StartDate/EndDate cannot be checked without period data.");
  }

  if (!/^[a-f0-9]{64}$/i.test(record.source.sha256)) {
    add("invalid_source_sha256", "issue", "Source SHA-256 must contain exactly 64 hexadecimal characters; format validation does not verify the digest.");
  }
  if (!isValidTimestamp(record.source.contentDate) || !isValidTimestamp(record.source.retrievedAt)) {
    add("invalid_source_timestamp", "issue", "Source content/retrieval timestamps must be valid parseable dates.");
  }
  try {
    const url = new URL(record.source.sourceUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("scheme");
  } catch {
    add("invalid_source_url", "issue", "Source URL must be a valid HTTP(S) URL.");
  }

  // Level 1 category checks: never count missing context as a pass.
  if (FUND_TYPES.includes(record.relationshipType)) {
    if (!context.startNode) {
      add("start_node_context_unverified", "not_verifiable", "StartNode Level 1 category is unavailable; C000332 cannot be evaluated.");
    } else if (normalizeGleifLei(context.startNode.lei) !== normalizeGleifLei(record.startNodeLei)) {
      add("start_node_context_lei_mismatch", "issue", "StartNode Level 1 context LEI does not match the RR-CDF StartNode.");
    } else if (normalized(context.startNode.entityCategory) !== "FUND") {
      add("start_node_not_fund", "issue", "StartNode declaring a fund relationship must be category FUND (C000332).");
    }

    if (record.relationshipType === "IS_SUBFUND_OF" || record.relationshipType === "IS_FEEDER_TO") {
      if (!context.endNode) {
        add("end_node_context_unverified", "not_verifiable", "EndNode Level 1 category is unavailable; C000382 cannot be evaluated.");
      } else if (normalizeGleifLei(context.endNode.lei) !== normalizeGleifLei(record.endNodeLei)) {
        add("end_node_context_lei_mismatch", "issue", "EndNode Level 1 context LEI does not match the RR-CDF EndNode.");
      } else if (normalized(context.endNode.entityCategory) !== "FUND") {
        add("end_node_not_fund", "issue", "EndNode of IS_SUBFUND_OF/IS_FEEDER_TO must be category FUND (C000382).");
      }
    } else if (context.endNode && normalized(context.endNode.entityCategory) === "FUND") {
      add("manager_node_category_review", "review", "A FUND manager requires cross-record IS_SUBFUND_OF checks (C000384/C000385); category alone cannot establish compliance.");
    }
  }

  return findings;
}

/**
 * Collision-safe deterministic identity for this application's exact record
 * representation. This is NOT the GLEIF C000301 duplicate key or a source
 * fingerprint; do not use it to certify uniqueness across GLEIF records.
 */
export function gleifRelationshipIdentity(record: GleifRelationshipRecord): string {
  return JSON.stringify([
    record.startNodeLei.trim().toUpperCase(),
    record.relationshipType,
    record.endNodeLei.trim().toUpperCase(),
    record.relationshipStatus,
    record.registrationStatus,
    record.validationSources ?? null,
    record.managingLou ?? null,
    (record.periods ?? []).map(p => [p.periodType, p.startDate ?? null, p.endDate ?? null]),
    record.startDate ?? null,
    record.endDate ?? null,
    record.source.fileName,
    record.source.contentDate,
    record.source.sha256.toLowerCase()
  ]);
}
