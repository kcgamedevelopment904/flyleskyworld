/**
 * FLYLE East Kowloon phased map plan.
 *
 * Bounds are geographic work envelopes for prioritising streamed map detail,
 * not legal district boundaries. Overlapping envelopes are resolved by the
 * nearest region centre so adjacent parts do not mask one another.
 */

export const EAST_KOWLOON_REGIONS = Object.freeze([
  {
    id: 'kai-tak',
    part: 1,
    name: '啟德發展區及新蒲崗',
    bounds: Object.freeze({ south: 22.305, north: 22.345, west: 114.185, east: 114.235 }),
    landmarks: Object.freeze([
      '啟德體育園及啟德主場館',
      '啟德郵輪碼頭及啟德跑道公園',
      '啟德站、宋皇臺站及車站廣場',
      '啟德河及龍津石橋保護廊',
      '承啟道公園、承豐道公園及啟德海濱花園',
      '啟德住宅及商業發展區',
      '新蒲崗及太子道東沿線'
    ]),
    detailMultiplier: 1.35
  },
  {
    id: 'kowloon-bay',
    part: 2,
    name: '九龍灣及牛頭角',
    bounds: Object.freeze({ south: 22.305, north: 22.335, west: 114.205, east: 114.245 }),
    landmarks: Object.freeze([
      '德福廣場及德福花園',
      'MegaBox',
      '企業廣場',
      '九龍灣工業區',
      '牛頭角市中心及住宅區',
      '九龍灣公園及運動場'
    ]),
    detailMultiplier: 1.25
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
  const matches = EAST_KOWLOON_REGIONS.filter(({ bounds }) =>
    lat >= bounds.south && lat <= bounds.north &&
    lon >= bounds.west && lon <= bounds.east
  );
  if (!matches.length) return null;

  // Work envelopes overlap at district edges. Select the nearest centre rather
  // than allowing array order to classify all overlap as Part 1.
  const lonScale = Math.cos(lat * Math.PI / 180);
  const distanceToCentre = ({ bounds }) => {
    const centreLat = (bounds.south + bounds.north) / 2;
    const centreLon = (bounds.west + bounds.east) / 2;
    return Math.hypot(lat - centreLat, (lon - centreLon) * lonScale);
  };
  return matches.sort((a, b) => distanceToCentre(a) - distanceToCentre(b))[0];
}


const KAI_TAK_LANDMARK_NAME = /啟德|Kai Tak|啟德河|Kai Tak River|郵輪|Cruise Terminal|體育園|主場館|Stadium|宋皇臺|Sung Wong Toi|龍津石橋|Lung Tsun|車站廣場|Station Square|新蒲崗|San Po Kong/i;

/** Higher scores keep named civic/sports landmarks in the streamed building budget. */
export function eastKowloonBuildingPriority(building) {
  if (!building || typeof building !== 'object') return 0;
  const kind = String(building.t || '').toLowerCase();
  const name = String(building.name || '');
  const height = Number.isFinite(building.h) ? Math.max(0, building.h) : 0;
  const levels = Number.isFinite(building.levels) ? Math.max(0, building.levels) : 0;
  const tagPriority = Number.isFinite(building.priority) ? building.priority : 0;
  const kindPriority = ({
    sports: 90,
    public: 65,
    commercial: 35,
    hotel: 28,
    school: 25,
    industrial: 18,
    residential: 5
  })[kind] || 0;
  const namedPriority = name.trim() ? 24 : 0;
  const landmarkPriority = KAI_TAK_LANDMARK_NAME.test(name) ? 100 : 0;
  return tagPriority + kindPriority + namedPriority + landmarkPriority +
    Math.min(24, height * 0.45) + Math.min(12, levels * 1.2);
}

/**
 * Keep the original OSM order outside Part 1. In Kai Tak, promote named
 * landmarks and major civic/sports structures before ordinary footprints.
 * Sorting is stable so equal-priority OSM features retain their source order.
 */
export function prioritizeEastKowloonBuildings(buildings, lat, lon) {
  if (!Array.isArray(buildings)) return [];
  const isKaiTakChunk = getEastKowloonRegion(lat, lon)?.id === 'kai-tak';
  const entries = buildings.map((building, index) => {
    const points = Array.isArray(building?.p) ? building.p : [];
    const centre = points.length
      ? points.reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0]).map(value => value / points.length)
      : null;
    const isKaiTakFootprint = centre
      ? getEastKowloonRegion(centre[0], centre[1])?.id === 'kai-tak'
      : false;
    return { building, index, isKaiTakFootprint, score: eastKowloonBuildingPriority(building) };
  });
  if (!isKaiTakChunk && !entries.some(entry => entry.isKaiTakFootprint)) return buildings;
  return entries
    .map(entry => ({
      ...entry,
      sortScore: entry.isKaiTakFootprint ? 100000 + entry.score : -entry.index
    }))
    .sort((a, b) => b.sortScore - a.sortScore || a.index - b.index)
    .map(entry => entry.building);
}

export function eastKowloonBuildingBudget(baseBudget, lat, lon) {
  if (!Number.isFinite(baseBudget) || baseBudget < 0) {
    throw new RangeError('baseBudget must be a non-negative finite number');
  }
  const region = getEastKowloonRegion(lat, lon);
  const multiplier = region?.detailMultiplier || 1;
  return Math.round(baseBudget * multiplier);
}
