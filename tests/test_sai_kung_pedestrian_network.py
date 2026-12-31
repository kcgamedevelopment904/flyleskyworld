import importlib.util
import pathlib
import unittest
p=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'build-sai-kung-pedestrian-network.py'
spec=importlib.util.spec_from_file_location('ped_builder',p)
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
class PedestrianBuilderTests(unittest.TestCase):
    def test_bounding_box_clip(self):
        self.assertEqual(mod.clip(-10,0,10,0,-5,-5,5,5),(0.25,0.75))
        self.assertIsNone(mod.clip(-10,8,10,8,-5,-5,5,5))
    def test_chunk_split_preserves_z(self):
        parts=list(mod.pieces([-10,0,20],[10,0,24],0,1))
        self.assertEqual([p[:2] for p in parts],[(-1,0),(0,0)])
        self.assertAlmostEqual(parts[0][2][2],20)
        self.assertAlmostEqual(parts[1][3][2],24)
    def test_attribute_names_are_case_insensitive(self):
        self.assertEqual(mod.val({'FeatureType':12},'featuretype'),12)
if __name__=='__main__':unittest.main()