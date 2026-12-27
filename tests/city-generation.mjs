import assert from 'node:assert/strict';
import { generateProceduralBuildings } from '../src/city-generation.js';

const identity = (x, z) => ({ lat: x, lon: z });
const roads = [
  { ax: 0, az: 400, bx: 800, bz: 400, w: 10 },
  { ax: 400, az: 0, bx: 400, bz: 800, w: 8 },
  { ax: 0, az: 0, bx: 0, bz: 0, w: 6 }
];

const first = generateProceduralBuildings(roads, 0, 0, identity);
const second = generateProceduralBuildings(roads, 0, 0, identity);
assert.deepEqual(first, second, 'same chunk and roads must generate identical buildings');
assert.ok(first.length > 0, 'valid roads should produce fallback buildings');
assert.ok(first.length <= 70, 'default building budget must never be exceeded');
assert.ok(first.every(b => b.procedural && b.p.length === 4 && b.p.every(p => p.length === 2)), 'every generated building has a valid quadrilateral footprint');
assert.ok(first.every(b => Number.isFinite(b.h) && b.h >= 8 && b.h < 46), 'generated heights stay within the documented fallback range');

const capped = generateProceduralBuildings(roads, 0, 0, identity, { maxBuildings: 7 });
assert.equal(capped.length, 7, 'custom building budget is enforced exactly');
assert.equal(generateProceduralBuildings(roads, 0, 0, identity, { maxBuildings: 0 }).length, 0, 'zero budget returns no buildings');
assert.notDeepEqual(first, generateProceduralBuildings(roads, 1, 0, identity), 'different chunks receive distinct deterministic layouts');

for (const building of first) {
  const xs = building.p.map(p => p[0]), zs = building.p.map(p => p[1]);
  assert.ok(xs.every(Number.isFinite) && zs.every(Number.isFinite), 'footprint coordinates are finite');
}
console.log('City generation checks passed: deterministic, bounded, valid footprints, and chunk-specific layouts.');

import { projectBuildingFootprint } from '../src/building-footprints.js';
const footprintCheck = projectBuildingFootprint({ p: [[22,114],[22,114.001],[22.001,114.001],[22.001,114],[22,114]] }, (lat,lon)=>({x:lon*100000,z:lat*100000}));
assert.ok(footprintCheck && footprintCheck.points.length===4, 'mapped Sai Kung building outline is retained');

import { prioritizeSaiKungBuildings } from '../src/city-generation.js';
const priorityBuildings = [
  { id: 'edge', h: 60, p: [[22.39,114.28],[22.3901,114.28],[22.3901,114.2801]] },
  { id: 'centre-low', h: 8, p: [[22.3815,114.273],[22.3816,114.273],[22.3816,114.2731]] },
  { id: 'centre-tall', h: 40, p: [[22.3815,114.273],[22.3816,114.273],[22.3816,114.2731]] }
];
const priorityResult = prioritizeSaiKungBuildings(priorityBuildings, (lat,lon)=>({x:lon*100000,z:lat*100000}));
assert.deepEqual(priorityResult.map(b=>b.id), ['centre-tall','centre-low','edge'], 'town-centre buildings are prioritised, with taller buildings first on ties');
