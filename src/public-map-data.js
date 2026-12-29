/**
 * FLYLE public map-data primitives.
 *
 * These helpers use public, keyless data formats already suitable for the game:
 * - AWS Terrain Tiles / Terrarium RGB elevation encoding
 * - WGS84 coordinates projected to Web Mercator XYZ tiles
 *
 * No API key, account, or private map assets are required.
 * Terrarium elevation is metres: R * 256 + G + B / 256 - 32768.
 */

const MAX_MERCATOR_LAT = 85.0511287798066;

export function webMercatorTileXY(lat, lon, zoom = 15) {
  if (![lat, lon, zoom].every(Number.isFinite)) {
    throw new TypeError('lat, lon and zoom must be finite numbers');
  }
  if (zoom < 0 || zoom > 22 || !Number.isInteger(zoom)) {
    throw new RangeError('zoom must be an integer from 0 to 22');
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new RangeError('latitude or longitude is outside WGS84 bounds');
  }
  const n = 2 ** zoom;
  const safeLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const rad = safeLat * Math.PI / 180;
  const x = Math.floor((lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * n);
  return { x: Math.max(0, Math.min(n - 1, x)), y: Math.max(0, Math.min(n - 1, y)), z: zoom, n };
}

export function decodeTerrariumPixel(red, green, blue) {
  if (![red, green, blue].every(Number.isFinite)) {
    throw new TypeError('Terrarium RGB channels must be finite numbers');
  }
  return red * 256 + green + blue / 256 - 32768;
}

export function decodeTerrariumRGBA(data, pixelIndex) {
  if (!data || !Number.isInteger(pixelIndex) || pixelIndex < 0 || pixelIndex * 4 + 2 >= data.length) {
    throw new RangeError('pixelIndex is outside the RGBA buffer');
  }
  const offset = pixelIndex * 4;
  return decodeTerrariumPixel(data[offset], data[offset + 1], data[offset + 2]);
}

export function terrariumTileUrl(z, x, y) {
  for (const value of [z, x, y]) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError('tile coordinates must be non-negative integers');
  }
  if (z > 22 || x >= 2 ** z || y >= 2 ** z) throw new RangeError('tile coordinates exceed zoom bounds');
  return `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${z}/${x}/${y}.png`;
}
