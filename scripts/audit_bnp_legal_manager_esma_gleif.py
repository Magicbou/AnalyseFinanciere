#!/usr/bin/env python3
"""Read-only BNP ETF discovery through ESMA FIRDS and GLEIF fund-manager relations.

No commercial brand is inferred from names. Only exact, current, published
IS_FUND-MANAGED_BY relationships ending at the verified BNP AM legal LEI are
used to associate ESMA ETF-classified ISINs with the legal manager.
"""
from __future__ import annotations

import collections
import hashlib
import io
import json
import re
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

import requests

BNP_MANAGER_LEI = "W51AX6427FJZJFPF8H34"
ESMA_API = "https://registers.esma.europa.eu/solr/esma_registers_firds_files/select"
GLEIF_RR = "https://leidata.gleif.org/api/v1/concatenated-files/rr/{date}/zip"
GLEIF_API = "https://api.gleif.org/api/v1/lei-records"
TARGET_RELATION = "IS_FUND-MANAGED_BY"


def local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def child(parent: ET.Element | None, name: str) -> ET.Element | None:
    if parent is None:
        return None
    return next((x for x in list(parent) if local(x.tag) == name), None)


def value(parent: ET.Element | None, name: str) -> str:
    node = child(parent, name)
    return (node.text or "").strip() if node is not None and node.text else ""


def valid_isin(s: str) -> bool:
    if not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{10}", s or ""):
        return False
    expanded = "".join(str(ord(c) - 55) if c.isalpha() else c for c in s)
    total = 0
    for i, c in enumerate(reversed(expanded)):
        n = int(c)
        if i % 2:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def get_latest_esma(session: requests.Session, now: datetime):
    start = (now - timedelta(days=14)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    params = {"q": "*:*", "fq": f"publication_date:[{start} TO {end}]",
              "wt": "json", "rows": 1000, "sort": "publication_date desc"}
    docs = session.get(ESMA_API, params=params, timeout=90).json()["response"]["docs"]
    full = next(d for d in docs if str(d.get("file_name", "")).startswith("FULINS_C_")
                and d.get("download_link"))
    response = session.get(full["download_link"], timeout=240)
    response.raise_for_status()
    raw = response.content
    archive = zipfile.ZipFile(io.BytesIO(raw))
    xml_names = [n for n in archive.namelist() if n.lower().endswith(".xml")]
    if len(xml_names) != 1:
        raise ValueError(f"Expected one ESMA XML file, got {xml_names}")
    by_fund = collections.defaultdict(set)
    pairs = collections.defaultdict(set)
    record_count = invalid_isins = 0
    with archive.open(xml_names[0]) as stream:
        for _, rec in ET.iterparse(stream, events=("end",)):
            if local(rec.tag) != "RefData":
                continue
            general = child(rec, "FinInstrmGnlAttrbts")
            cfi = value(general, "ClssfctnTp")
            if cfi.startswith("CE"):
                record_count += 1
                isin = value(general, "Id").upper()
                fund_lei = value(rec, "Issr").upper()
                venue = child(rec, "TradgVnRltdAttrbts")
                mic = value(venue, "Id").upper()
                if not valid_isin(isin):
                    invalid_isins += 1
                elif fund_lei and re.fullmatch(r"[A-Z0-9]{18}[0-9]{2}", fund_lei):
                    by_fund[fund_lei].add(isin)
                    if mic:
                        pairs[fund_lei].add((isin, mic))
            rec.clear()
    meta = {
        "fileName": full.get("file_name"),
        "publicationDate": full.get("publication_date"),
        "downloadUrl": full.get("download_link"),
        "xmlEntry": xml_names[0],
        "archiveBytes": len(raw),
        "archiveSha256": hashlib.sha256(raw).hexdigest(),
        "cfiCeRecordCount": record_count,
        "uniqueIsinCount": len({i for values in by_fund.values() for i in values}),
        "uniqueFundLeiCount": len(by_fund),
        "invalidIsinRows": invalid_isins,
        "uniqueIsinMicPairs": sum(map(len, pairs.values())),
    }
    return by_fund, pairs, meta


def get_latest_rr(session: requests.Session, now: datetime):
    attempts = []
    for offset in range(10):
        date = (now - timedelta(days=offset)).strftime("%Y%m%d")
        url = GLEIF_RR.format(date=date)
        response = session.get(url, timeout=240)
        attempts.append({"date": date, "status": response.status_code})
        if response.status_code == 200:
            raw = response.content
            archive = zipfile.ZipFile(io.BytesIO(raw))
            names = [n for n in archive.namelist() if n.lower().endswith(".xml")]
            if len(names) != 1:
                raise ValueError(f"Expected one GLEIF RR XML file, got {names}")
            return archive, raw, {
                "publicationDate": date, "downloadUrl": url, "attempts": attempts,
                "xmlEntry": names[0], "archiveBytes": len(raw),
                "archiveSha256": hashlib.sha256(raw).hexdigest()
            }
        if response.status_code not in (404, 410):
            response.raise_for_status()
    raise RuntimeError(f"No GLEIF RR archive found in last 10 days: {attempts}")


def gleif_records(session: requests.Session, leis: set[str]):
    result = {}
    ordered = sorted(leis)
    for offset in range(0, len(ordered), 200):
        batch = ordered[offset:offset + 200]
        response = session.get(GLEIF_API, params={"filter[lei]": ",".join(batch),
                                                  "page[size]": str(len(batch))}, timeout=120)
        response.raise_for_status()
        for item in response.json().get("data", []):
            attrs = item.get("attributes", {})
            entity = attrs.get("entity", {})
            legal = entity.get("legalName", {})
            result[item["id"]] = {
                "legalName": legal.get("name", "") if isinstance(legal, dict) else "",
                "entityCategory": entity.get("category", ""),
                "entityStatus": entity.get("status", ""),
                "registrationStatus": attrs.get("registration", {}).get("status", "")
            }
    return result


def main():
    now = datetime.now(timezone.utc)
    session = requests.Session()
    session.headers.update({"User-Agent": "InvestPilot-public-source-audit/1.0"})
    esma_funds, esma_pairs, esma_meta = get_latest_esma(session, now)
    rr_archive, rr_raw, rr_meta = get_latest_rr(session, now)

    candidate_relations = []
    relation_status_counts = collections.Counter()
    registration_status_counts = collections.Counter()
    rr_header = {}
    with rr_archive.open(rr_meta["xmlEntry"]) as stream:
        for _, node in ET.iterparse(stream, events=("end",)):
            name = local(node.tag)
            if name == "Header":
                rr_header = {local(c.tag): (c.text or "").strip() for c in list(node)}
            elif name == "RelationshipRecord":
                rel = child(node, "Relationship")
                reg = child(node, "Registration")
                if value(rel, "RelationshipType") == TARGET_RELATION:
                    status = value(rel, "RelationshipStatus") or "MISSING"
                    reg_status = value(reg, "RegistrationStatus") or "MISSING"
                    relation_status_counts[status] += 1
                    registration_status_counts[reg_status] += 1
                    start = child(rel, "StartNode")
                    end = child(rel, "EndNode")
                    start_id = value(start, "NodeID").upper()
                    start_type = value(start, "NodeIDType")
                    end_id = value(end, "NodeID").upper()
                    end_type = value(end, "NodeIDType")
                    periods = child(rel, "RelationshipPeriods")
                    rel_periods = []
                    if periods is not None:
                        for p in list(periods):
                            if local(p.tag) == "RelationshipPeriod":
                                rel_periods.append({
                                    "type": value(p, "PeriodType"),
                                    "start": value(p, "StartDate"),
                                    "end": value(p, "EndDate")
                                })
                    if end_id == BNP_MANAGER_LEI and start_type == "LEI" and end_type == "LEI":
                        candidate_relations.append({
                            "fundLei": start_id, "managerLei": end_id,
                            "relationshipStatus": status,
                            "registrationStatus": reg_status,
                            "validationSources": value(reg, "ValidationSources"),
                            "periods": rel_periods,
                            "recordId": node.attrib.get("{%s}id" % "http://www.gleif.org/data/schema/rr/2016")
                                        or node.attrib.get("id")
                        })
                node.clear()

    # Exact current/publication filter; preserve rejected candidates in the report.
    effective = []
    rejected = []
    content_date = rr_header.get("ContentDate", "")
    content_day = content_date[:10]
    try:
        content_day_value = datetime.fromisoformat(content_day).date()
    except ValueError as exc:
        raise ValueError(f"Invalid GLEIF RR ContentDate: {content_date!r}") from exc
    for relation in candidate_relations:
        periods = [p for p in relation["periods"] if p["type"] == "RELATIONSHIP_PERIOD"]
        valid_period = False
        if len(periods) == 1 and periods[0]["start"] and not periods[0]["end"]:
            try:
                period_start = datetime.fromisoformat(periods[0]["start"][:10]).date()
                valid_period = period_start <= content_day_value
            except ValueError:
                valid_period = False
        ok = (relation["relationshipStatus"] == "ACTIVE"
              and relation["registrationStatus"] == "PUBLISHED"
              and relation["validationSources"] != "PENDING"
              and valid_period
              and relation["fundLei"] in esma_funds)
        if not ok:
            reasons = []
            if relation["relationshipStatus"] != "ACTIVE":
                reasons.append("relationship_not_active")
            if relation["registrationStatus"] != "PUBLISHED":
                reasons.append("relationship_not_published")
            if relation["validationSources"] == "PENDING":
                reasons.append("validation_pending")
            if not valid_period:
                reasons.append("relationship_period_not_current")
            if relation["fundLei"] not in esma_funds:
                reasons.append("fund_not_in_esma_etf_scope")
            rejected.append({**relation, "rejectionReasons": reasons})
        else:
            effective.append(relation)

    node_leis = {BNP_MANAGER_LEI} | {r["fundLei"] for r in effective}
    node_data = gleif_records(session, node_leis)
    manager = node_data.get(BNP_MANAGER_LEI, {})
    mapped = []
    for rel in effective:
        fund = node_data.get(rel["fundLei"], {})
        if fund.get("entityCategory") != "FUND":
            rejected.append({**rel, "rejectionReason": "start_node_not_confirmed_fund"})
            continue
        mapped.append({
            **rel, "fundLegalName": fund.get("legalName"),
            "fundEntityCategory": fund.get("entityCategory"),
            "fundEntityStatus": fund.get("entityStatus"),
            "isins": sorted(esma_funds[rel["fundLei"]]),
            "isinCount": len(esma_funds[rel["fundLei"]]),
            "listingCount": len(esma_pairs[rel["fundLei"]])
        })

    all_isins = sorted({isin for item in mapped for isin in item["isins"]})
    report = {
        "audit": "read-only ESMA FIRDS + GLEIF RR-CDF legal fund-manager discovery",
        "retrievedAtUtc": now.isoformat(),
        "bnpManagerLei": BNP_MANAGER_LEI,
        "bnpManagerGleifRecord": manager,
        "esma": esma_meta,
        "gleifRr": {**rr_meta, "header": rr_header,
                    "archiveSha256VerifiedAfterRead": hashlib.sha256(rr_raw).hexdigest()},
        "relationshipType": TARGET_RELATION,
        "relationshipStatusCountsForType": dict(relation_status_counts),
        "registrationStatusCountsForType": dict(registration_status_counts),
        "bnpManagerRelationCandidates": len(candidate_relations),
        "bnpManagerEffectiveRelationsWithEsmaFunds": len(effective),
        "bnpManagerValidatedFundEntities": len(mapped),
        "uniqueIsinsMappedToBnpLegalManager": len(all_isins),
        "uniqueIsinMicListingsMappedToBnpLegalManager": sum(x["listingCount"] for x in mapped),
        "products": mapped,
        "rejectedOrUnresolvedRelations": rejected,
        "limits": [
            "The mapping is based on exact GLEIF LEI relationships, not name matching.",
            "ESMA CFI CE confirms the ETF instrument classification within FIRDS scope; it is not a worldwide issuer catalogue.",
            "The GLEIF relationship identifies the legal fund manager, not a commercial brand, distributor or marketing issuer.",
            "No NAV, TER, SRI/SRRI, performance, AV/PEA eligibility or trading currency is inferred.",
            "Only ACTIVE/PUBLISHED current RELATIONSHIP_PERIOD records are included; all other source statuses remain visible in rejectedOrUnresolvedRelations.",
            "No application endpoint, database, UI or production data is changed by this audit."
        ]
    }
    Path("bnp-gleif-esma-discovery.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps({k: report[k] for k in (
        "retrievedAtUtc", "bnpManagerLei", "bnpManagerGleifRecord", "esma",
        "gleifRr", "bnpManagerRelationCandidates", "bnpManagerEffectiveRelationsWithEsmaFunds",
        "bnpManagerValidatedFundEntities", "uniqueIsinsMappedToBnpLegalManager",
        "uniqueIsinMicListingsMappedToBnpLegalManager"
    )}, ensure_ascii=False, indent=2))
    print("BNP_ISINS", json.dumps(all_isins))
    if manager.get("legalName") != "BNP PARIBAS ASSET MANAGEMENT EUROPE":
        raise SystemExit("BNP manager LEI did not resolve to the expected current legal name")
    if not all_isins:
        raise SystemExit("No ETF ISINs were mapped through exact current GLEIF manager relationships")


if __name__ == "__main__":
    main()
