import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const engine = read('../hk-map-3d.js');
const data = read('../world-map-data.js');
const p1 = read('../src/p1.js');
const p2 = read('../src/p2.js');
const p4 = read('../src/p4.js');
const streetscape = read('../src/saikung-streetscape.js');

for (const [name, source] of [['engine', engine], ['src/p1', p1]]) {
  assert.match(source, /const ACTIVE_DEM_ZOOM = Math\.max\(15, DEM_TERRAIN_ZOOM\)/, name + ': high-detail DEM floor');
  assert.match(source, /function elevationTileXY\(lat, lon, z = ACTIVE_DEM_ZOOM\)/, name + ': tile index uses shared zoom');
  assert.match(source, /async function loadElevationTile\(x, y, z = ACTIVE_DEM_ZOOM\)/, name + ': tile loader uses shared zoom');
  assert.match(source, /Bilinear interpolation|Bilinear interpolation smooths/, name + ': bilinear DEM sampling');
  assert.match(source, /loadElevationNeighborhood\(lat, lon, radius = 3\)/, name + ': surrounding tile coverage');
}
assert.match(data, /export const DEM_TERRAIN_URL = 'https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium/);
assert.match(engine, /const seg = G\.touch \? \(G\.quality === 'ultra' \? 224 : 160\) : \(G\.quality === 'ultra' \? 384 : 256\)/);
assert.match(p4, /const seg = G\.touch \? \(G\.quality === 'ultra' \? 192 : 128\) : \(G\.quality === 'ultra' \? 320 : 192\)/);
assert.match(engine, /terrainMesh\.material\.dispose\(\)/);
assert.match(p4, /terrainMesh\.material\.dispose\(\)/);
assert.match(engine, /const edgePos = \[\], edgeIdx = \[\]/);
assert.match(p2, /const edgePos = \[\], edgeIdx = \[\]/);
assert.match(engine, /Wide carriageways receive broken white lane separators|if \(s\.w >= 12\)/);
assert.match(p2, /if \(s\.w >= 12\)/);
assert.match(engine, /elevationRetryTimer = setTimeout/);
assert.match(p1, /elevationRetryTimer = setTimeout/);
assert.match(engine, /Math\.min\(6, jobs\.length\)/);
assert.match(p1, /Math\.min\(6, jobs\.length\)/);
assert.match(engine, /function osmRoadWidth\(tags\)/);
assert.match(p2, /function osmRoadWidth\(tags\)/);
assert.match(engine, /const defaults = \{ motorway: 22/);
assert.match(p2, /const defaults = \{ motorway: 22/);
assert.match(engine, /Hong Kong road centre lines use white broken markings/);
assert.match(p2, /Hong Kong road centre lines use white broken markings/);
assert.match(p2, /major: r\.major !== undefined \? r\.major : w >= 9/);
assert.match(engine, /major: r\.major !== undefined \? r\.major : w >= 9/);
assert.match(engine, /import \{ eastKowloonBuildingBudget, prioritizeEastKowloonBuildings \} from '\.\/src\/east-kowloon-plan\.js';/);
assert.match(engine, /westKowloon \? Math\.round\(base \* 1\.35\) : eastKowloonBuildingBudget\(base, lat, lon\)/);
assert.match(engine, /buildings = prioritizeEastKowloonBuildings\(buildings, chunkGeoCenter\.lat, chunkGeoCenter\.lon\)/);
assert.match(engine, /const sportsVenue = \['stadium', 'sports_centre', 'sports_hall'\]/);
assert.match(engine, /const maxLandmarkSpan = majorCivicFootprint \? 520 : 120/);
assert.match(engine, /osm3k_\$\{bbox\}/);
assert.match(engine, /const landmark = \(Number\.isFinite\(b\.priority\) && b\.priority >= 60\)/);
assert.match(engine, /const steps = Math\.max\(1, Math\.ceil\(length \/ 8\)\)/);
assert.match(engine, /count\+\+;\s*if \(geo\.index\)/);
assert.match(engine, /way\["leisure"~"\^\(stadium/);
assert.match(engine, /count\+\+;\s*if \(geo\.index\)/);
assert.match(engine, /function buildingBudgetForArea\(lat, lon\)/);
assert.match(engine, /const buildingBudget = buildingBudgetForArea\(cla, clo\)/);
assert.match(p2, /inWestKowloon \? Math\.round\(baseBudget \* 1\.5\) : baseBudget/);
assert.match(engine, /West Kowloon is a particularly dense urban core/); // West Kowloon building density budget
assert.doesNotMatch(engine, /Math\.hypot\(cw\.x, cw\.z\) < 800\) h = Math\.min\(h, 10\)/);
assert.match(engine, /taggedHeight/);
assert.match(engine, /building:levels/);
assert.match(p2, /taggedHeight/);
assert.doesNotMatch(p2, /Math\.hypot\(cw\.x, cw\.z\) < 800\) h = Math\.min\(h, 10\)/);
console.log('FLYLE smoke checks passed: DEM, terrain LOD, resource cleanup, and road markings.');

assert.match(engine, /while \(elevationTiles\.size > 100\)/, 'Sai Kung DEM cache retains a full 7x7 neighborhood');
assert.match(engine, /loadElevationNeighborhood\(lat, lon, radius = 3\)/, 'Sai Kung DEM neighborhood coverage');
assert.match(engine, /Math\.min\(6, jobs\.length\)/, 'DEM tile loading concurrency');
assert.match(p1, /while \(elevationTiles\.size > 100\)/, 'p1 DEM cache stays in sync');
assert.match(p1, /loadElevationNeighborhood\(lat, lon, radius = 3\)/, 'p1 DEM neighborhood stays in sync');
assert.match(engine, /G\.quality === 'ultra' \? 224 : 160\) : \(G\.quality === 'ultra' \? 384 : 256\)/, 'higher terrain mesh resolution');

assert.match(engine, /elevationTileFailures = new Map\(\)/, 'DEM failures are retained for diagnostics');
assert.match(engine, /const routeCovered = routeTileKeys\.every\(key => elevationTiles\.has\(key\)\)/, 'DEM source confirms every villa-to-town route tile is loaded');
assert.match(engine, /neighborhoodJobs\.sort\(\(a, b\)/, 'background DEM tiles are sorted after route-priority tiles');
// A late DEM response must never overwrite a boot failure in the loading UI.
assert.match(engine, /let startupFailed = false;/, 'startup failure state is tracked');
assert.match(engine, /if \(\$\('load-label'\) && !G\.ready && !startupFailed\)/, 'late DEM status cannot hide startup failure');
const startupFailureHandlerStart = engine.indexOf("flyleStartPromise = boot().catch");
const startupFailureFlag = engine.indexOf('startupFailed = true;', startupFailureHandlerStart);
const startupFailureLabel = engine.indexOf("el.textContent = '啟動失敗：'", startupFailureHandlerStart);
assert.ok(startupFailureHandlerStart >= 0 && startupFailureFlag > startupFailureHandlerStart, 'startup failure flag is set');
assert.ok(startupFailureLabel > startupFailureFlag, 'startup failure is recorded before displaying its error');

assert.match(engine, /function getSaiKungDemStatus\(\)/, 'Sai Kung route DEM status is inspectable at runtime');
assert.match(engine, /get demStatus\(\) \{ return getSaiKungDemStatus\(\); \}/, 'debug API exposes Sai Kung DEM route status');
assert.match(engine, /const SAIKUNG_TERRAIN_ROUTE = \[/, 'villa-to-town OSM corridor checkpoints are defined');
assert.doesNotMatch(engine, /else if \(nearVilla && dVilla < 240\)/, 'villa terrain blend has no 78m edge discontinuity');
assert.doesNotMatch(p1, /else if \(nearVilla && dVilla < 240\)/, 'p1 villa terrain blend has no 78m edge discontinuity');
assert.match(p1, /const coreLoaded = elevationTiles\.has\(center\)/, 'p1 DEM source reflects core tile status');
assert.match(engine, /if \(villaGroup\) buildVilla\(\);/, 'late DEM arrival rebuilds the villa and its private driveway');
assert.match(engine, /for \(const \[routeLat, routeLon\] of SAIKUNG_TERRAIN_ROUTE\)/, 'route DEM tiles are queued before background neighborhood tiles');
assert.match(engine, /routeCovered: missing\.length === 0/, 'runtime diagnostics report complete route tile coverage');
assert.match(engine, /get villaSpawn\(\) \{ return \{ \.\.\.villaSpawn \}; \}/, 'debug API exposes the actual villa spawn point');
assert.match(engine, /villaSpawn = \{ x: 0, y: terrainHeight\(0, 45\) \+ 0\.10, z: 45, yaw: Math\.PI \}/, 'villa spawn remains inside the gate at its established local position');
assert.match(data, /export const VILLA = \{"lat":22\.3814,"lon":114\.2705/, 'Sai Kung villa geographic origin remains unchanged');


import { generateProceduralBuildings } from '../src/city-generation.js';
const cityRoads = [
  { ax: 0, az: 400, bx: 800, bz: 400, w: 10 },
  { ax: 400, az: 0, bx: 400, bz: 800, w: 8 },
  { ax: 0, az: 0, bx: 0, bz: 0, w: 6 }
];
const identityProjection = (x, z) => ({ lat: x, lon: z });
const generatedA = generateProceduralBuildings(cityRoads, 0, 0, identityProjection);
const generatedB = generateProceduralBuildings(cityRoads, 0, 0, identityProjection);
assert.deepEqual(generatedA, generatedB, 'procedural city blocks are deterministic');
assert.ok(generatedA.length > 0 && generatedA.length <= 70, 'procedural city building budget is bounded');
assert.ok(generatedA.every(b => b.procedural && b.p.length === 4 && b.p.every(p => p.length === 2)), 'procedural building footprints are valid quadrilaterals');
assert.equal(generateProceduralBuildings(cityRoads, 0, 0, identityProjection, { maxBuildings: 7 }).length, 7, 'procedural city generator respects explicit budgets');
assert.notDeepEqual(generatedA, generateProceduralBuildings(cityRoads, 1, 0, identityProjection), 'procedural layouts differ by chunk');
assert.match(engine, /generateProceduralBuildings\(segs, cx, cz/);
assert.match(p2, /generateProceduralBuildings\(segs, cx, cz/);
assert.match(engine, /VILLA\.name = '香港西貢海灣別墅'/, 'villa runtime name is corrected');
assert.doesNotMatch(engine, /西貢台灣別墅|SAI KUNG TAIWAN VILLA/, 'engine UI uses the corrected villa name');

assert.match(engine, /buildSaiKungSidewalks\(segs, townCenter\)/, 'Sai Kung town streets receive dedicated sidewalks');
assert.match(p2, /buildSaiKungSidewalks\(segs, townCenter\)/, 'source Part 2 contains Sai Kung sidewalks');
assert.match(streetscape, /SAI KUNG PIER/, 'Sai Kung Pier landmark sign is present');
assert.match(streetscape, /SAI KUNG TOWN HALL/, 'Sai Kung Town Hall landmark sign is present');
assert.match(engine, /Occasional external air-conditioner housing/, 'building facade texture includes local facade details');
assert.match(engine, /new THREE.InstancedMesh\(new THREE.BoxGeometry\(1, 1, 0.045\), MAT.glass/, 'Sai Kung windows are rendered as instanced 3D geometry');
