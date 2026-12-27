/**
 * FLYLE East Kowloon phased map plan.
 *
 * Bounds are geographic work envelopes for prioritising streamed map detail,
 * not legal district boundaries. The engine's WGS84 origin is not changed.
 */

export const EAST_KOWLOON_REGIONS = Object.freeze([
  {
    id: 'kai-tak',
    part: 1,
    name: '啟德發展區及新蒲崗',
    bounds: Object.freeze({ south: 22.305, north: 22.345, west: 114.185, east: 114.235 }),
    landmarks: Object.freeze([
      '啟德體育園',
      '啟德主場館',
      '啟德郵輪碼頭',
      '啟德站及宋皇臺站',
      '啟德住宅及商業發展區',
      '新蒲崗'
    ]),
    detailMultiplier: 1.35
  },
  {
    id: 'kowloon-bay',
    part: 2,
    name: '九龍灣及牛頭角',
    bounds: Object.freeze({ south: 22.305, north: 22.335, west: 114.205, east: 114.245 }),
    landmarks: Object.freeze(['九龍灣商業區', '德福花園一帶', '牛頭角市區'])
  },
  {
    id: 'kwun-tong',
    part: 3,
    name: '觀塘、藍田及油塘',
    bounds: Object.freeze({ south: 22.275, north: 22.315, west: 114.205, east: 114.255 }),
    landmarks: Object.freeze(['觀塘市中心', '觀塘海濱', '藍田', '油塘'])
  },
  {
    id: 'wong-tai-sin',
    part: 4,
    name: '黃大仙、鑽石山及彩虹',
    bounds: Object.freeze({ south: 22.325, north: 22.365, west: 114.175, east: 114.225 }),
    landmarks: Object.freeze(['黃大仙中心一帶', '鑽石山', '彩虹'])
  }
]);

export function getEastKowloonRegion(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // Part 1 wins in the small overlap near Kai Tak so the active work area
  // is consistently identified while its surrounding road network is loaded.
  return EAST_KOWLOON_REGIONS.find(({ bounds }) =>
    lat >= bounds.south && lat <= bounds.north &&
    lon >= bounds.west && lon <= bounds.east
  ) || null;
}

export function eastKowloonBuildingBudget(baseBudget, lat, lon) {
  if (!Number.isFinite(baseBudget) || baseBudget < 0) {
    throw new RangeError('baseBudget must be a non-negative finite number');
  }
  const region = getEastKowloonRegion(lat, lon);
  const multiplier = region?.detailMultiplier || 1;
  return Math.round(baseBudget * multiplier);
}
