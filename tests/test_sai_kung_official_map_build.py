import importlib.util
import unittest
from pathlib import Path
from shapely.geometry import Point, box

SCRIPT = Path("scripts/build-sai-kung-official-map.py")
SPEC = importlib.util.spec_from_file_location("sai_kung_map_builder", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class SaiKungMapBuilderTests(unittest.TestCase):
    def test_dms_to_decimal(self):
        self.assertAlmostEqual(MODULE.dms_to_decimal("22-23-1"), 22.3836111111, places=8)

    def test_html_traffic_aid_attributes(self):
        description = "<table><tr><td>Feature ID</td><td>1234</td></tr><tr><td>Line Type</td><td>RM1178</td></tr></table>"
        result = MODULE.html_description_properties(description)
        self.assertEqual(result["Feature ID"], "1234")
        self.assertEqual(result["Line Type"], "RM1178")

    def test_fallback_scope_includes_only_declared_windows(self):
        windows = {
            "town": (114.255, 22.368, 114.290, 22.395),
            "tko": (114.220, 22.280, 114.300, 22.350),
        }
        self.assertTrue(MODULE.point_in_scope(Point(114.27, 22.381), None, windows))
        self.assertTrue(MODULE.point_in_scope(Point(114.26, 22.30), None, windows))
        self.assertFalse(MODULE.point_in_scope(Point(114.10, 22.40), None, windows))

    def test_official_polygon_scope(self):
        district = box(114.2, 22.2, 114.4, 22.5)
        self.assertTrue(MODULE.point_in_scope(Point(114.27, 22.38), district, None))
        self.assertFalse(MODULE.point_in_scope(Point(114.1, 22.38), district, None))

    def test_official_road_marking_semantics(self):
        self.assertEqual(MODULE.road_marking_style("RM1001")["semantic_type"], "double_white_line_continuous_continuous")
        self.assertEqual(MODULE.road_marking_style("RM1002")["render_style"], "parallel_pair_solid_broken")
        self.assertEqual(MODULE.road_marking_style("RM1003")["semantic_type"], "double_white_line_broken_continuous")
        self.assertEqual(MODULE.road_marking_style("RM1003")["render_style"], "parallel_pair_broken_solid")
        self.assertEqual(MODULE.road_marking_style("RM1004")["semantic_type"], "double_white_line_continuous_continuous")
        self.assertEqual(MODULE.road_marking_style("RM1040")["semantic_type"], "double_yellow_line")
        self.assertEqual(MODULE.road_marking_style("RM1104")["semantic_type"], "centre_line")
        self.assertEqual(MODULE.road_marking_style("RM1109")["semantic_type"], "carriageway_edge_line")
        self.assertEqual(MODULE.road_marking_style("RM1041")["semantic_type"], "single_yellow_line_part_time_no_stopping")

    def test_unknown_road_marking_code_is_not_guessed(self):
        style = MODULE.road_marking_style("RM9999")
        self.assertEqual(style["semantic_type"], "official_code_unmapped")
        self.assertIsNone(style["display_color"])


if __name__ == "__main__":
    unittest.main()
