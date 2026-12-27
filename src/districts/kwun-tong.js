/**
 * FLYLE — 觀塘區 district data module
 * OWNER: 觀塘區 district's geographic and city-content data only.
 * IN: Verified GIS/DEM/OSM source data added for this district.
 * OUT: A district descriptor consumed by the future Hong Kong district registry/streamer.
 * WIRES: Imported by the district registry when district streaming is integrated.
 * CONTRACT: Coordinates use WGS84 [latitude, longitude]; do not invent boundaries or elevations.
 * DATA STATUS: Structure prepared; official boundary, terrain, roads, buildings and POIs are not yet populated.
 */
export const kwunTongDistrict = Object.freeze({
  id: 'kwun-tong',
  name: '觀塘區',
  region: '九龍',
  regionEn: 'Kowloon',
  notableAreas: Object.freeze(["觀塘","牛頭角","九龍灣","藍田","油塘"]),
  // Populate only from verified Hong Kong government / authoritative GIS sources.
  boundaryWgs84: null,
  centerWgs84: null,
  elevation: Object.freeze({ source: null, tiles: Object.freeze([]) }),
  roads: Object.freeze([]),
  buildings: Object.freeze([]),
  landmarks: Object.freeze([]),
  transport: Object.freeze([]),
  dataStatus: 'awaiting-verified-gis-data'
});
