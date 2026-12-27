/**
 * FLYLE — 灣仔區 district data module
 * OWNER: 灣仔區 district's geographic and city-content data only.
 * IN: Verified GIS/DEM/OSM source data added for this district.
 * OUT: A district descriptor consumed by the future Hong Kong district registry/streamer.
 * WIRES: Imported by the district registry when district streaming is integrated.
 * CONTRACT: Coordinates use WGS84 [latitude, longitude]; do not invent boundaries or elevations.
 * DATA STATUS: Structure prepared; official boundary, terrain, roads, buildings and POIs are not yet populated.
 */
export const wanChaiDistrict = Object.freeze({
  id: 'wan-chai',
  name: '灣仔區',
  region: '港島',
  regionEn: 'Hong Kong Island',
  notableAreas: Object.freeze(["灣仔","銅鑼灣","大坑","跑馬地"]),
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
