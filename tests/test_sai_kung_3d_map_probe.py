import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path("scripts/probe-sai-kung-3d-map.py")
SPEC = importlib.util.spec_from_file_location("sai_kung_3d_probe", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

class ThreeDMapProbeTests(unittest.TestCase):
    def test_accepts_only_official_https_gltf_sheet_url(self):
        self.assertTrue(MODULE.safe_official_download_url(
            "https://download.map.gov.hk/api/3d-zip/GLTF/8-SW-11D.zip?key=public", "8-SW-11D"
        ))

    def test_rejects_other_host_or_sheet(self):
        self.assertFalse(MODULE.safe_official_download_url(
            "https://example.com/api/3d-zip/GLTF/8-SW-11D.zip?key=x", "8-SW-11D"
        ))
        self.assertFalse(MODULE.safe_official_download_url(
            "https://download.map.gov.hk/api/3d-zip/GLTF/8-SW-11C.zip?key=x", "8-SW-11D"
        ))
        self.assertFalse(MODULE.safe_official_download_url(
            "http://download.map.gov.hk/api/3d-zip/GLTF/8-SW-11D.zip?key=x", "8-SW-11D"
        ))

if __name__ == "__main__":
    unittest.main()
