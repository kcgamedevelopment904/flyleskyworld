/**
 * FLYLE Sai Kung town FBX registration contract.
 * No placement is accepted until three independent official controls fit.
 */
export const SAI_KUNG_TOWN_FBX_DEFAULTS = Object.freeze({
  assetPath: './assets/sai-kung-town/3.0.fbx',
  rootUnitScale: 0.01,
  preloadRadiusMeters: 3200,
  activeBoundsPaddingMeters: 120,
  desktopRenderDistanceMeters: 2800,
  touchRenderDistanceMeters: 1700,
  replaceBaseChunks: false,
  excludeFbxTerrainAndSea: true,
  useExternalTextures: false
});

/**
 * Current official-control audit is preliminary and fails the 3 m RMS gate.
 * Keep this false until all matched features are independently verified.
 */
export const SAI_KUNG_TOWN_FBX_REGISTRATION = Object.freeze({
  approved: false,
  anchorNode: 'SK_Landmark_TinHau_Temple',
  anchorWgs84: null,
  scale: null,
  yawRad: null,
  registrationRmsMeters: 49.39,
  controlPointCount: 3,
  auditStatus: 'blocked-preliminary-control-fit',
  auditNote: 'Preliminary three-control similarity fit is about 49.39 m RMS; provisional pier-cluster matches are not approved as a production georeference.'
});

export function validateSaiKungTownTransform(transform) {
  if (!transform || transform.approved !== true) {
    return { valid: false, reason: 'Georeference is not approved.' };
  }
  const anchor = transform.anchorWgs84;
  if (!anchor || !Number.isFinite(anchor.lat) || !Number.isFinite(anchor.lon) ||
      anchor.lat < -90 || anchor.lat > 90 || anchor.lon < -180 || anchor.lon > 180) {
    return { valid: false, reason: 'A valid WGS84 anchorWgs84 is required.' };
  }
  if (typeof transform.anchorNode !== 'string' || !transform.anchorNode.trim()) {
    return { valid: false, reason: 'anchorNode must name a real FBX landmark node.' };
  }
  if (!Number.isFinite(transform.scale) || transform.scale < 0.25 || transform.scale > 4) {
    return { valid: false, reason: 'scale must be a finite, reviewed value from 0.25 to 4.' };
  }
  if (!Number.isFinite(transform.yawRad)) {
    return { valid: false, reason: 'yawRad must be a reviewed finite rotation.' };
  }
  if (!Number.isFinite(transform.registrationRmsMeters) || transform.registrationRmsMeters > 3) {
    return { valid: false, reason: 'Registration RMS must be measured and no greater than 3 metres.' };
  }
  if (!Number.isInteger(transform.controlPointCount) || transform.controlPointCount < 3) {
    return { valid: false, reason: 'At least three independent control points are required.' };
  }
  return { valid: true, reason: null };
}
