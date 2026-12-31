/**
 * Visual-only, lazy FBX renderer for the FLYLE Sai Kung town scene.
 *
 * Keeps the separate 西貢海灣別墅 object and spawn untouched. It creates no
 * colliders and never replaces base map chunks unless explicitly configured
 * after georeference approval.
 */
import * as THREE from 'three';
import { SAI_KUNG_TOWN_FBX_DEFAULTS, SAI_KUNG_TOWN_FBX_REGISTRATION, validateSaiKungTownTransform } from './sai-kung-town-fbx-config.js';

const BLANK_TEXTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+k4XcAAAAASUVORK5CYII=';
const TEXTURE_KEYS = ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','displacementMap','lightMap','specularMap','envMap','gradientMap'];
const SKIP_NODE = /^(SK_Terrain_Mountains_and_Islands|SK_SaiKung_Sea_Surface|SK_Sea_SkyFill|SK_Sun_Key)$/i;
const CHUNK_NODE = /^SK_VillageChunk_X[+-]\d+_Y[+-]\d+$/i;

function nodeName(node) {
  return String(node?.userData?.originalName || node?.name || '').replace(/\u0000.*$/s, '').trim();
}
function eachMaterial(value, fn) {
  for (const material of Array.isArray(value) ? value : [value]) if (material) fn(material);
}
function findNode(root, name) {
  let result = null;
  root.traverse((node) => { if (!result && nodeName(node) === name) result = node; });
  return result;
}
function stripMissingMaps(material) {
  for (const key of TEXTURE_KEYS) {
    if (material[key]?.isTexture) {
      material[key].dispose();
      material[key] = null;
    }
  }
  if ('roughness' in material) material.roughness = Math.max(0.62, material.roughness ?? 0.85);
  if ('metalness' in material) material.metalness = Math.min(0.22, material.metalness ?? 0);
  material.needsUpdate = true;
}
function disposeTree(root) {
  root?.traverse((node) => {
    node.geometry?.dispose();
    eachMaterial(node.material, (material) => {
      for (const key of TEXTURE_KEYS) material[key]?.dispose();
      material.dispose();
    });
  });
}

export function createSaiKungTownFbxRegion(options = {}) {
  const {
    scene, toWorld, terrainHeight, assetUrl, getVillaGroup = () => null,
    getVillaSpawn = () => ({ x: 0, z: 0 }), onStatus = () => {},
    isTouch = false, settings = {}, registration = SAI_KUNG_TOWN_FBX_REGISTRATION
  } = options;
  if (!scene || typeof toWorld !== 'function' || typeof terrainHeight !== 'function') {
    throw new TypeError('Sai Kung FBX requires scene, toWorld and terrainHeight.');
  }
  const cfg = { ...SAI_KUNG_TOWN_FBX_DEFAULTS, ...settings };
  const registrationValidation = validateSaiKungTownTransform(registration);
  const state = { phase: registrationValidation.valid ? 'idle' : 'blocked-georeference', root: null, bounds: null, chunks: [], active: false, error: registrationValidation.reason, promise: null };

  function report() {
    onStatus({
      phase: state.phase, active: state.active, error: state.error,
      bounds: state.bounds ? { min: state.bounds.min.toArray(), max: state.bounds.max.toArray() } : null,
      villaPreserved: (() => { const v = getVillaGroup(); return !!v && !!v.parent && v.visible !== false; })(),
      registrationApproved: registration?.approved === true,
      registrationValid: registrationValidation.valid,
      registrationReason: registrationValidation.reason
    });
  }

  async function load(transform) {
    if (state.root) return state.root;
    if (state.promise) return state.promise;
    const valid = validateSaiKungTownTransform(transform);
    if (!valid.valid) {
      state.phase = 'blocked-georeference'; state.error = valid.reason; report(); return null;
    }
    if (!assetUrl) {
      state.phase = 'blocked-asset'; state.error = 'Missing assets/sai-kung-town/3.0.fbx'; report(); return null;
    }
    state.phase = 'loading'; state.error = null; report();
    const villaSpawnBefore = { ...getVillaSpawn() };
    state.promise = (async () => {
      let root = null;
      try {
        const manager = new THREE.LoadingManager();
        manager.setURLModifier((url) => {
          if (/^(?:[a-z]:\\|file:|\\)/i.test(url) || /(?:AppData|Temp)[/\\]/i.test(url)) return BLANK_TEXTURE;
          return url;
        });
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
        root = await new FBXLoader(manager).loadAsync(assetUrl);
        root.scale.setScalar(cfg.rootUnitScale * transform.scale);
        root.rotation.y = transform.yawRad;
        root.updateMatrixWorld(true);

        const remove = [];
        let meshes = 0, vertices = 0, triangles = 0;
        root.traverse((node) => {
          const name = nodeName(node);
          if (node.isCamera || node.isLight || (cfg.excludeFbxTerrainAndSea && SKIP_NODE.test(name))) {
            remove.push(node); return;
          }
          if (!node.isMesh || !node.geometry) return;
          meshes++;
          const pos = node.geometry.getAttribute('position');
          if (pos) vertices += pos.count;
          triangles += node.geometry.index ? node.geometry.index.count / 3 : (pos ? pos.count / 3 : 0);
          eachMaterial(node.material, stripMissingMaps);
          node.castShadow = !isTouch;
          node.receiveShadow = !isTouch;
          node.frustumCulled = true;
        });
        for (const node of remove) if (node.parent) node.parent.remove(node);

        const anchorNode = findNode(root, transform.anchorNode);
        if (!anchorNode) throw new Error('FBX anchor not found: ' + transform.anchorNode);
        const anchorBounds = new THREE.Box3().setFromObject(anchorNode);
        if (anchorBounds.isEmpty()) throw new Error('FBX anchor has empty bounds.');
        const anchorCenter = anchorBounds.getCenter(new THREE.Vector3());
        const anchorWorld = toWorld(transform.anchorWgs84.lat, transform.anchorWgs84.lon);
        const ground = terrainHeight(anchorWorld.x, anchorWorld.z);
        if (!Number.isFinite(ground)) throw new Error('Anchor DEM height is unavailable.');
        root.position.set(anchorWorld.x - anchorCenter.x, ground - anchorBounds.min.y, anchorWorld.z - anchorCenter.z);
        root.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(root);
        const size = bounds.getSize(new THREE.Vector3());
        if (bounds.isEmpty() || size.x < 2000 || size.x > 9000 || size.z < 1800 || size.z > 8500 || size.y < 120 || size.y > 1800) {
          throw new Error('FBX scale/bounds check failed.');
        }
        const chunks = [];
        root.traverse((node) => {
          if (!CHUNK_NODE.test(nodeName(node))) return;
          const box = new THREE.Box3().setFromObject(node);
          if (!box.isEmpty()) chunks.push({ node, center: box.getCenter(new THREE.Vector3()) });
        });
        if (meshes < 25 || vertices < 300000 || triangles < 200000 || chunks.length < 12) {
          throw new Error('FBX geometry/chunk integrity check failed.');
        }

        root.visible = false;
        scene.add(root);
        const villa = getVillaGroup();
        if (!villa || !villa.parent || villa.visible === false) throw new Error('Villa preservation check failed: existing 西貢海灣別墅 must remain visible in the scene.');
        const villaSpawnAfter = getVillaSpawn();
        if (!villaSpawnAfter || Math.hypot((villaSpawnAfter.x ?? 0) - (villaSpawnBefore.x ?? 0), (villaSpawnAfter.z ?? 0) - (villaSpawnBefore.z ?? 0)) > 0.001) {
          throw new Error('Villa spawn preservation check failed.');
        }

        state.root = root; state.bounds = bounds; state.chunks = chunks;
        state.phase = 'loaded'; state.error = null;
        report();
        return root;
      } catch (error) {
        if (root) { if (root.parent) root.parent.remove(root); disposeTree(root); }
        state.root = null; state.bounds = null; state.chunks = [];
        state.phase = 'failed'; state.error = error?.message || String(error);
        report();
        return null;
      } finally {
        state.promise = null;
      }
    })();
    return state.promise;
  }

  function update(position) {
    if (!position) return false;
    // Automatic loading is impossible until the registration passes the 3 m RMS gate.
    if (!state.root && state.phase === 'idle' && registrationValidation.valid && registration?.anchorWgs84) {
      const anchor = toWorld(registration.anchorWgs84.lat, registration.anchorWgs84.lon);
      if (Math.hypot(position.x - anchor.x, position.z - anchor.z) <= cfg.preloadRadiusMeters) void load(registration);
      return false;
    }
    if (!state.root) return false;
    const pad = cfg.activeBoundsPaddingMeters;
    const active = position.x >= state.bounds.min.x - pad && position.x <= state.bounds.max.x + pad &&
      position.z >= state.bounds.min.z - pad && position.z <= state.bounds.max.z + pad;
    if (active !== state.active) { state.active = active; state.root.visible = active; report(); }
    if (active) {
      const maxDistance = isTouch ? cfg.touchRenderDistanceMeters : cfg.desktopRenderDistanceMeters;
      const p = new THREE.Vector3(position.x, 0, position.z);
      for (const item of state.chunks) {
        const q = new THREE.Vector3(item.center.x, 0, item.center.z);
        item.node.visible = q.distanceTo(p) <= maxDistance + 400;
      }
    }
    return active;
  }

  function shouldReplaceChunk(cx, cz) {
    if (!cfg.replaceBaseChunks || !state.active || !state.bounds) return false;
    const minX = cx * 800, maxX = minX + 800, minZ = cz * 800, maxZ = minZ + 800;
    const overlaps = maxX >= state.bounds.min.x && minX <= state.bounds.max.x &&
      maxZ >= state.bounds.min.z && minZ <= state.bounds.max.z;
    if (!overlaps) return false;
    const villa = getVillaSpawn();
    return !villa || Math.hypot(minX + 400 - villa.x, minZ + 400 - villa.z) >= 140;
  }

  function dispose() {
    if (state.root?.parent) state.root.parent.remove(state.root);
    disposeTree(state.root);
    state.root = null; state.bounds = null; state.chunks = [];
    state.active = false; state.phase = 'disposed'; report();
  }

  return { load, update, dispose, shouldReplaceChunk, get status() {
    return {
      phase: state.phase, active: state.active, error: state.error,
      registrationApproved: registration?.approved === true,
      registrationValid: registrationValidation.valid,
      registrationReason: registrationValidation.reason,
      villaPreserved: (() => { const v = getVillaGroup(); return !!v && !!v.parent && v.visible !== false; })()
    };
  } };
}
