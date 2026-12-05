import collections
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

import requests

artifact_path = Path("artifact/esma-etf-regulatory-discovery.json")
if not artifact_path.exists():
    raise SystemExit("Missing ESMA discovery artifact")
report = json.loads(artifact_path.read_text(encoding="utf-8"))
response = requests.get(report["esmaDownloadUrl"], timeout=180)
response.raise_for_status()
archive_bytes = response.content
md5 = hashlib.md5(archive_bytes).hexdigest()
if report.get("esmaChecksum") and md5.lower() != report["esmaChecksum"].lower():
    raise SystemExit(f"ESMA checksum mismatch: artifact={report['esmaChecksum']} downloaded={md5}")

archive = zipfile.ZipFile(io.BytesIO(archive_bytes))
xml_name = next(name for name in archive.namelist() if name.lower().endswith(".xml"))

def local(tag):
    return tag.rsplit("}", 1)[-1]

def direct(node, tag):
    return next((child for child in list(node) if local(child.tag) == tag), None)

def value(node, tag):
    child = direct(node, tag)
    return (child.text or "").strip() if child is not None else ""

def valid_isin(value):
    if not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{10}", value or ""):
        return False
    expanded = "".join(str(ord(char) - 55) if char.isalpha() else char for char in value)
    total = 0
    for index, char in enumerate(reversed(expanded)):
        digit = int(char)
        if index % 2:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0

records = invalid_isins = missing_leis = missing_mics = 0
isin_mic_pairs, isins, leis, mics = set(), set(), set(), set()
issuer_by_isin = collections.defaultdict(set)

with archive.open(xml_name) as stream:
    for _, record in ET.iterparse(stream, events=("end",)):
        if local(record.tag) != "RefData":
            continue
        general = direct(record, "FinInstrmGnlAttrbts")
        if general is None:
            record.clear()
            continue
        cfi = value(general, "ClssfctnTp")
        if not cfi.startswith("CE"):
            record.clear()
            continue
        records += 1
        isin = value(general, "Id").upper()
        if not valid_isin(isin):
            invalid_isins += 1
        else:
            isins.add(isin)
        lei = value(record, "Issr").upper()
        venue = direct(record, "TradgVnRltdAttrbts")
        mic = value(venue, "Id").upper() if venue is not None else ""
        if lei:
            leis.add(lei)
            if isin:
                issuer_by_isin[isin].add(lei)
        else:
            missing_leis += 1
        if mic:
            mics.add(mic)
        else:
            missing_mics += 1
        if isin and mic:
            isin_mic_pairs.add((isin, mic))
        record.clear()

products = report.get("products", [])
artifact_isins = {item.get("isin") for item in products}
artifact_leis = {claim.get("lei") for item in products for claim in item.get("issuerClaims", []) if claim.get("lei")}
artifact_pairs = {(item.get("isin"), listing.get("mic")) for item in products for listing in item.get("listings", []) if listing.get("mic")}
artifact_conflicts = sum(1 for item in products if item.get("issuerConflict"))

checks = {
    "source_checksum": md5.lower() == str(report.get("esmaChecksum", "")).lower(),
    "source_file": xml_name == report.get("xmlEntry"),
    "cfi_ce_records": records == report.get("esmaRecordCountCfiCE"),
    "unique_isins": len(isins) == report.get("uniqueIsinCount") and artifact_isins == isins,
    "unique_leis": len(leis) == report.get("uniqueIssuerLeiCount") and artifact_leis == leis,
    "unique_mics": len(mics) == report.get("uniqueMicCount"),
    "unique_isin_mic_pairs": len(isin_mic_pairs) == report.get("uniqueIsinMicListingCount") and artifact_pairs == isin_mic_pairs,
    "invalid_isins_zero": invalid_isins == report.get("invalidIsinRows") == 0,
    "missing_leis_zero": missing_leis == report.get("missingIssuerLeiRows") == 0,
    "missing_mics_zero": missing_mics == report.get("missingMicRows") == 0,
    "issuer_conflicts_zero": not any(len(values) > 1 for values in issuer_by_isin.values()) and artifact_conflicts == 0
}

# Re-resolve the full LEI set independently through the public GLEIF API.
session = requests.Session()
resolved = {}
lei_list = sorted(leis)
for offset in range(0, len(lei_list), 200):
    batch = lei_list[offset:offset + 200]
    r = session.get(
        "https://api.gleif.org/api/v1/lei-records",
        params={"filter[lei]": ",".join(batch), "page[size]": str(len(batch))},
        timeout=90
    )
    r.raise_for_status()
    for item in r.json().get("data", []):
        attrs = item.get("attributes", {})
        entity = attrs.get("entity", {})
        legal = entity.get("legalName", {})
        resolved[item.get("id", "")] = {
            "legalName": legal.get("name", "") if isinstance(legal, dict) else "",
            "entityCategory": entity.get("category", ""),
            "entityStatus": entity.get("status", ""),
            "registrationStatus": attrs.get("registration", {}).get("status", "")
        }

fresh_categories = dict(collections.Counter(item.get("entityCategory") or "UNRESOLVED" for item in resolved.values()))
checks["gleif_category_counts"] = fresh_categories == report.get("gleifEntityCategoryCounts", {})

artifact_gleif = {}
for item in products:
    for claim in item.get("issuerClaims", []):
        if claim.get("lei"):
            artifact_gleif[claim["lei"]] = claim.get("gleif")
checks["gleif_all_resolved"] = len(resolved) == len(leis) and report.get("gleifResolvedLeiCount") == len(leis)
checks["gleif_metadata_matches_fresh_api"] = all(artifact_gleif.get(lei) == value for lei, value in resolved.items())

result = {
    "audit": "independent ESMA/GLEIF source re-read",
    "sourceFile": xml_name,
    "downloadedMd5": md5,
    "rawCounts": {
        "cfiCeRecords": records, "uniqueIsins": len(isins), "uniqueIssuerLeis": len(leis),
        "uniqueMics": len(mics), "uniqueIsinMicPairs": len(isin_mic_pairs),
        "invalidIsins": invalid_isins, "missingIssuerLeis": missing_leis, "missingMics": missing_mics
    },
    "gleifFreshResolutions": len(resolved),
    "checks": checks,
    "passed": all(checks.values())
}
Path("artifact/independent-esma-audit.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print(json.dumps(result, indent=2))
if not result["passed"]:
    raise SystemExit("Independent ESMA/GLEIF data audit failed")
