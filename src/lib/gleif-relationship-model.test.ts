import { describe, expect, it } from "vitest";
import {
  auditGleifFundRelationship,
  gleifRelationshipIdentity,
  normalizeGleifLei,
  type GleifRelationshipRecord
} from "./gleif-relationship-model";

const base: GleifRelationshipRecord = {
  startNodeLei: "635400IO499XPHO89Q91",
  endNodeLei: "635400FBEVEPINLUGT82",
  relationshipType: "IS_FUND-MANAGED_BY",
  relationshipStatus: "ACTIVE",
  registrationStatus: "PUBLISHED",
  startDate: "2020-01-01",
  endDate: null,
  source: {
    fileName: "GLEIF_FULL_PUBLISHED.zip",
    contentDate: "2026-12-05T09:00:01Z",
    retrievedAt: "2026-12-05T13:00:00Z",
    sha256: "a".repeat(64),
    sourceUrl: "https://www.gleif.org/"
  }
};

describe("GLEIF fund relationship model", () => {
  it("preserves StartNode to EndNode orientation and exact relationship types", () => {
    expect(base.startNodeLei).not.toBe(base.endNodeLei);
    expect(base.relationshipType).toBe("IS_FUND-MANAGED_BY");
    expect(auditGleifFundRelationship(base)).toEqual([]);
  });

  it("keeps RelationshipStatus and RegistrationStatus independent", () => {
    const retired = auditGleifFundRelationship({
      ...base, relationshipStatus: "ACTIVE", registrationStatus: "RETIRED"
    });
    expect(retired.map(item => item.code)).toContain("retired_not_inactive");
    const inactive = auditGleifFundRelationship({
      ...base, relationshipStatus: "INACTIVE", registrationStatus: "PUBLISHED"
    });
    expect(inactive.map(item => item.code)).toContain("inactive_registration_mismatch");
  });

  it("does not reject NULL/PUBLISHED without Level 1 context", () => {
    const findings = auditGleifFundRelationship({
      ...base, relationshipStatus: "NULL", registrationStatus: "PUBLISHED", startDate: null
    });
    expect(findings.map(item => item.code)).not.toContain("published_not_active");
    expect(findings.map(item => item.code)).not.toContain("active_missing_start_date");
  });

  it("preserves and flags unknown source status values instead of coercing them", () => {
    const record = { ...base, relationshipStatus: "FUTURE_STATUS", registrationStatus: "NEW_STATUS" };
    const findings = auditGleifFundRelationship(record, {
      recognizedRegistrationStatuses: ["PUBLISHED", "RETIRED", "ANNULLED", "DUPLICATE"]
    });
    expect(record.relationshipStatus).toBe("FUTURE_STATUS");
    expect(record.registrationStatus).toBe("NEW_STATUS");
    expect(findings.map(item => item.code)).toEqual(
      expect.arrayContaining(["unknown_relationship_status", "unknown_registration_status"])
    );
  });

  it("does not apply an incomplete hard-coded RegistrationStatus vocabulary", () => {
    const record = { ...base, registrationStatus: "PENDING_ARCHIVAL" };
    expect(auditGleifFundRelationship(record).map(item => item.code)).not.toContain("unknown_registration_status");
  });

  it("checks LEI syntax without rewriting the source record", () => {
    expect(normalizeGleifLei(" 635400io499xpho89q91 ")).toBe("635400IO499XPHO89Q91");
    expect(normalizeGleifLei("bad-lei")).toBeNull();
    expect(base.startNodeLei).toBe("635400IO499XPHO89Q91");
  });

  it("keeps status and period distinctions in the relationship identity", () => {
    expect(gleifRelationshipIdentity(base)).not.toBe(gleifRelationshipIdentity({
      ...base, registrationStatus: "LAPSED"
    }));
    expect(gleifRelationshipIdentity(base)).not.toBe(gleifRelationshipIdentity({
      ...base, endDate: "2025-01-01"
    }));
  });

  it("supports the three fund relationship codes and reports other types for review", () => {
    for (const relationshipType of ["IS_FUND-MANAGED_BY", "IS_SUBFUND_OF", "IS_FEEDER_TO"]) {
      expect(auditGleifFundRelationship({ ...base, relationshipType })).toEqual([]);
    }
    expect(auditGleifFundRelationship({ ...base, relationshipType: "IS_DIRECTLY_CONSOLIDATED_BY" })
      .map(item => item.code)).toContain("unsupported_relationship_type");
  });

  it("flags active relationships without a start date or with an end date", () => {
    const codes = auditGleifFundRelationship({ ...base, startDate: null, endDate: "2025-01-01" })
      .map(item => item.code);
    expect(codes).toEqual(expect.arrayContaining(["active_missing_start_date", "active_has_end_date"]));
  });
});
