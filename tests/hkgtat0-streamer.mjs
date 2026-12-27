import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const engine = read('../hk-map-3d.js');
const streamer = read('../src/hkgtat0-streamer.js');
const worker = read('../src/workers/hkgtat0-chunk.worker.js');
const manifest = JSON.parse(read('../assets/hkgtat0/manifest.json'));

// The integration must remain inert in production until its source data is cleared.
assert.match(engine, /const HKGTAT0_STREAMING_ENABLED = false;/);
assert.match(engine, /if \(!HKGTAT0_STREAMING_ENABLED\) return;/);
assert.match(manifest.status, /awaiting-license-and-georeference-audit/);
assert.deepEqual(manifest.assets, [], 'no unverified source assets may be activated');

// Every model needs verified reuse rights and a web-ready GLB.
assert.match(streamer, /asset\.license\?\.status === 'verified'/);
assert.match(streamer, /asset\.glb\.toLowerCase\(\)\.endsWith\('\.glb'\)/);
assert.match(streamer, /loader\.parseAsync\(bytes, basePath\)/);
assert.match(streamer, /new URL\(asset\.glb, document\.baseURI\)/);

// A chunk owns its pending GLB request and must abort it on unload.
assert.match(streamer, /const controller = new AbortController\(\)/);
assert.match(streamer, /fetch\(assetUrl, \{ signal: controller\.signal/);
assert.match(streamer, /activeChunks\.get\(key\)\?\.abort\(\)/);
assert.match(streamer, /controller\.abort\(\)/);
assert.match(streamer, /error\?\.name === 'AbortError'/);
assert.match(streamer, /GLB files should be self-contained/);

// Worker and fallback must apply the identical existing 800m chunk rule.
assert.match(streamer, /Math\.floor\(asset\.x \/ chunkSize\) === cx/);
assert.match(streamer, /Math\.floor\(asset\.z \/ chunkSize\) === cz/);
assert.match(worker, /Math\.floor\(asset\.x \/ chunkSize\) === cx/);
assert.match(worker, /Math\.floor\(asset\.z \/ chunkSize\) === cz/);
assert.match(streamer, /Worker failed; switched to main-thread selection/);
assert.match(streamer, /Worker request failed; using main thread/);

console.log('HKGTAT0 checks passed: production gate, license gate, GLB validation, 800m chunking, Worker fallback and abortable loads.');
