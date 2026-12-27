import assert from 'node:assert/strict';
import {
  EAST_KOWLOON_REGIONS,
  getEastKowloonRegion,
  eastKowloonBuildingBudget,
  eastKowloonBuildingPriority,
  prioritizeEastKowloonBuildings
} from '../src/east-kowloon-plan.js';

assert.equal(EAST_KOWLOON_REGIONS.length, 4);
assert.deepEqual(EAST_KOWLOON_REGIONS.map(r => r.part), [1, 2, 3, 4]);
assert.equal(getEastKowloonRegion(22.32, 114.205)?.id, 'kai-tak');
assert.equal(getEastKowloonRegion(22.32, 114.24)?.id, 'kowloon-bay');
assert.equal(getEastKowloonRegion(22.30, 114.24)?.id, 'kwun-tong');
assert.equal(getEastKowloonRegion(22.35, 114.20)?.id, 'wong-tai-sin');
assert.equal(getEastKowloonRegion(22.32, 114.22)?.id, 'kowloon-bay');
assert.equal(getEastKowloonRegion(0, 0), null);

assert.equal(eastKowloonBuildingBudget(720, 22.32, 114.205), 972);
assert.equal(eastKowloonBuildingBudget(720, 22.32, 114.22), 900);
assert.equal(eastKowloonBuildingBudget(720, 22.30, 114.24), 720);
assert.throws(() => eastKowloonBuildingBudget(-1, 22.32, 114.205), RangeError);

const ordinaryTower = { name: 'Unnamed Tower', t: 'commercial', h: 150, levels: 45, priority: 0,
  p: [[22.326, 114.210], [22.326, 114.211], [22.327, 114.211]] };
const kaiTakStadium = { name: '啟德主場館', t: 'sports', h: 22, levels: 7, priority: 90,
  p: [[22.320, 114.200], [22.320, 114.201], [22.321, 114.201]] };
const ordered = prioritizeEastKowloonBuildings(
  [ordinaryTower, kaiTakStadium],
  22.325,
  114.20
);
assert.equal(ordered[0], kaiTakStadium, 'named Kai Tak sports landmark should be prioritised');
assert.ok(eastKowloonBuildingPriority(kaiTakStadium) > eastKowloonBuildingPriority(ordinaryTower));
const nonKaiTak = [
  { ...ordinaryTower, p: [[22.320, 114.238], [22.320, 114.239], [22.321, 114.239]] },
  { name: 'Industrial Block', t: 'industrial', h: 10, levels: 3, priority: 18,
    p: [[22.321, 114.238], [22.321, 114.239], [22.322, 114.239]] }
];
assert.equal(
  prioritizeEastKowloonBuildings(nonKaiTak, 22.32, 114.24),
  nonKaiTak,
  'other East Kowloon parts retain their source ordering until their own phase'
);
const boundaryChunkBuildings = [
  ordinaryTower,
  { ...kaiTakStadium, p: [[22.31, 114.20], [22.31, 114.201], [22.311, 114.201]] }
];
const boundaryOrdered = prioritizeEastKowloonBuildings(boundaryChunkBuildings, 22.30, 114.20);
assert.equal(boundaryOrdered[0], boundaryChunkBuildings[1], 'Kai Tak footprints remain prioritised in a chunk whose centre lies just outside the envelope');
console.log('East Kowloon plan tests passed.');
