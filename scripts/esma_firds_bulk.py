#!/usr/bin/env python3
"""Build a verified, sharded static snapshot from the public ESMA FIRDS FULINS_C file.

This tool intentionally does not infer a trading ticker or a trading currency.
Only current reference records with CFI codes beginning with CE are exported.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

INDEX_URL = "https://registers.esma.europa.eu/solr/esma_registers_firds_files/select"
DOWNLOAD_BASE = "https://firds.esma.europa.eu/firds/"
USER_AGENT = "InvestPilot/0.8.0 (public ESMA FIRDS bulk reference snapshot)"
ISIN_RE = re.compile(r"^[A-Z]{2}[A-Z0-9]{10}$")
MIC_RE = re.compile(r"^[A-Z0-9]{4}$")
LEI_RE = re.compile(r"^[A-Z0-9]{20}$")
MAX_STATIC_ASSET_BYTES = 25 * 1024 * 1024


class EsmaSourceError(RuntimeError):
    """Raised when the official ESMA source is unavailable or inconsistent."""


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def direct_child(node: ET.Element | None, name: str) -> ET.Element | None:
    if node is None:
        return None
    return next((child for child in list(node) if local_name(child.tag) == name), None)


def first_text(node: ET.Element | None, name: str) -> str | None:
    if node is None:
        return None
    for item in node.iter():
        if local_name(item.tag) == name and item.text and item.text.strip():
            return item.text.strip()
    return None


def shard_for_isin(isin: str) -> str:
    """Return a stable 2-hex-digit shard key shared with the Worker."""
    return hashlib.sha256(isin.encode("ascii")).hexdigest()[:2]


def parse_date(value: str | None) -> dt.date | None:
    if not value:
        return None
    try:
        return dt.date.fromisoformat(value[:10])
    except ValueError:
        raise EsmaSourceError(f"Invalid ESMA date: {value!r}")


def parse_ref_data(element: ET.Element, as_of_date: dt.date, source: dict[str, str]) -> dict[str, Any] | None:
    general = direct_child(element, "FinInstrmGnlAttrbts")
    issuer = direct_child(element, "Issr")
    venue = direct_child(element, "TradgVnRltdAttrbts")
    technical = direct_child(element, "TechAttrbts")

    isin = (first_text(general, "Id") or "").upper()
    cfi = (first_text(general, "ClssfctnTp") or "").upper()
    if not cfi.startswith("CE"):
        return None

    mic = (first_text(venue, "Id") or "").upper()
    lei = (text := (issuer.text.strip() if issuer is not None and issuer.text else "")).upper()
    full_name = first_text(general, "FullNm")
    short_name = first_text(general, "ShrtNm")
    reference_mic = (first_text(technical, "RlvntTradgVn") or "").upper() or None
    notional_currency = (first_text(general, "NtnlCcy") or "").upper() or None
    validity_from = first_text(direct_child(technical, "PblctnPrd"), "FrDt")
    first_trade = first_text(venue, "FrstTradDt")
    admission_request = first_text(venue, "ReqForAdmssnDt")
    termination = first_text(venue, "TermntnDt")

    if not ISIN_RE.fullmatch(isin):
        raise EsmaSourceError(f"Invalid ISIN in ESMA bulk record: {isin!r}")
    if not MIC_RE.fullmatch(mic):
        raise EsmaSourceError(f"Invalid trading MIC for {isin}: {mic!r}")
    if not LEI_RE.fullmatch(lei):
        raise EsmaSourceError(f"Invalid/missing issuer LEI for {isin}/{mic}: {lei!r}")
    if not cfi or not full_name:
        raise EsmaSourceError(f"Missing CFI/full name for {isin}/{mic}")
    if not validity_from:
        raise EsmaSourceError(f"Missing publication validity start for {isin}/{mic}")
    parse_date(validity_from)
    parse_date(first_trade)
    parse_date(admission_request)
    termination_date = parse_date(termination)

    # FULINS is the complete current reference-data snapshot. A termination
    # date already in the past contradicts that current-snapshot status, so
    # keep the listing visible but do not certify it as active.
    state = "unknown" if termination_date and termination_date < as_of_date else "active"
    label = (
        "Présent dans le fichier complet ESMA"
        if state == "active"
        else "Date de fin antérieure à la date du fichier : statut à contrôler"
    )

    return {
        "isin": isin,
        "mic": mic,
        "referenceMic": reference_mic,
        "issuerLei": lei,
        "fullName": full_name,
        "shortName": short_name,
        "cfiCode": cfi,
        "notionalCurrency": notional_currency,
        "statusCode": "FULINS",
        "statusLabel": label,
        "state": state,
        "validFromDate": validity_from,
        "tradingStartDate": first_trade,
        "admissionRequestDate": admission_request,
        "tradingTerminationDate": termination,
        "publicationDate": source["publicationDate"],
        "sourceFile": source["fileName"],
        "sourceChecksum": source["checksum"],
    }


def fetch_json(url: str) -> dict[str, Any]:
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            payload = json.loads(response.read())
    except Exception as exc:
        raise EsmaSourceError(f"Failed to query ESMA file index: {exc}") from exc
    if not isinstance(payload.get("response", {}).get("docs"), list):
        raise EsmaSourceError("Unrecognized ESMA file index response.")
    return payload


def fetch_latest_full_file() -> tuple[list[dict[str, str]], dict[str, Any]]:
    query = urllib.parse.urlencode({
        "q": "*",
        "fq": "publication_date:[NOW-30DAYS TO NOW]",
        "wt": "json",
        "rows": "1000",
        "start": "0",
        "sort": "publication_date desc",
        "fl": "file_name,download_link,publication_date,file_type,checksum,checksum_type",
    })
    payload = fetch_json(INDEX_URL + "?" + query)
    docs = payload["response"]["docs"]
    full_files = [
        item for item in docs
        if str(item.get("file_type", "")).upper() == "FULINS"
        and str(item.get("file_name", "")).startswith("FULINS_C_")
    ]
    if not full_files:
        raise EsmaSourceError("No current FULINS_C file found in the last 30 days.")

    latest_publication = max(str(item.get("publication_date", "")) for item in full_files)
    selected = [
        item for item in full_files
        if str(item.get("publication_date", "")) == latest_publication
    ]
    selected.sort(key=lambda item: str(item.get("file_name", "")))

    parts: list[tuple[int, int]] = []
    normalized: list[dict[str, str]] = []
    for item in selected:
        file_name = str(item.get("file_name", ""))
        match = re.search(r"_(\d+)of(\d+)\.zip$", file_name)
        if not match:
            raise EsmaSourceError(f"Unexpected full-file part name: {file_name}")
        parts.append((int(match.group(1)), int(match.group(2))))
        link = str(item.get("download_link", ""))
        if not link.startswith(DOWNLOAD_BASE):
            raise EsmaSourceError(f"Unexpected ESMA download URL: {link}")
        checksum = str(item.get("checksum", "")).lower()
        if not re.fullmatch(r"[a-f0-9]{32}", checksum):
            raise EsmaSourceError(f"Missing/unrecognized MD5 checksum for {file_name}")
        normalized.append({
            "fileName": file_name,
            "downloadLink": link,
            "publicationDate": latest_publication,
            "checksum": checksum,
        })

    expected_parts = parts[0][1]
    if (
        len(parts) != expected_parts
        or any(total != expected_parts for _, total in parts)
        or {part for part, _ in parts} != set(range(1, expected_parts + 1))
    ):
        raise EsmaSourceError(f"FULINS_C split set is incomplete: {parts}")
    return normalized, payload["response"]


def download_and_parse_file(file_info: dict[str, str], as_of_date: dt.date) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    request = urllib.request.Request(
        file_info["downloadLink"],
        headers={"User-Agent": USER_AGENT, "Accept": "application/zip,application/octet-stream"},
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            raw = response.read()
    except Exception as exc:
        raise EsmaSourceError(f"Unable to download {file_info['fileName']}: {exc}") from exc

    checksum = hashlib.md5(raw).hexdigest()
    if checksum != file_info["checksum"]:
        raise EsmaSourceError(
            f"Checksum mismatch for {file_info['fileName']}: {checksum} != {file_info['checksum']}"
        )

    try:
        archive = zipfile.ZipFile(__import__("io").BytesIO(raw))
    except zipfile.BadZipFile as exc:
        raise EsmaSourceError(f"Invalid ZIP archive: {file_info['fileName']}") from exc
    xml_names = [name for name in archive.namelist() if name.lower().endswith(".xml")]
    if len(xml_names) != 1:
        raise EsmaSourceError(f"Expected one XML document in {file_info['fileName']}, got {xml_names}")

    source = {
        "fileName": file_info["fileName"],
        "checksum": checksum,
        "publicationDate": file_info["publicationDate"],
    }
    listings: list[dict[str, Any]] = []
    with archive.open(xml_names[0]) as xml_source:
        for _, element in ET.iterparse(xml_source, events=("end",)):
            if local_name(element.tag) != "RefData":
                continue
            listing = parse_ref_data(element, as_of_date, source)
            if listing is not None:
                listings.append(listing)
            element.clear()

    return listings, {
        "fileName": file_info["fileName"],
        "zipBytes": len(raw),
        "checksum": checksum,
        "checksumMatchesIndex": True,
        "xmlFile": xml_names[0],
        "ceReferenceRecords": len(listings),
    }


def write_snapshot(listings: list[dict[str, Any]], output_dir: Path, source_files: list[dict[str, Any]], retrieved_at: str) -> dict[str, Any]:
    by_pair: dict[tuple[str, str], dict[str, Any]] = {}
    lei_by_isin: dict[str, str] = {}
    mic_counts_by_isin: collections.Counter[str] = collections.Counter()
    by_shard: dict[str, dict[str, dict[str, Any]]] = collections.defaultdict(dict)

    for listing in listings:
        pair = (listing["isin"], listing["mic"])
        if pair in by_pair:
            raise EsmaSourceError(f"Duplicate ISIN/MIC pair in FULINS_C: {pair}")
        by_pair[pair] = listing
        previous_lei = lei_by_isin.setdefault(listing["isin"], listing["issuerLei"])
        if previous_lei != listing["issuerLei"]:
            raise EsmaSourceError(
                f"Conflicting issuer LEI for ISIN {listing['isin']}: {previous_lei} vs {listing['issuerLei']}"
            )
        mic_counts_by_isin[listing["isin"]] += 1
        shard = shard_for_isin(listing["isin"])
        instrument = by_shard[shard].get(listing["isin"])
        metadata = {
            "fullName": listing["fullName"],
            "shortName": listing["shortName"],
            "cfiCode": listing["cfiCode"],
            "notionalCurrency": listing["notionalCurrency"],
        }
        if instrument is None:
            instrument = {
                "issuerLei": listing["issuerLei"],
                "metadataCounts": {key: collections.Counter() for key in metadata},
                "listings": [],
            }
            by_shard[shard][listing["isin"]] = instrument
        for key, value in metadata.items():
            instrument["metadataCounts"][key][value] += 1
        instrument["listings"].append({
            "mic": listing["mic"],
            "referenceMic": listing["referenceMic"],
            "statusCode": listing["statusCode"],
            "statusLabel": listing["statusLabel"],
            "state": listing["state"],
            "validFromDate": listing["validFromDate"],
            "tradingStartDate": listing["tradingStartDate"],
            "admissionRequestDate": listing["admissionRequestDate"],
            "tradingTerminationDate": listing["tradingTerminationDate"],
            "_metadata": metadata,
        })

    if not by_pair or not lei_by_isin:
        raise EsmaSourceError("No validated CE reference rows found in FULINS_C.")

    output_dir.mkdir(parents=True, exist_ok=True)
    shard_dir = output_dir / "shards"
    shard_dir.mkdir(parents=True, exist_ok=True)
    shard_manifest: dict[str, dict[str, Any]] = {}
    total_shard_bytes = 0

    metadata_keys = ("fullName", "shortName", "cfiCode", "notionalCurrency")
    for shard, items in sorted(by_shard.items()):
        for instrument in items.values():
            for key in metadata_keys:
                counts = instrument.pop("metadataCounts")[key] if key == metadata_keys[0] else instrument["metadataCounts"][key]
                non_empty = [(value, count) for value, count in counts.items() if value is not None]
                common_value = sorted(non_empty, key=lambda item: (-item[1], str(item[0])))[0][0] if non_empty else None
                instrument[key] = common_value
                for listing in instrument["listings"]:
                    value = listing["_metadata"][key]
                    if value != common_value:
                        listing[key + "Override"] = value
            for listing in instrument["listings"]:
                listing.pop("_metadata", None)
            instrument["listings"].sort(key=lambda row: row["mic"])
        payload = {
            "schemaVersion": 1,
            "items": dict(sorted(items.items())),
        }
        path = shard_dir / f"{shard}.json"
        encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")
        if len(encoded) > MAX_STATIC_ASSET_BYTES:
            raise EsmaSourceError(f"Static asset shard {path.name} exceeds 25 MiB: {len(encoded)} bytes")
        path.write_bytes(encoded)
        total_shard_bytes += len(encoded)
        shard_manifest[shard] = {
            "path": f"/esma/shards/{path.name}",
            "isinCount": len(items),
            "listingCount": sum(len(item["listings"]) for item in items.values()),
            "byteSize": len(encoded),
            "sha256": hashlib.sha256(encoded).hexdigest(),
        }

    source_files_info = [
        {
            "fileName": item["fileName"],
            "publicationDate": item["publicationDate"],
            "checksum": item["checksum"],
        }
        for item in source_files
    ]
    cfi_counts = dict(collections.Counter(row["cfiCode"] for row in listings))
    manifest = {
        "schemaVersion": 1,
        "status": "complete",
        "source": "ESMA FIRDS public reference-data bulk",
        "coverage": "Current FIRDS reference records in the CFI C full file, filtered to CFI codes beginning CE. MiFIR scope only.",
        "retrievedAt": retrieved_at,
        "snapshotDate": source_files[0]["publicationDate"][:10],
        "snapshotFiles": source_files_info,
        "distinctIsinCount": len(lei_by_isin),
        "listingCount": len(by_pair),
        "distinctIssuerLeiCount": len(set(lei_by_isin.values())),
        "listingCountsWithMultipleMics": sum(
            1 for count in mic_counts_by_isin.values() if count > 1
        ),
        "cfiCodeCounts": dict(sorted(cfi_counts.items())),
        "totalShardBytes": total_shard_bytes,
        "shardCount": len(shard_manifest),
        "shards": shard_manifest,
        "limitations": [
            "The ESMA file provides no exchange ticker and no transaction currency.",
            "NtnlCcy is the notional currency and is not the trading currency.",
            "This is a weekly full snapshot; daily DLTINS and FULCAN updates are not applied by this generator.",
            "The dataset covers FIRDS/MiFIR reporting scope, not every global listing or every broker instrument.",
        ],
    }
    manifest_path = output_dir / "index.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def build_snapshot(output_dir: Path) -> dict[str, Any]:
    retrieved_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    source_files, _ = fetch_latest_full_file()
    publication_date = parse_date(source_files[0]["publicationDate"])
    assert publication_date is not None
    listings: list[dict[str, Any]] = []
    file_audits: list[dict[str, Any]] = []
    for file_info in source_files:
        parsed, audit = download_and_parse_file(file_info, publication_date)
        listings.extend(parsed)
        file_audits.append(audit)

    manifest = write_snapshot(listings, output_dir, source_files, retrieved_at)
    manifest["sourceFileAudits"] = file_audits
    (output_dir / "index.json").write_text(
        json.dumps(manifest, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        manifest = build_snapshot(args.output_dir)
    except EsmaSourceError as exc:
        print(f"ESMA snapshot failed closed: {exc}", file=sys.stderr)
        return 2
    print(json.dumps({
        "status": manifest["status"],
        "snapshotDate": manifest["snapshotDate"],
        "distinctIsinCount": manifest["distinctIsinCount"],
        "listingCount": manifest["listingCount"],
        "distinctIssuerLeiCount": manifest["distinctIssuerLeiCount"],
        "shardCount": manifest["shardCount"],
        "totalShardBytes": manifest["totalShardBytes"],
        "sourceFileAudits": manifest.get("sourceFileAudits", []),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
