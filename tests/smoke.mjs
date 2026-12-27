import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const engine = read('../hk-map-3d.js');
const data = read('../world-map-data.js');
const p1 = read('../src/p1.js');
const p2 = read('../src/p2.js');
const p4 = read('../src/p4.js');

for (const [name, source] of [['engine', engine], ['src/p1', p1]]) {
  assert.match(source, /const ACTIVE_DEM_ZOOM = Math\.max\(15, DEM_TERRAIN_ZOOM\)/, name + ': high-detail DEM floor');
  assert.match(source, /function elevationTileXY\(lat, lon, z = ACTIVE_DEM_ZOOM\)/, name + ': tile index uses shared zoom');
  assert.match(source, /async function loadElevationTile\(x, y, z = ACTIVE_DEM_ZOOM\)/, name + ': tile loader uses shared zoom');
  assert.match(source, /Bilinear interpolation|Bilinear interpolation smooths/, name + ': bilinear DEM sampling');
  assert.match(source, /loadElevationNeighborhood\(lat, lon, radius = 2\)/, name + ': surrounding tile coverage');
}
assert.match(data, /export const DEM_TERRAIN_URL = 'https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium/);
assert.match(engine, /const seg = G\.touch \? \(G\.quality === 'ultra' \? 192 : 128\) : \(G\.quality === 'ultra' \? 320 : 192\)/);
assert.match(p4, /const seg = G\.touch \? \(G\.quality === 'ultra' \? 192 : 128\) : \(G\.quality === 'ultra' \? 320 : 192\)/);
assert.match(engine, /terrainMesh\.material\.dispose\(\)/);
assert.match(p4, /terrainMesh\.material\.dispose\(\)/);
assert.match(engine, /const edgePos = \[\], edgeIdx = \[\]/);
assert.match(p2, /const edgePos = \[\], edgeIdx = \[\]/);
assert.match(engine, /Wide carriageways receive broken white lane separators|if \(s\.w >= 12\)/);
assert.match(p2, /if \(s\.w >= 12\)/);
console.log('FLYLE smoke checks passed: DEM, terrain LOD, resource cleanup, and road markings.');
