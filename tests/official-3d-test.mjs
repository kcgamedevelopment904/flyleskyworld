import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../official-sai-kung-test/index.html');
const app = read('../official-sai-kung-test/app.js');
const css = read('../official-sai-kung-test/styles.css');
const root = read('../index.html');
const existingGame = read('../hk-map-3d.js');

assert.match(page, /西貢海灣別墅/);
assert.match(page, /西貢市中心/);
assert.match(page, /guardian-confirm/);
assert.match(page, /api-key/);
assert.match(page, /3D 資料：香港特別行政區政府地政總署/);
assert.match(page, /cesium@1\.148\.1/);
assert.match(page, /type="module" src="\.\/app\.js"/);

assert.match(app, /https:\/\/data\.map\.gov\.hk\/api\/3d-data\/3dtiles\/f2\/tileset\.json/);
assert.match(app, /Cesium3DTileset\.fromUrl/);
assert.match(app, /cacheBytes/);
assert.match(app, /requestRenderMode: false/);
assert.match(app, /targetFrameRate: 30/);
assert.match(app, /maximumCacheOverflowBytes/);
assert.match(app, /maximumScreenSpaceError/);
assert.match(app, /tileLoad/);
assert.match(app, /loadProgress/);
assert.match(app, /tileUnload/);
assert.match(app, /clampToGround: true/);
assert.match(app, /ClassificationType\.CESIUM_3D_TILE/);
assert.match(app, /sampleHeightMostDetailed/);
assert.match(app, /searchParams\.set\('key', key\)/);
assert.doesNotMatch(app, /localStorage|sessionStorage|3967f8f365694e0798af3e7678509421/);
assert.match(app, /if \(!guardianConfirm\.checked\)/);
assert.match(app, /moveToView\('overview'\)/);
assert.match(app, /apiKeyInput\.value = ''/);

assert.match(app, /const TOWN_CENTER = \[22\.38147, 114\.27246\]/, 'town marker uses a separate town-centre reference');
assert.match(app, /const town = TOWN_CENTER/);
assert.match(app, /fromDegrees\(villa\[1\], villa\[0\], 0\)/);
assert.match(app, /fromDegrees\(town\[1\], town\[0\], 0\)/);

const expectedRoute = [
  [22.381400, 114.270509],
  [22.382149, 114.270999],
  [22.381831, 114.271688],
  [22.381593, 114.271988],
  [22.381402, 114.272232],
  [22.381891, 114.272684],
  [22.381847, 114.272994],
  [22.381590, 114.273326],
  [22.381300, 114.273228]
];
for (const [lat, lon] of expectedRoute) {
  assert.ok(app.includes(lat.toFixed(6)) && app.includes(lon.toFixed(6)), 'route checkpoint must match the verified FLYLE Sai Kung corridor');
}

assert.match(root, /official-sai-kung-test/);
assert.match(root, /官方3D測試/);
assert.match(existingGame, /const HKGTAT0_STREAMING_ENABLED = false;/);
assert.match(css, /@media \(max-width: 760px\)/);
assert.match(css, /safe-area-inset-top/);

console.log('Official Sai Kung 3D test page checks passed: official source gate, no stored API key, route checkpoints, device-aware cache and attribution.');
