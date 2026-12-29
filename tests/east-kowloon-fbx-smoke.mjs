import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const read=(path)=>readFileSync(new URL(path,import.meta.url),'utf8');
const engine=read('../hk-map-3d.js');
const region=read('../src/east-kowloon-fbx.js');
const html=read('../index.html');
const asset=new URL('../assets/east-kowloon-city.fbx',import.meta.url);

assert.match(engine,/import \{ createEastKowloonFbxRegion \} from '\.\/src\/east-kowloon-fbx\.js';/,'live engine imports the FBX region controller');
assert.match(engine,/const eastKowloonFbxRegion = createEastKowloonFbxRegion\(/,'live engine creates the FBX region controller');
assert.match(engine,/eastKowloonFbxRegion\.update\(focus\)/,'live chunk stream updates the FBX region');
assert.match(engine,/eastKowloonFbxRegion\.shouldReplaceChunk\(ch\.cx, ch\.cz\)/,'FBX region replaces overlapping streamed visuals');
assert.match(engine,/get eastKowloonFbx\(\) \{ return eastKowloonFbxRegion\.status; \}/,'debug interface exposes FBX state');
assert.match(region,/new URL\(config\.assetPath, import\.meta\.url\)\.href/,'FBX URL is resolved relative to the module');
assert.match(region,/object\.scale\.setScalar\(config\.normalizedRootScale\)/,'FBX unit transform is normalized');
assert.match(region,/anchorName: 'Landmark_01_KaiTak_CruiseTerminal'/,'FBX has an explicit geographic anchor');
assert.match(region,/anchorGroundY - anchorBox\.min\.y/,'FBX terminal base is aligned to live DEM ground, not placed at sea-level centre');
assert.match(region,/anchorVerticalError > 0\.05/,'FBX checks vertical anchor alignment');
assert.match(region,/preloadRadiusMeters: 7000/,'asset is lazy-loaded near East Kowloon');
assert.match(region,/getTerrainMesh\(\).*visible = visible/s,'base terrain visibility is restored when leaving the region');
assert.match(html,/three\/addons\//,'official page import map resolves Three.js addons');
const info=statSync(asset);
assert.equal(info.size,9927996,'the expected binary FBX asset is committed under assets/');
console.log('East Kowloon FBX static integration checks passed.');
