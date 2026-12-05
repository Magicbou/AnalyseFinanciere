import io
import unittest

from scripts.gleif_rrcdf_fund_relations import (
    RR_NAMESPACE,
    parse_rrcdf_xml,
)

XML = f"""<?xml version="1.0" encoding="UTF-8"?>
<RelationshipData xmlns="{RR_NAMESPACE}">
  <Header>
    <ContentDate>2026-12-05T09:00:01Z</ContentDate>
    <FileContent>GLEIF_FULL_PUBLISHED</FileContent>
    <RecordCount>4</RecordCount>
  </Header>
  <RelationshipRecords>
    <RelationshipRecord>
      <Relationship>
        <StartNode><NodeID>11111111111111111111</NodeID><NodeIDType>LEI</NodeIDType></StartNode>
        <EndNode><NodeID>22222222222222222222</NodeID><NodeIDType>LEI</NodeIDType></EndNode>
        <RelationshipType>IS_FUND-MANAGED_BY</RelationshipType>
        <RelationshipPeriods>
          <RelationshipPeriod><StartDate>2025-01-01T00:00:00Z</StartDate><PeriodType>RELATIONSHIP_PERIOD</PeriodType></RelationshipPeriod>
        </RelationshipPeriods>
        <RelationshipStatus>ACTIVE</RelationshipStatus>
      </Relationship>
      <Registration>
        <InitialRegistrationDate>2025-01-02T00:00:00Z</InitialRegistrationDate>
        <LastUpdateDate>2026-01-02T00:00:00Z</LastUpdateDate>
        <RegistrationStatus>PUBLISHED</RegistrationStatus>
        <ManagingLOU>33333333333333333333</ManagingLOU>
        <ValidationSources>FULLY_CORROBORATED</ValidationSources>
        <ValidationDocuments>REGULATORY_FILING</ValidationDocuments>
        <ValidationReference>public filing</ValidationReference>
      </Registration>
    </RelationshipRecord>
    <RelationshipRecord>
      <Relationship>
        <StartNode><NodeID>44444444444444444444</NodeID><NodeIDType>LEI</NodeIDType></StartNode>
        <EndNode><NodeID>55555555555555555555</NodeID><NodeIDType>LEI</NodeIDType></EndNode>
        <RelationshipType>IS_SUBFUND_OF</RelationshipType>
        <RelationshipStatus>INACTIVE</RelationshipStatus>
      </Relationship>
      <Registration>
        <InitialRegistrationDate>2024-01-01T00:00:00Z</InitialRegistrationDate>
        <LastUpdateDate>2025-01-01T00:00:00Z</LastUpdateDate>
        <RegistrationStatus>RETIRED</RegistrationStatus>
        <ManagingLOU>33333333333333333333</ManagingLOU>
        <ValidationSources>PARTIALLY_CORROBORATED</ValidationSources>
        <ValidationDocuments>SUPPORTING_DOCUMENTS</ValidationDocuments>
      </Registration>
    </RelationshipRecord>
    <RelationshipRecord>
      <Relationship>
        <StartNode><NodeID>66666666666666666666</NodeID><NodeIDType>PNI</NodeIDType></StartNode>
        <EndNode><NodeID>77777777777777777777</NodeID><NodeIDType>LEI</NodeIDType></EndNode>
        <RelationshipType>IS_FEEDER_TO</RelationshipType>
        <RelationshipStatus>NULL</RelationshipStatus>
      </Relationship>
      <Registration>
        <InitialRegistrationDate>2023-01-01T00:00:00Z</InitialRegistrationDate>
        <LastUpdateDate>2025-01-01T00:00:00Z</LastUpdateDate>
        <RegistrationStatus>PUBLISHED</RegistrationStatus>
        <ManagingLOU>33333333333333333333</ManagingLOU>
        <ValidationSources>ENTITY_SUPPLIED_ONLY</ValidationSources>
        <ValidationDocuments>OTHER_OFFICIAL_DOCUMENTS</ValidationDocuments>
      </Registration>
    </RelationshipRecord>
    <RelationshipRecord>
      <Relationship>
        <StartNode><NodeID>88888888888888888888</NodeID><NodeIDType>LEI</NodeIDType></StartNode>
        <EndNode><NodeID>99999999999999999999</NodeID><NodeIDType>LEI</NodeIDType></EndNode>
        <RelationshipType>IS_DIRECTLY_CONSOLIDATED_BY</RelationshipType>
        <RelationshipStatus>ACTIVE</RelationshipStatus>
      </Relationship>
      <Registration>
        <InitialRegistrationDate>2022-01-01T00:00:00Z</InitialRegistrationDate>
        <LastUpdateDate>2025-01-01T00:00:00Z</LastUpdateDate>
        <RegistrationStatus>PUBLISHED</RegistrationStatus>
        <ManagingLOU>33333333333333333333</ManagingLOU>
        <ValidationSources>FULLY_CORROBORATED</ValidationSources>
        <ValidationDocuments>ACCOUNTS_FILING</ValidationDocuments>
      </Registration>
    </RelationshipRecord>
  </RelationshipRecords>
</RelationshipData>
"""


class GLEIFRRCDFTests(unittest.TestCase):
    def test_extracts_only_fund_relations_and_preserves_direction_and_statuses(self):
        report = parse_rrcdf_xml(io.BytesIO(XML.encode()), {"downloadUrl": "https://example.test/rr.zip"})
        self.assertEqual(report["summary"]["totalRelationshipRecords"], 4)
        self.assertEqual(report["summary"]["fundRelationshipCount"], 3)
        self.assertEqual(
            report["summary"]["fundRelationshipTypes"],
            {"IS_FEEDER_TO": 1, "IS_FUND-MANAGED_BY": 1, "IS_SUBFUND_OF": 1},
        )
        manager = next(x for x in report["relationships"] if x["relationshipType"] == "IS_FUND-MANAGED_BY")
        self.assertEqual(manager["startNode"]["nodeId"], "11111111111111111111")
        self.assertEqual(manager["endNode"]["nodeId"], "22222222222222222222")
        self.assertEqual(manager["relationshipStatus"], "ACTIVE")
        self.assertEqual(manager["registration"]["registrationStatus"], "PUBLISHED")
        self.assertEqual(manager["registration"]["validationSources"], "FULLY_CORROBORATED")

    def test_preserves_pni_and_does_not_promote_it_to_lei(self):
        report = parse_rrcdf_xml(io.BytesIO(XML.encode()), {})
        feeder = next(x for x in report["relationships"] if x["relationshipType"] == "IS_FEEDER_TO")
        self.assertEqual(feeder["startNode"]["nodeIdType"], "PNI")
        self.assertEqual(report["summary"]["fundRecordsWithNonLeiNodes"], 1)

    def test_separates_relationship_status_from_registration_status(self):
        report = parse_rrcdf_xml(io.BytesIO(XML.encode()), {})
        subfund = next(x for x in report["relationships"] if x["relationshipType"] == "IS_SUBFUND_OF")
        self.assertEqual(subfund["relationshipStatus"], "INACTIVE")
        self.assertEqual(subfund["registration"]["registrationStatus"], "RETIRED")

    def test_rejects_header_record_count_mismatch(self):
        bad = XML.replace("<RecordCount>4</RecordCount>", "<RecordCount>5</RecordCount>")
        with self.assertRaisesRegex(ValueError, "record count mismatch"):
            parse_rrcdf_xml(io.BytesIO(bad.encode()), {})

    def test_rejects_wrong_namespace(self):
        bad = XML.replace(RR_NAMESPACE, "https://example.test/wrong")
        with self.assertRaisesRegex(ValueError, "namespace"):
            parse_rrcdf_xml(io.BytesIO(bad.encode()), {})


if __name__ == "__main__":
    unittest.main()
