import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await readFile(new URL('../hk-map-3d.js', import.meta.url), 'utf8');
const loader = await readFile(new URL('../src/sai-kung-town-fbx.js', import.meta.url), 'utf8');
const config = await readFile(new URL('../src/sai-kung-town-fbx-config.js', import.meta.url), 'utf8');

assert.match(engine, /createSaiKungTownFbxRegion/);
assert.match(engine, /const saiKungTownFbxRegion = createSaiKungTownFbxRegion/);
assert.match(engine, /saiKungTownFbxRegion\.update\(focus\)/);
assert.match(engine, /!saiKungTownFbxRegion\.shouldReplaceChunk\(ch\.cx, ch\.cz\)/);
assert.match(engine, /getVillaGroup: \(\) => villaGroup/);
assert.match(engine, /getVillaSpawn: \(\) => villaSpawn/);
assert.match(engine, /get saiKungTownFbx\(\)/);
assert.match(engine, /replaceBaseChunks: false/);

assert.match(config, /approved: false/);
assert.match(config, /registrationRmsMeters: 49\.3/);
assert.match(config, /registrationRmsMeters > 3/);
assert.match(loader, /existing 西貢海灣別墅 must remain visible/);
assert.match(loader, /Villa spawn preservation check failed/);
assert.match(loader, /state\.phase === 'idle' && registrationValidation\.valid/);
assert.match(loader, /if \(!cfg\.replaceBaseChunks \|\| !state\.active/);

console.log('Sai Kung town FBX Three.js integration safety: PASS');
