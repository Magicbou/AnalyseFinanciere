import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from esma_firds_bulk import EsmaSourceError, parse_ref_data, shard_for_isin, write_snapshot


SOURCE = {
    "fileName": "FULINS_C_20261128_01of01.zip",
    "checksum": "0" * 32,
    "publicationDate": "2026-11-28T00:00:00Z",
}


def ref_data(
    isin="IE000XZSV718",
    mic="XLON",
    cfi="CEOIES",
    lei="549300F1TODGOV4WQV40",
    termination="9999-12-31T22:00:00Z",
    full_name="SPDR S&amp;P 500 UCITS ETF",
):
    return f"""
    <RefData xmlns="urn:iso:std:iso:20022:tech:xsd:auth.017.001.02">
      <FinInstrmGnlAttrbts>
        <Id>{isin}</Id>
        <FullNm>{full_name}</FullNm>
        <ShrtNm>SPDR S&amp;P 500 ETF</ShrtNm>
        <ClssfctnTp>{cfi}</ClssfctnTp>
        <NtnlCcy>USD</NtnlCcy>
      </FinInstrmGnlAttrbts>
      <Issr>{lei}</Issr>
      <TradgVnRltdAttrbts>
        <Id>{mic}</Id>
        <FrstTradDt>2012-01-01T08:00:00Z</FrstTradDt>
        <TermntnDt>{termination}</TermntnDt>
      </TradgVnRltdAttrbts>
      <TechAttrbts>
        <PblctnPrd><FrDt>2026-11-28</FrDt></PblctnPrd>
        <RlvntTradgVn>XETA</RlvntTradgVn>
      </TechAttrbts>
    </RefData>
    """


class EsmaFirdsBulkTests(unittest.TestCase):
    def parse(self, xml):
        import xml.etree.ElementTree as ET
        return parse_ref_data(ET.fromstring(xml), date(2026, 11, 28), SOURCE)

    def test_extracts_the_official_isin_mic_and_issuer_fields(self):
        listing = self.parse(ref_data())
        self.assertEqual(listing["isin"], "IE000XZSV718")
        self.assertEqual(listing["mic"], "XLON")
        self.assertEqual(listing["referenceMic"], "XETA")
        self.assertEqual(listing["issuerLei"], "549300F1TODGOV4WQV40")
        self.assertEqual(listing["cfiCode"], "CEOIES")
        self.assertEqual(listing["notionalCurrency"], "USD")
        self.assertNotIn("ticker", listing)
        self.assertNotIn("tradingCurrency", listing)
        self.assertEqual(listing["state"], "active")

    def test_filters_non_ce_instruments(self):
        self.assertIsNone(self.parse(ref_data(cfi="RWSNPA")))

    def test_rejects_invalid_lei(self):
        with self.assertRaises(EsmaSourceError):
            self.parse(ref_data(lei="NOT-A-LEI"))

    def test_past_termination_is_not_certified_as_active(self):
        listing = self.parse(ref_data(termination="2026-11-27T23:59:59Z"))
        self.assertEqual(listing["state"], "unknown")

    def test_shard_key_is_stable_and_two_hex_characters(self):
        first = shard_for_isin("IE000XZSV718")
        self.assertEqual(first, shard_for_isin("IE000XZSV718"))
        self.assertRegex(first, r"^[0-9a-f]{2}$")

    def test_writes_manifest_and_sharded_listing_files(self):
        import xml.etree.ElementTree as ET
        rows = [
            parse_ref_data(ET.fromstring(ref_data(mic="XLON")), date(2026, 11, 28), SOURCE),
            parse_ref_data(ET.fromstring(ref_data(mic="XAMS")), date(2026, 11, 28), SOURCE),
            parse_ref_data(ET.fromstring(ref_data(mic="XPAR", full_name="Alternative market name")), date(2026, 11, 28), SOURCE),
        ]
        rows = [row for row in rows if row]
        with tempfile.TemporaryDirectory() as tmp:
            manifest = write_snapshot(rows, Path(tmp), [SOURCE], "2026-11-29T10:00:00Z")
            saved = json.loads((Path(tmp) / "index.json").read_text(encoding="utf-8"))
            shard = shard_for_isin("IE000XZSV718")
            shard_payload = json.loads((Path(tmp) / "shards" / f"{shard}.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["distinctIsinCount"], 1)
            self.assertEqual(manifest["listingCount"], 3)
            self.assertEqual(manifest["listingCountsWithMultipleMics"], 1)
            self.assertEqual(saved["status"], "complete")
            instrument = shard_payload["items"]["IE000XZSV718"]
            self.assertEqual(len(instrument["listings"]), 3)
            self.assertEqual(instrument["fullName"], "SPDR S&P 500 UCITS ETF")
            alternative = next(row for row in instrument["listings"] if row["mic"] == "XPAR")
            self.assertEqual(alternative["fullNameOverride"], "Alternative market name")
            self.assertNotIn("fullNameOverride", next(row for row in instrument["listings"] if row["mic"] == "XLON"))
            self.assertEqual(shard_payload["items"]["IE000XZSV718"]["issuerLei"], "549300F1TODGOV4WQV40")
            self.assertLessEqual((Path(tmp) / "shards" / f"{shard}.json").stat().st_size, 25 * 1024 * 1024)

    def test_rejects_duplicate_isin_mic_pairs(self):
        import xml.etree.ElementTree as ET
        row = parse_ref_data(ET.fromstring(ref_data()), date(2026, 11, 28), SOURCE)
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(EsmaSourceError):
                write_snapshot([row, row], Path(tmp), [SOURCE], "2026-11-29T10:00:00Z")

    def test_rejects_conflicting_issuer_leis_for_one_isin(self):
        import xml.etree.ElementTree as ET
        first = parse_ref_data(ET.fromstring(ref_data(mic="XLON")), date(2026, 11, 28), SOURCE)
        second = parse_ref_data(
            ET.fromstring(ref_data(mic="XAMS", lei="549300F1TODGOV4WQV41")),
            date(2026, 11, 28),
            SOURCE,
        )
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(EsmaSourceError):
                write_snapshot([first, second], Path(tmp), [SOURCE], "2026-11-29T10:00:00Z")


if __name__ == "__main__":
    unittest.main()
