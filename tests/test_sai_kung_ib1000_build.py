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
    def test_has_twenty_unique_output_layers(self):
        self.assertEqual(len(MODULE.LAYERS), 20)
        names = [layer[2] for layer in MODULE.LAYERS]
        self.assertEqual(len(names), len(set(names)))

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
