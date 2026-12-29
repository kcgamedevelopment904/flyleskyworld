import unittest
from pathlib import Path
import importlib.util

SCRIPT = Path("scripts/download-sai-kung-official-map.py")
SPEC = importlib.util.spec_from_file_location("sai_kung_downloader", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class SaiKungDownloaderTests(unittest.TestCase):
    def test_initial_bbox_is_valid(self):
        MODULE.validate_bbox({
            "west": 114.255, "south": 22.368,
            "east": 114.290, "north": 22.395,
        })

    def test_rejects_inverted_bbox(self):
        with self.assertRaises(ValueError):
            MODULE.validate_bbox({
                "west": 114.290, "south": 22.368,
                "east": 114.255, "north": 22.395,
            })

    def test_arcgis_query_uses_wgs84_envelope_and_sheet_fields(self):
        url = MODULE.arcgis_envelope_query_url(
            "https://example.invalid/FeatureServer/0",
            {"west": 114.255, "south": 22.368, "east": 114.290, "north": 22.395},
        )
        self.assertIn("/query?", url)
        self.assertIn("geometryType=esriGeometryEnvelope", url)
        self.assertIn("inSR=4326", url)
        self.assertIn("SHEETNO", url)
        self.assertIn("GML", url)

    def test_safe_name_does_not_allow_path_traversal(self):
        self.assertNotIn("/", MODULE.safe_name("../../Sai Kung"))
        self.assertNotIn("\\", MODULE.safe_name("Sai\\Kung"))

    def test_pinned_hongkong_post_ca_fingerprints_are_sha256(self):
        self.assertEqual(len(MODULE.HKMS_TRUST_CERTIFICATES), 2)
        for _label, url, fingerprint in MODULE.HKMS_TRUST_CERTIFICATES:
            self.assertTrue(url.startswith("https://www1.ecert.gov.hk/"))
            self.assertEqual(len(fingerprint), 64)
            self.assertTrue(all(ch in "0123456789ABCDEF" for ch in fingerprint))

    def test_rejects_invalid_ca_pem(self):
        with self.assertRaises(RuntimeError):
            MODULE.certificate_sha256_from_pem(b"not a PEM certificate")

    def test_extension_detection(self):
        self.assertEqual(MODULE.extension_for_url("https://example.test/data.kmz"), ".kmz")
        self.assertEqual(MODULE.extension_for_url("https://example.test/file"), ".bin")


if __name__ == "__main__":
    unittest.main()
