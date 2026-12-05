#!/usr/bin/env python3
"""Independent re-download and count audit for the GLEIF RR-CDF fund inventory."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

import requests

TARGET_TYPES = {"IS_FUND-MANAGED_BY", "IS_SUBFUND_OF", "IS_FEEDER_TO"}
RR_NAMESPACE = "http://www.gleif.org/data/schema/rr/2016"


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def child(parent: ET.Element, name: str) -> ET.Element | None:
    for item in list(parent):
        if local_name(item.tag) == name:
            return item
    return None


def value(parent: ET.Element | None, name: str) -> str:
    if parent is None:
        return ""
    item = child(parent, name)
    return (item.text or "").strip() if item is not None and item.text else ""


def audit_artifact(artifact_path: Path) -> dict[str, Any]:
    producer = json.loads(artifact_path.read_text(encoding="utf-8"))
    source = producer["source"]
    url = source["downloadUrl"]
    response = requests.get(url, timeout=(15, 240))
    response.raise_for_status()
    archive_bytes = response.content
    archive_sha = hashlib.sha256(archive_bytes).hexdigest()

    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        if archive.testzip():
            raise ValueError("Independent auditor found a corrupt ZIP entry")
        xml_names = [name for name in archive.namelist() if name.lower().endswith(".xml")]
        if len(xml_names) != 1:
            raise ValueError(f"Expected one XML entry, found {xml_names}")
        xml_name = xml_names[0]

        stack: list[ET.Element] = []
        root_tag = None
        header: dict[str, str] = {}
        total = 0
        target_count = 0
        types: Counter[str] = Counter()
        relationship_statuses: Counter[str] = Counter()
        registration_statuses: Counter[str] = Counter()
        validation_sources: Counter[str] = Counter()
        fingerprints: set[str] = set()

        with archive.open(xml_name) as stream:
            for event, element in ET.iterparse(stream, events=("start", "end")):
                if event == "start":
                    stack.append(element)
                    if root_tag is None:
                        root_tag = element.tag
                    continue

                name = local_name(element.tag)
                if name == "Header":
                    header = {
                        local_name(item.tag): (item.text or "").strip()
                        for item in list(element)
                    }
                elif name == "RelationshipRecord":
                    total += 1
                    relationship = child(element, "Relationship")
                    registration = child(element, "Registration")
                    if relationship is None or registration is None:
                        raise ValueError("Independent auditor found an incomplete relationship record")
                    relation_type = value(relationship, "RelationshipType")
                    types[relation_type or "MISSING"] += 1
                    relationship_statuses[value(relationship, "RelationshipStatus") or "MISSING"] += 1
                    registration_statuses[value(registration, "RegistrationStatus") or "MISSING"] += 1
                    validation_sources[value(registration, "ValidationSources") or "MISSING"] += 1
                    if relation_type in TARGET_TYPES:
                        target_count += 1
                        fingerprints.add(hashlib.sha256(ET.tostring(element, encoding="utf-8")).hexdigest())
                    if len(stack) >= 2:
                        stack[-2].remove(element)
                    element.clear()
                stack.pop()

    namespace = root_tag[1:].split("}", 1)[0] if root_tag and root_tag.startswith("{") else ""
    producer_summary = producer["summary"]
    producer_fingerprints = {
        item["recordFingerprintSha256"] for item in producer.get("relationships", [])
    }
    independent_type_counts = {
        key: types[key] for key in sorted(types) if key in TARGET_TYPES
    }
    checks = {
        "archive_sha256_matches": archive_sha == source["archiveSha256"],
        "xml_entry_matches": xml_name == source["xmlEntry"],
        "rr_namespace_matches": namespace == RR_NAMESPACE,
        "header_content_date_matches": header.get("ContentDate") == producer["header"].get("ContentDate"),
        "header_record_count_matches": int(header.get("RecordCount", "-1")) == total == producer_summary["totalRelationshipRecords"],
        "fund_relationship_count_matches": target_count == producer_summary["fundRelationshipCount"],
        "fund_relationship_type_counts_match": independent_type_counts == producer_summary["fundRelationshipTypes"],
        "relationship_status_counts_match": dict(sorted(relationship_statuses.items())) == producer_summary["relationshipStatuses"],
        "registration_status_counts_match": dict(sorted(registration_statuses.items())) == producer_summary["registrationStatuses"],
        "validation_source_counts_match": dict(sorted(validation_sources.items())) == producer_summary["validationSources"],
        "fund_record_fingerprints_match": fingerprints == producer_fingerprints,
        "duplicate_fund_fingerprints_match": (
            target_count - len(fingerprints)
            == producer_summary["duplicateFundRecordFingerprints"]
        ),
        "archive_size_matches": len(archive_bytes) == source["archiveBytes"],
    }
    return {
        "audit": "independent GLEIF RR-CDF re-download and streaming recount",
        "sourceUrl": url,
        "downloadedArchiveSha256": archive_sha,
        "xmlEntry": xml_name,
        "independentCounts": {
            "totalRelationshipRecords": total,
            "fundRelationshipCount": target_count,
            "fundRelationshipTypes": independent_type_counts,
            "relationshipStatuses": dict(sorted(relationship_statuses.items())),
            "registrationStatuses": dict(sorted(registration_statuses.items())),
            "validationSources": dict(sorted(validation_sources.items())),
        },
        "checks": checks,
        "passed": all(checks.values()),
        "limitations": [
            "The audit independently verifies extraction, counts and source fingerprints; it does not certify the truth of declarations submitted to GLEIF.",
            "The three fund relationship types remain legal relationship evidence, not commercial brand or distributor proof.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--artifact", default="artifact/gleif-fund-relationships.json")
    parser.add_argument("--output", default="artifact/independent-gleif-audit.json")
    args = parser.parse_args()
    report = audit_artifact(Path(args.artifact))
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["passed"]:
        raise SystemExit("Independent GLEIF RR-CDF audit failed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
