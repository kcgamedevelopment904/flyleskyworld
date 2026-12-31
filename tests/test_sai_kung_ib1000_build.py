import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT = Path("scripts/build-sai-kung-ib1000.py")
SPEC = importlib.util.spec_from_file_location("sai_kung_ib1000", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

class IB1000BuilderTests(unittest.TestCase):
    def test_has_thirty_two_unique_output_layers(self):
        self.assertEqual(len(MODULE.LAYERS), 32)
        names = [layer[2] for layer in MODULE.LAYERS]
        self.assertEqual(len(names), len(set(names)))

    def test_selects_requested_sheets_and_rejects_missing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for name in ("8-SW-11A", "8-SW-11B", "8-SW-12A"):
                (root / f"{name}.gml").write_bytes(b"placeholder")
            selected = MODULE.select_payloads(root, ["8-SW-11B", "8-SW-11A"])
            self.assertEqual([p.stem for p in selected], ["8-SW-11A", "8-SW-11B"])
            with self.assertRaisesRegex(RuntimeError, "8-SW-11C"):
                MODULE.select_payloads(root, ["8-SW-11C"])

    def test_contour_and_spot_height_use_official_z_values(self):
        import geopandas as gpd
        from shapely.geometry import LineString, Point
        contours = gpd.GeoDataFrame({"CONTOURHEIGHT": [22.0]}, geometry=[LineString([(1, 2), (3, 4)])], crs="EPSG:2326")
        converted = MODULE.assign_elevation_z(contours, "Contour")
        self.assertEqual(list(converted.geometry.iloc[0].coords)[0][2], 22.0)
        spots = gpd.GeoDataFrame({"HEIGHTVALUE": [18.5]}, geometry=[Point(1, 2)], crs="EPSG:2326")
        converted_spots = MODULE.assign_elevation_z(spots, "SpotHeight")
        self.assertEqual(converted_spots.geometry.iloc[0].z, 18.5)

    def test_projected_clip_is_positive_metric_rectangle(self):
        clip = MODULE.priority_clip({"west":114.255,"south":22.368,"east":114.290,"north":22.395})
        minx, miny, maxx, maxy = clip.bounds
        self.assertGreater(maxx-minx, 1000)
        self.assertGreater(maxy-miny, 1000)

    def test_normalises_geometry_collection_by_dimension(self):
        from shapely.geometry import GeometryCollection, LineString, Point
        source = GeometryCollection([Point(1,2), LineString([(0,0),(1,1)])])
        result = MODULE.geometry_of_dimension(source, "line")
        self.assertIn(result.geom_type, ("LineString", "MultiLineString"))

    def test_blocks_zip_path_traversal(self):
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp)/"unsafe.zip"
            target = Path(temp)/"out"
            target.mkdir()
            with zipfile.ZipFile(archive,"w") as zf:
                zf.writestr("../escape.txt", "bad")
            with zipfile.ZipFile(archive) as zf:
                with self.assertRaises(RuntimeError):
                    MODULE.safe_extract(zf,target)

if __name__ == "__main__":
    unittest.main()
