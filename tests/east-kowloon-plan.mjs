import assert from 'node:assert/strict';
import {
  EAST_KOWLOON_REGIONS,
  getEastKowloonRegion,
  eastKowloonBuildingBudget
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
console.log('East Kowloon plan tests passed.');
