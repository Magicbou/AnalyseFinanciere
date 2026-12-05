import { describe, expect, it } from "vitest";
import {
  auditGleifFundRelationship,
  gleifRelationshipIdentity,
  normalizeGleifLei,
  summarizeGleifAudit,
  type GleifAuditContext,
  type GleifRelationshipRecord
} from "./gleif-relationship-model";

const base: GleifRelationshipRecord = {
  startNodeLei: "635400IO499XPHO89Q91",
  endNodeLei: "635400FBEVEPINLUGT82",
  relationshipType: "IS_FUND-MANAGED_BY",
  relationshipStatus: "ACTIVE",
  registrationStatus: "PUBLISHED",
  validationSources: "FULLY_CORROBORATED",
  managingLou: "529900T8BM49AURSDO55",
  periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01", endDate: null }],
  source: {
    fileName: "GLEIF_FULL_PUBLISHED.zip",
    contentDate: "2026-12-05T09:00:01Z",
    retrievedAt: "2026-12-05T13:00:00Z",
    sha256: "a".repeat(64),
    sourceUrl: "https://www.gleif.org/"
  }
};

const validContext: GleifAuditContext = {
  startNode: { lei: base.startNodeLei, entityCategory: "FUND", entityStatus: "ACTIVE" },
  endNode: { lei: base.endNodeLei, entityCategory: "GENERAL", entityStatus: "ACTIVE" },
  recognizedRegistrationStatuses: [
    "PENDING_VALIDATION", "PUBLISHED", "RETIRED", "LAPSED", "ANNULLED", "DUPLICATE",
    "TRANSFERRED", "PENDING_TRANSFER", "PENDING_ARCHIVAL"
  ],
  ruleSetVersion: "GLEIF-STVR-2.8.6"
};

const codes = (record: GleifRelationshipRecord, context: GleifAuditContext = validContext) =>
  auditGleifFundRelationship(record, context).map(f => f.code);

describe("GLEIF fund relationship model", () => {
  it("preserves StartNode -> EndNode orientation and exact relationship types", () => {
    expect(base.startNodeLei).not.toBe(base.endNodeLei);
    expect(base.relationshipType).toBe("IS_FUND-MANAGED_BY");
    expect(auditGleifFundRelationship(base, validContext)).toEqual([]);
  });

  it("keeps RelationshipStatus and RegistrationStatus distinct and validates transitions", () => {
    expect(codes({ ...base, relationshipStatus: "ACTIVE", registrationStatus: "RETIRED" }))
      .toContain("retired_not_inactive");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "PUBLISHED" }))
      .toContain("inactive_registration_mismatch");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "PENDING_TRANSFER" }))
      .not.toContain("inactive_registration_mismatch");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "PENDING_ARCHIVAL" }))
      .not.toContain("inactive_registration_mismatch");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "RETIRED" }))
      .not.toContain("inactive_registration_mismatch");
  });

  it.each(["DUPLICATE", "ANNULLED"])("requires NULL RelationshipStatus for %s", status => {
    expect(codes({ ...base, relationshipStatus: "ACTIVE", registrationStatus: status }))
      .toContain("duplicate_or_annulled_not_null");
    expect(codes({ ...base, relationshipStatus: "NULL", registrationStatus: status }))
      .not.toContain("duplicate_or_annulled_not_null");
  });

  it("treats NULL/PUBLISHED as not verifiable without Level 1 context", () => {
    const findings = auditGleifFundRelationship({
      ...base, relationshipStatus: "NULL", registrationStatus: "PUBLISHED", periods: []
    });
    expect(findings.find(f => f.code === "null_published_context_unverified")?.outcome)
      .toBe("not_verifiable");
  });

  it("accepts NULL/PUBLISHED formation context only when StartNode Level 1 matches", () => {
    const record = { ...base, relationshipStatus: "NULL", registrationStatus: "PUBLISHED", periods: [] };
    const formation: GleifAuditContext = {
      ...validContext,
      startNode: {
        lei: base.startNodeLei, entityCategory: "FUND",
        entityStatus: "NULL", entityCreationDate: null
      }
    };
    expect(codes(record, formation)).not.toContain("null_status_context_mismatch");
    expect(codes(record, {
      ...formation,
      startNode: { ...formation.startNode!, entityCategory: "GENERAL" }
    })).toContain("null_status_context_mismatch");
    expect(codes(record, {
      ...formation,
      startNode: { ...formation.startNode!, entityCreationDate: "2020-01-01" }
    })).toContain("null_status_context_mismatch");
  });

  it("rejects PENDING_VALIDATION in a published file and NULL outside allowed states", () => {
    expect(codes({ ...base, registrationStatus: "PENDING_VALIDATION" }))
      .toContain("pending_validation_in_published_file");
    for (const registrationStatus of ["LAPSED", "RETIRED", "PENDING_TRANSFER", "PENDING_ARCHIVAL", "TRANSFERRED"]) {
      expect(codes({ ...base, relationshipStatus: "NULL", registrationStatus }))
        .toContain("null_status_registration_mismatch");
    }
    for (const registrationStatus of ["DUPLICATE", "ANNULLED"]) {
      expect(codes({ ...base, relationshipStatus: "NULL", registrationStatus }))
        .not.toContain("null_status_registration_mismatch");
    }
  });

  it("flags PUBLISHED with ValidationSources=PENDING", () => {
    expect(codes({ ...base, validationSources: "PENDING" }))
      .toContain("published_pending_validation_sources");
  });

  it("preserves and flags unknown source status values without coercion", () => {
    const record = { ...base, relationshipStatus: "FUTURE_STATUS", registrationStatus: "NEW_STATUS" };
    const findings = auditGleifFundRelationship(record, validContext);
    expect(record.relationshipStatus).toBe("FUTURE_STATUS");
    expect(record.registrationStatus).toBe("NEW_STATUS");
    expect(record.validationSources).toBe("FULLY_CORROBORATED");
    expect(record.managingLou).toBe("529900T8BM49AURSDO55");
    expect(findings.map(item => item.code)).toContain("unknown_relationship_status");
    expect(findings.map(item => item.code)).toContain("unknown_registration_status");
  });

  it("checks LEI syntax without rewriting the source record", () => {
    expect(normalizeGleifLei(" 635400io499xpho89q91 ")).toBe("635400IO499XPHO89Q91");
    expect(normalizeGleifLei("bad-lei")).toBeNull();
    expect(base.startNodeLei).toBe("635400IO499XPHO89Q91");
  });

  it("requires exactly one RELATIONSHIP_PERIOD and prohibits ACCOUNTING_PERIOD", () => {
    expect(codes({ ...base, periods: [] })).toContain("missing_relationship_period");
    expect(codes({ ...base, periods: [
      { periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01" },
      { periodType: "RELATIONSHIP_PERIOD", startDate: "2021-01-01" }
    ] })).toContain("multiple_relationship_periods");
    expect(codes({ ...base, periods: [
      ...base.periods!, { periodType: "ACCOUNTING_PERIOD", startDate: "2020-01-01" }
    ] })).toContain("fund_accounting_period_present");
  });

  it("checks active and retired relationship period dates", () => {
    expect(codes({ ...base, periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: null }] }))
      .toContain("active_missing_start_date");
    expect(codes({ ...base, periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01", endDate: "2025-01-01" }] }))
      .toContain("active_has_end_date");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "RETIRED",
      periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01", endDate: null }] }))
      .toContain("retired_missing_period_end_date");
    expect(codes({ ...base, relationshipStatus: "INACTIVE", registrationStatus: "RETIRED",
      periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01", endDate: "2025-01-01" }] }))
      .not.toContain("retired_missing_period_end_date");
  });

  it("does not count missing Level 1 nodes as category-compliant", () => {
    const findings = auditGleifFundRelationship(base);
    expect(findings.find(f => f.code === "start_node_context_unverified")?.outcome)
      .toBe("not_verifiable");
    expect(findings.find(f => f.code === "end_node_context_unverified")?.outcome)
      .toBeUndefined(); // EndNode GENERAL is not a fund target rule for this relationship.
  });

  it("checks fund categories on StartNode and fund targets for subfund/feeder", () => {
    expect(codes(base, {
      ...validContext, startNode: { ...validContext.startNode!, entityCategory: "GENERAL" }
    })).toContain("start_node_not_fund");
    for (const relationshipType of ["IS_SUBFUND_OF", "IS_FEEDER_TO"]) {
      const record = { ...base, relationshipType };
      const context = { ...validContext, endNode: { ...validContext.endNode!, entityCategory: "FUND" } };
      expect(auditGleifFundRelationship(record, context)).toEqual([]);
      expect(codes(record, { ...context, endNode: { ...context.endNode!, entityCategory: "GENERAL" } }))
        .toContain("end_node_not_fund");
    }
  });

  it("rejects impossible calendar dates and non-ISO source timestamps", () => {
    expect(codes({ ...base, periods: [{
      periodType: "RELATIONSHIP_PERIOD", startDate: "2025-02-30", endDate: null
    }] })).toContain("invalid_period_date");
    expect(codes({ ...base, source: {
      ...base.source, contentDate: "yesterday"
    } })).toContain("invalid_source_timestamp");
    expect(codes({ ...base, source: {
      ...base.source, contentDate: "2026-02-31T09:00:00Z"
    } })).toContain("invalid_source_timestamp");
    expect(codes({ ...base, source: {
      ...base.source, contentDate: "2026-12-05T09:00:00+14:30"
    } })).toContain("invalid_source_timestamp");
    expect(codes({ ...base, periods: [{
      periodType: "RELATIONSHIP_PERIOD", startDate: "2025-01-02", endDate: "2025-01-01"
    }] })).toContain("invalid_period_date");
  });

  it("validates source metadata format without claiming digest verification", () => {
    expect(codes({ ...base, source: { ...base.source, sha256: "not-a-hash" } }))
      .toContain("invalid_source_sha256");
    expect(codes({ ...base, source: { ...base.source, sourceUrl: "javascript:alert(1)" } }))
      .toContain("invalid_source_url");
  });

  it("classifies conformant, issue, not applicable and not verifiable outcomes distinctly", () => {
    expect(summarizeGleifAudit([], true)).toBe("conformant");
    expect(summarizeGleifAudit([{ code: "invalid_start_lei", outcome: "issue", message: "x" }])).toBe("issue");
    expect(summarizeGleifAudit([], false)).toBe("not_applicable");
    expect(summarizeGleifAudit([{ code: "start_node_context_unverified", outcome: "not_verifiable", message: "x" }])).toBe("not_verifiable");
  });

  it("rejects Level 1 context whose LEI differs from the RR-CDF node", () => {
    expect(codes(base, {
      ...validContext,
      startNode: { ...validContext.startNode!, lei: "529900T8BM49AURSDO55" }
    })).toContain("start_node_context_lei_mismatch");
  });

  it("uses collision-safe canonical serialization and preserves identity dimensions", () => {
    expect(gleifRelationshipIdentity(base)).not.toBe(gleifRelationshipIdentity({
      ...base, registrationStatus: "LAPSED"
    }));
    expect(gleifRelationshipIdentity(base)).not.toBe(gleifRelationshipIdentity({ ...base, managingLou: "5493001KJTIIGC8Y1R12" }));
    expect(gleifRelationshipIdentity(base)).not.toBe(gleifRelationshipIdentity({
      ...base, periods: [{ periodType: "RELATIONSHIP_PERIOD", startDate: "2020-01-01", endDate: "2025-01-01" }]
    }));
    const collisionA = { ...base, startNodeLei: "A|B", endNodeLei: "C" };
    const collisionB = { ...base, startNodeLei: "A", endNodeLei: "B|C" };
    expect(gleifRelationshipIdentity(collisionA)).not.toBe(gleifRelationshipIdentity(collisionB));
  });

  it("supports only the three fund relationship codes in this focused model", () => {
    for (const relationshipType of ["IS_FUND-MANAGED_BY", "IS_SUBFUND_OF", "IS_FEEDER_TO"]) {
      const context = relationshipType === "IS_FUND-MANAGED_BY"
        ? validContext
        : { ...validContext, endNode: { ...validContext.endNode!, entityCategory: "FUND" } };
      expect(auditGleifFundRelationship({ ...base, relationshipType }, context)).toEqual([]);
    }
    expect(codes({ ...base, relationshipType: "IS_DIRECTLY_CONSOLIDATED_BY" }))
      .toContain("unsupported_relationship_type");
  });
});
