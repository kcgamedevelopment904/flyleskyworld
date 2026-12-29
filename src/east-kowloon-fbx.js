/**
 * FLYLE East Kowloon FBX region streamer.
 *
 * OWNER: Lazily load and display the supplied East Kowloon city FBX in the
 * live Three.js game without changing the game's WGS84 origin or save systems.
 * IN: The live scene, world projection, terrain height and base-layer getters.
 * OUT: A region controller used by updateChunks() to stream FBX chunks and
 * temporarily replace overlapping OSM/procedural visual chunks.
 * CONTRACT:
 * - The model is a local visual reconstruction, not survey-grade GIS.
 * - Anchor the named Kai Tak Cruise Terminal mesh to its published WGS84 point.
 * - FBX model nodes use a 100x local transform; normalize the imported root by 0.01.
 * - OSM building colliders remain in place while the matching OSM visuals are hidden.
 * - Never change the game's villa origin, spawn, vehicle, saves, HUD or flight state.
 */

import * as THREE from 'three';

export const EAST_KOWLOON_FBX_CONFIG = Object.freeze({
  assetPath: '../assets/east-kowloon-city.fbx',
  anchorName: 'Landmark_01_KaiTak_CruiseTerminal',
  // Published map point for Kai Tak Cruise Terminal; local FBX coordinates
  // are aligned by the imported landmark mesh's own bounds, not a guessed pivot.
  anchorWgs84: Object.freeze({ lat: 22.3074, lon: 114.2128 }),
  normalizedRootScale: 0.01,
  preloadRadiusMeters: 7000,
  activeBoundsPaddingMeters: 180,
  chunkRenderRadiusMeters: 2600,
  worldChunkSizeMeters: 800,
});

function asFiniteBounds(box) {
  return box && !box.isEmpty() &&
    [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite);
}

function countSceneGeometry(root) {
  const result = { meshes: 0, vertices: 0, triangles: 0, materials: 0, chunks: 0, landmarks: 0 };
  const materialIds = new Set();
  root.traverse((object) => {
    // FBXLoader creates a named Group for models with multiple material slots
    // (the city chunks use 22 each), then nests unnamed Mesh children inside it.
    // Count the named model/group, not just its renderable child meshes.
    const originalName = object.userData?.originalName || object.name || '';
    if (/^Chunk_X[+-]\d+_Y[+-]\d+/.test(originalName)) result.chunks++;
    if (/^Landmark_\d+_/.test(originalName)) result.landmarks++;
    if (!object.isMesh || !object.geometry) return;
    result.meshes++;
    const position = object.geometry.getAttribute('position');
    if (position) result.vertices += position.count;
    const index = object.geometry.index;
    result.triangles += index ? index.count / 3 : (position ? position.count / 3 : 0);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) if (material) materialIds.add(material.uuid);
  });
  result.materials = materialIds.size;
  return result;
}

/**
 * Create a lazy East Kowloon region controller.
 *
 * @param {object} options
 * @param {THREE.Scene} options.scene
 * @param {(lat:number, lon:number)=>{x:number,z:number}} options.toWorld
 * @param {(x:number,z:number)=>number} options.terrainHeight
 * @param {()=>THREE.Object3D|null} options.getTerrainMesh
 * @param {()=>THREE.Object3D|null} options.getOcean
 * @param {(status:object)=>void} [options.onStatus]
 * @param {boolean} [options.isTouch]
 */
export function createEastKowloonFbxRegion(options) {
  const {
    scene, toWorld, terrainHeight,
    getTerrainMesh = () => null,
    getOcean = () => null,
    onStatus = () => {},
    isTouch = false
  } = options || {};

  if (!scene || typeof toWorld !== 'function' || typeof terrainHeight !== 'function') {
    throw new TypeError('East Kowloon FBX region requires scene, toWorld and terrainHeight.');
  }

  const config = EAST_KOWLOON_FBX_CONFIG;
  const anchorWorld = toWorld(config.anchorWgs84.lat, config.anchorWgs84.lon);
  let root = null;
  let rootBounds = null;
  let chunkNodes = [];
  let loadPromise = null;
  let loadState = 'idle';
  let loadError = null;
  let active = false;
  let diagnostics = null;

  function report() {
    try {
      onStatus({
        state: loadState,
        active,
        error: loadError,
        bounds: rootBounds && asFiniteBounds(rootBounds) ? {
          min: rootBounds.min.toArray(),
          max: rootBounds.max.toArray()
        } : null,
        diagnostics: diagnostics ? { ...diagnostics } : null
      });
    } catch (error) {
      console.warn('East Kowloon FBX status callback failed:', error);
    }
  }

  function setBaseLayerVisibility(visible) {
    const terrain = getTerrainMesh();
    const ocean = getOcean();
    if (terrain) terrain.visible = visible;
    if (ocean) ocean.visible = visible;
  }

  async function load() {
    if (root) return root;
    if (loadPromise) return loadPromise;
    if (loadState === 'failed') return null;

    loadState = 'loading';
    loadError = null;
    report();

    loadPromise = (async () => {
      try {
        // FBXLoader is fetched only when the player approaches East Kowloon;
        // the 9.9 MB city asset is not part of the game's startup download.
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
        const loader = new FBXLoader();
        const object = await loader.loadAsync(new URL(config.assetPath, import.meta.url).href);

        // Blender-exported model nodes are scaled by 100. Normalize once at the
        // root so the 1 km FBX chunk tiles become 1 km game-world chunks.
        object.scale.setScalar(config.normalizedRootScale);
        object.updateMatrixWorld(true);

        const remove = [];
        let anchorObject = null;
        object.traverse((child) => {
          if (child.isCamera || child.isLight) {
            remove.push(child);
            return;
          }
          if (!anchorObject && child.name === config.anchorName) anchorObject = child;
          if (child.isMesh) {
            child.castShadow = !isTouch;
            child.receiveShadow = true;
            child.frustumCulled = true;
          }
        });
        for (const child of remove) if (child.parent) child.parent.remove(child);

        if (!anchorObject) {
          throw new Error('FBX anchor mesh not found: ' + config.anchorName);
        }

        const anchorBox = new THREE.Box3().setFromObject(anchorObject);
        if (!asFiniteBounds(anchorBox)) throw new Error('FBX anchor mesh has no valid bounds.');
        const anchorCenter = anchorBox.getCenter(new THREE.Vector3());

        // Align the landmark's horizontal centre to the WGS84 game projection,
        // but align its lowest point (not its centre) to the live DEM ground. The
        // cruise terminal is a building on reclaimed land; dropping its centre to
        // sea level would bury roughly half the terminal and the surrounding city.
        const anchorGroundY = terrainHeight(anchorWorld.x, anchorWorld.z);
        if (!Number.isFinite(anchorGroundY)) throw new Error('FBX anchor ground height is not finite.');
        object.position.set(
          anchorWorld.x - anchorCenter.x,
          anchorGroundY - anchorBox.min.y,
          anchorWorld.z - anchorCenter.z
        );
        object.updateMatrixWorld(true);
        const placedAnchorBox = new THREE.Box3().setFromObject(anchorObject);
        const anchorVerticalError = Math.abs(placedAnchorBox.min.y - anchorGroundY);
        if (anchorVerticalError > 0.05) {
          throw new Error('FBX anchor vertical alignment error: ' + anchorVerticalError.toFixed(3) + ' m.');
        }

        const bounds = new THREE.Box3().setFromObject(object);
        if (!asFiniteBounds(bounds)) throw new Error('FBX scene has no valid world bounds.');
        const size = bounds.getSize(new THREE.Vector3());

        // Guard against unexpected FBXLoader transform/unit behaviour. Do not
        // hide the existing world if the imported scene is 100x too large/small.
        if (size.x < 5000 || size.x > 7500 || size.z < 3500 || size.z > 6000 ||
            size.y < 450 || size.y > 850) {
          throw new Error(
            'FBX scale check failed: bounds ' +
            size.x.toFixed(1) + ' × ' + size.y.toFixed(1) + ' × ' +
            size.z.toFixed(1) + ' m.'
          );
        }

        const chunks = [];
        object.traverse((child) => {
          // A multi-material FBX model is a Group with multiple unnamed Mesh
          // children. Toggle the named Group so all of its material submeshes
          // remain together; single-material chunks are Mesh objects themselves.
          const originalName = child.userData?.originalName || child.name || '';
          if (!/^Chunk_X[+-]\d+_Y[+-]\d+/.test(originalName)) return;
          const box = new THREE.Box3().setFromObject(child);
          if (!asFiniteBounds(box)) return;
          chunks.push({ object: child, center: box.getCenter(new THREE.Vector3()) });
        });

        diagnostics = countSceneGeometry(object);
        diagnostics.anchorAlignment = {
          groundY: anchorGroundY,
          meshBaseY: placedAnchorBox.min.y,
          verticalError: anchorVerticalError
        };
        if (diagnostics.meshes < 35 || diagnostics.chunks < 20 || diagnostics.landmarks < 10 ||
            diagnostics.vertices < 200000 || diagnostics.triangles < 150000) {
          throw new Error('FBX scene content check failed: ' + JSON.stringify(diagnostics));
        }

        root = object;
        rootBounds = bounds;
        chunkNodes = chunks;
        root.visible = false;
        scene.add(root);
        loadState = 'loaded';
        report();
        return root;
      } catch (error) {
        loadError = error && error.message ? error.message : String(error);
        loadState = 'failed';
        if (root && root.parent) root.parent.remove(root);
        root = null;
        rootBounds = null;
        chunkNodes = [];
        setBaseLayerVisibility(true);
        console.error('East Kowloon FBX load failed:', error);
        report();
        return null;
      } finally {
        loadPromise = null;
      }
    })();

    return loadPromise;
  }

  function isInsideActiveBounds(position) {
    if (!rootBounds || !position) return false;
    const pad = config.activeBoundsPaddingMeters;
    return position.x >= rootBounds.min.x - pad && position.x <= rootBounds.max.x + pad &&
      position.z >= rootBounds.min.z - pad && position.z <= rootBounds.max.z + pad;
  }

  function update(position) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return active;

    if (!root && loadState === 'idle') {
      const distance = Math.hypot(position.x - anchorWorld.x, position.z - anchorWorld.z);
      if (distance <= config.preloadRadiusMeters) void load();
    }

    const nextActive = !!root && isInsideActiveBounds(position);
    if (nextActive !== active) {
      active = nextActive;
      if (root) root.visible = active;
      setBaseLayerVisibility(!active);
      report();
    }

    if (root && active) {
      root.visible = true;
      const maxDistance = config.chunkRenderRadiusMeters;
      for (const chunk of chunkNodes) {
        chunk.object.visible = chunk.center.distanceTo(new THREE.Vector3(position.x, chunk.center.y, position.z)) <= maxDistance + 760;
      }
    }
    return active;
  }

  function shouldReplaceChunk(cx, cz) {
    if (!active || !rootBounds) return false;
    const size = config.worldChunkSizeMeters;
    const minX = cx * size, maxX = minX + size;
    const minZ = cz * size, maxZ = minZ + size;
    return maxX >= rootBounds.min.x && minX <= rootBounds.max.x &&
      maxZ >= rootBounds.min.z && minZ <= rootBounds.max.z;
  }

  return {
    update,
    load,
    shouldReplaceChunk,
    get isActive() { return active; },
    get state() { return loadState; },
    get status() {
      return {
        state: loadState,
        active,
        error: loadError,
        bounds: rootBounds ? {
          min: rootBounds.min.toArray(),
          max: rootBounds.max.toArray()
        } : null,
        diagnostics: diagnostics ? { ...diagnostics } : null,
        anchor: { ...config.anchorWgs84 }
      };
    }
  };
}
