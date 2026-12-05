#!/usr/bin/env python3
"""Extract GLEIF RR-CDF 2.1 fund relationships into a read-only audit artifact."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import zipfile
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

import requests

GLEIF_PAGE = "https://www.gleif.org/en/lei-data/gleif-concatenated-file/download-the-concatenated-file"
GLEIF_RR_URL = "https://leidata.gleif.org/api/v1/concatenated-files/rr/{date}/zip"
RR_NAMESPACE = "http://www.gleif.org/data/schema/rr/2016"
TARGET_RELATIONSHIPS = {
    "IS_FUND-MANAGED_BY",
    "IS_SUBFUND_OF",
    "IS_FEEDER_TO",
}


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def direct_child(parent: ET.Element, name: str) -> ET.Element | None:
    return next((child for child in list(parent) if local_name(child.tag) == name), None)


def direct_text(parent: ET.Element | None, name: str) -> str | None:
    if parent is None:
        return None
    child = direct_child(parent, name)
    if child is None or child.text is None:
        return None
    value = child.text.strip()
    return value or None


def element_snapshot(element: ET.Element | None) -> dict[str, Any] | None:
    """Preserve source element names, attributes, text and nested children."""
    if element is None:
        return None
    return {
        "element": local_name(element.tag),
        "attributes": dict(element.attrib),
        "text": (element.text or "").strip() or None,
        "children": [element_snapshot(child) for child in list(element)],
    }


def parse_node(element: ET.Element | None) -> dict[str, Any] | None:
    if element is None:
        return None
    return {
        "nodeId": direct_text(element, "NodeID"),
        "nodeIdType": direct_text(element, "NodeIDType"),
        "source": element_snapshot(element),
    }


def parse_periods(relationship: ET.Element) -> list[dict[str, Any]]:
    container = direct_child(relationship, "RelationshipPeriods")
    if container is None:
        return []
    periods = []
    for period in list(container):
        if local_name(period.tag) != "RelationshipPeriod":
            continue
        periods.append({
            "startDate": direct_text(period, "StartDate"),
            "endDate": direct_text(period, "EndDate"),
            "periodType": direct_text(period, "PeriodType"),
            "source": element_snapshot(period),
        })
    return periods


def parse_relationship_record(record: ET.Element) -> dict[str, Any]:
    relationship = direct_child(record, "Relationship")
    registration = direct_child(record, "Registration")
    if relationship is None or registration is None:
        raise ValueError("RR-CDF RelationshipRecord is missing Relationship or Registration")

    relationship_type = direct_text(relationship, "RelationshipType")
    if not relationship_type:
        raise ValueError("RR-CDF RelationshipRecord is missing RelationshipType")

    serialized = ET.tostring(record, encoding="utf-8")
    return {
        "recordAttributes": dict(record.attrib),
        "recordFingerprintSha256": hashlib.sha256(serialized).hexdigest(),
        "relationshipType": relationship_type,
        "startNode": parse_node(direct_child(relationship, "StartNode")),
        "endNode": parse_node(direct_child(relationship, "EndNode")),
        "relationshipStatus": direct_text(relationship, "RelationshipStatus"),
        "relationshipPeriods": parse_periods(relationship),
        "relationshipQualifiers": element_snapshot(direct_child(relationship, "RelationshipQualifiers")),
        "relationshipQuantifiers": element_snapshot(direct_child(relationship, "RelationshipQuantifiers")),
        "registration": {
            "initialRegistrationDate": direct_text(registration, "InitialRegistrationDate"),
            "lastUpdateDate": direct_text(registration, "LastUpdateDate"),
            "registrationStatus": direct_text(registration, "RegistrationStatus"),
            "nextRenewalDate": direct_text(registration, "NextRenewalDate"),
            "managingLOU": direct_text(registration, "ManagingLOU"),
            "validationSources": direct_text(registration, "ValidationSources"),
            "validationDocuments": direct_text(registration, "ValidationDocuments"),
            "validationReference": direct_text(registration, "ValidationReference"),
            "source": element_snapshot(registration),
        },
    }


def parse_rrcdf_xml(xml_stream: Any, source: dict[str, Any]) -> dict[str, Any]:
    """Stream the RR-CDF document, retaining only the three fund relationship types."""
    stack: list[ET.Element] = []
    root_tag = None
    header: dict[str, str] = {}
    total_records = 0
    relationships: list[dict[str, Any]] = []
    type_counts: Counter[str] = Counter()
    status_counts: Counter[str] = Counter()
    registration_counts: Counter[str] = Counter()
    validation_counts: Counter[str] = Counter()

    for event, element in ET.iterparse(xml_stream, events=("start", "end")):
        if event == "start":
            stack.append(element)
            if len(stack) == 1:
                root_tag = element.tag
            continue

        name = local_name(element.tag)
        if name == "Header":
            header = {
                local_name(child.tag): (child.text or "").strip()
                for child in list(element)
            }
        elif name == "RelationshipRecord":
            total_records += 1
            relationship = direct_child(element, "Relationship")
            registration_element = direct_child(element, "Registration")
            if relationship is None or registration_element is None:
                raise ValueError("RR-CDF RelationshipRecord is missing Relationship or Registration")
            relation_type = direct_text(relationship, "RelationshipType")
            if not relation_type:
                raise ValueError("RR-CDF RelationshipRecord is missing RelationshipType")
            type_counts[relation_type] += 1
            status_counts[direct_text(relationship, "RelationshipStatus") or "MISSING"] += 1
            registration_counts[direct_text(registration_element, "RegistrationStatus") or "MISSING"] += 1
            validation_counts[direct_text(registration_element, "ValidationSources") or "MISSING"] += 1
            if relation_type in TARGET_RELATIONSHIPS:
                relationships.append(parse_relationship_record(element))

            # Remove each completed record from its parent to keep memory bounded.
            if len(stack) >= 2:
                stack[-2].remove(element)
            element.clear()

        stack.pop()

    if root_tag is None or local_name(root_tag) != "RelationshipData":
        raise ValueError(f"Unexpected RR-CDF root element: {root_tag!r}")
    namespace = root_tag[1:].split("}", 1)[0] if root_tag.startswith("{") else ""
    if namespace != RR_NAMESPACE:
        raise ValueError(f"Unexpected RR-CDF namespace: {namespace!r}")
    if not header.get("RecordCount", "").isdigit():
        raise ValueError("RR-CDF Header.RecordCount is missing or invalid")

    declared_records = int(header["RecordCount"])
    if total_records != declared_records:
        raise ValueError(
            f"RR-CDF record count mismatch: Header={declared_records}, parsed={total_records}"
        )

    fingerprints = [item["recordFingerprintSha256"] for item in relationships]
    duplicate_fingerprints = len(fingerprints) - len(set(fingerprints))
    return {
        "source": source,
        "format": "GLEIF RR-CDF 2.1",
        "namespace": namespace,
        "header": header,
        "summary": {
            "totalRelationshipRecords": total_records,
            "headerRecordCount": declared_records,
            "fundRelationshipCount": len(relationships),
            "fundRelationshipTypes": dict(sorted(Counter(
                item["relationshipType"] for item in relationships
            ).items())),
            "allRelationshipTypes": dict(sorted(type_counts.items())),
            "relationshipStatuses": dict(sorted(status_counts.items())),
            "registrationStatuses": dict(sorted(registration_counts.items())),
            "validationSources": dict(sorted(validation_counts.items())),
            "duplicateFundRecordFingerprints": duplicate_fingerprints,
            "fundRecordsMissingStartNode": sum(1 for item in relationships if not item["startNode"]),
            "fundRecordsMissingEndNode": sum(1 for item in relationships if not item["endNode"]),
            "fundRecordsWithNonLeiNodes": sum(
                1 for item in relationships
                if (item["startNode"] and item["startNode"]["nodeIdType"] != "LEI")
                or (item["endNode"] and item["endNode"]["nodeIdType"] != "LEI")
            ),
        },
        "relationships": relationships,
        "interpretationLimits": [
            "StartNode and EndNode direction is retained exactly as published by GLEIF RR-CDF 2.1.",
            "A legal fund-manager relationship is not a commercial brand, distributor, or product sponsor claim.",
            "RelationshipStatus and RegistrationStatus are separate source fields and must not be conflated.",
            "Missing relationships do not prove that no relationship exists; reporting coverage is incomplete by design.",
            "PNI identifiers are retained as provisional nodes and are never converted to LEIs.",
            "No fuzzy name matching or automatic brand assignment is performed.",
        ],
    }


def download_latest_rrcdf(session: requests.Session | None = None) -> tuple[bytes, dict[str, Any]]:
    session = session or requests.Session()
    today = datetime.now(timezone.utc).date()
    attempts = []
    for offset in range(10):
        date_token = (today - timedelta(days=offset)).strftime("%Y%m%d")
        url = GLEIF_RR_URL.format(date=date_token)
        response = session.get(url, timeout=(15, 240), stream=True)
        attempts.append({"date": date_token, "status": response.status_code})
        if response.status_code == 200:
            content = b"".join(response.iter_content(chunk_size=1024 * 1024))
            response.close()
            return content, {
                "publisherPage": GLEIF_PAGE,
                "downloadUrl": url,
                "publicationDateUtc": date_token,
                "attemptedDates": attempts,
                "archiveBytes": len(content),
                "archiveSha256": hashlib.sha256(content).hexdigest(),
                "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
            }
        response.close()
        if response.status_code not in (404, 410):
            response.raise_for_status()
    raise RuntimeError(f"No GLEIF RR-CDF archive published in the last 10 UTC dates: {attempts}")


def build_discovery() -> dict[str, Any]:
    archive_bytes, source = download_latest_rrcdf()
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        bad_entry = archive.testzip()
        if bad_entry:
            raise ValueError(f"Corrupt GLEIF RR-CDF ZIP entry: {bad_entry}")
        xml_files = [name for name in archive.namelist() if name.lower().endswith(".xml")]
        if len(xml_files) != 1:
            raise ValueError(f"Expected exactly one RR-CDF XML entry, found {xml_files}")
        source["xmlEntry"] = xml_files[0]
        with archive.open(xml_files[0]) as xml_stream:
            return parse_rrcdf_xml(xml_stream, source)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="gleif-fund-relationships.json")
    args = parser.parse_args()
    report = build_discovery()
    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    print(f"Artifact written: {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
