import assert from 'node:assert/strict';
import { SAI_KUNG_TOWN_FBX_DEFAULTS, validateSaiKungTownTransform } from '../src/sai-kung-town-fbx-config.js';

assert.equal(SAI_KUNG_TOWN_FBX_DEFAULTS.replaceBaseChunks, false, 'base-game chunks remain visible by default');
assert.equal(validateSaiKungTownTransform(null).valid, false, 'missing registration is rejected');
assert.equal(validateSaiKungTownTransform({ approved: true }).valid, false, 'incomplete registration is rejected');
const good = {
  approved: true,
  anchorWgs84: { lat: 22.381071, lon: 114.270866 },
  anchorNode: 'SK_Landmark_TinHau_Temple',
  scale: 1,
  yawRad: 0,
  registrationRmsMeters: 1.5,
  controlPointCount: 4
};
assert.equal(validateSaiKungTownTransform(good).valid, true, 'reviewed multi-point registration is accepted');
assert.equal(validateSaiKungTownTransform({ ...good, controlPointCount: 2 }).valid, false, 'one/two points are not enough');
assert.equal(validateSaiKungTownTransform({ ...good, registrationRmsMeters: 3.01 }).valid, false, 'large residual is rejected');
console.log('Sai Kung town FBX registration contract: PASS');
