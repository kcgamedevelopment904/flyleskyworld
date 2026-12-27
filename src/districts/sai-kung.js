/**
 * FLYLE — 西貢區 district data module
 * OWNER: 西貢區 district's geographic and city-content data only.
 * IN: Verified GIS/DEM/OSM source data added for this district.
 * OUT: A district descriptor consumed by the future Hong Kong district registry/streamer.
 * WIRES: Imported by the district registry when district streaming is integrated.
 * CONTRACT: Coordinates use WGS84 [latitude, longitude]; do not invent boundaries or elevations.
 * DATA STATUS: Structure prepared; official boundary, terrain, roads, buildings and POIs are not yet populated.
 */
export const saiKungDistrict = Object.freeze({
  id: 'sai-kung',
  name: '西貢區',
  region: '新界',
  regionEn: 'New Territories',
  notableAreas: Object.freeze(["西貢","將軍澳","清水灣"]),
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
