import assert from 'node:assert/strict';
import {
  webMercatorTileXY,
  decodeTerrariumPixel,
  decodeTerrariumRGBA,
  terrariumTileUrl
} from '../src/public-map-data.js';

// Preserve the project's established Sai Kung villa tile at z15.
assert.deepEqual(webMercatorTileXY(22.3814, 114.2705, 15), {
  x: 26785, y: 14292, z: 15, n: 32768
});
assert.deepEqual(webMercatorTileXY(0, 0, 0), { x: 0, y: 0, z: 0, n: 1 });
assert.equal(decodeTerrariumPixel(128, 0, 0), 0);
assert.equal(decodeTerrariumPixel(128, 128, 0), 128);
assert.equal(decodeTerrariumRGBA(new Uint8Array([128, 0, 0, 255]), 0), 0);
assert.equal(
  terrariumTileUrl(15, 26785, 14292),
  'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/15/26785/14292.png'
);
assert.throws(() => webMercatorTileXY(91, 0, 15), RangeError);
assert.throws(() => webMercatorTileXY(0, 0, 23), RangeError);
assert.throws(() => terrariumTileUrl(2, 4, 0), RangeError);
console.log('Public map-data tests passed: WGS84 tile math, Terrarium decoding, URL bounds.');
