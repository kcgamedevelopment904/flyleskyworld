import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MANIFEST_URL = new URL('../assets/hkgtat0/manifest.json', import.meta.url);
const WORKER_URL = new URL('./workers/hkgtat0-chunk.worker.js', import.meta.url);

function disposeTree(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        for (const key of Object.keys(material)) {
          const value = material[key];
          if (value?.isTexture) value.dispose();
        }
        material.dispose();
      }
    }
  });
}

export function createHKGTAT0Streamer({ THREE, project, terrainHeight, chunkSize = 800 }) {
  const loader = new GLTFLoader();
  const worker = typeof Worker === 'function'
    ? new Worker(WORKER_URL, { type: 'module' })
    : null;
  let manifestPromise = null;
  let requestId = 0;
  const pending = new Map();
  const activeChunks = new Map();

  function readManifest() {
    if (!manifestPromise) {
      manifestPromise = fetch(MANIFEST_URL, { cache: 'no-cache' }).then((response) => {
        if (!response.ok) throw new Error('HKGTAT0 manifest HTTP ' + response.status);
        return response.json();
      }).then((manifest) => {
        if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets)) {
          throw new Error('HKGTAT0 manifest schema invalid');
        }
        return manifest;
      });
    }
    return manifestPromise;
  }

  function selectAssets(assets, cx, cz) {
    if (!worker) return Promise.resolve(assets.filter((asset) =>
      Number.isFinite(asset.lat) && Number.isFinite(asset.lon) &&
      Number.isFinite(asset.x) && Number.isFinite(asset.z) &&
      Math.floor(asset.x / chunkSize) === cx && Math.floor(asset.z / chunkSize) === cz
    ));
    const id = ++requestId;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      worker.postMessage({ id, type: 'select-assets', assets, cx, cz, chunkSize });
    });
  }

  if (worker) worker.addEventListener('message', (event) => {
    const resolve = pending.get(event.data?.id);
    if (!resolve) return;
    pending.delete(event.data.id);
    resolve(Array.isArray(event.data.assets) ? event.data.assets : []);
  });

  async function loadChunk(cx, cz, targetGroup) {
    const key = cx + ':' + cz;
    activeChunks.set(key, true);
    try {
      const manifest = await readManifest();
      if (manifest.status !== 'ready') return { loaded: 0, skipped: manifest.assets.length, reason: manifest.status };
      const projected = manifest.assets
        .filter((asset) => asset && asset.license?.status === 'verified' &&
          typeof asset.glb === 'string' && asset.glb.endsWith('.glb') &&
          Number.isFinite(asset.lat) && Number.isFinite(asset.lon))
        .map((asset) => {
          const point = project(asset.lat, asset.lon);
          return { ...asset, x: point.x, z: point.z };
        });
      const selected = await selectAssets(projected, cx, cz);
      if (!activeChunks.has(key) || !targetGroup.parent) return { loaded: 0, skipped: selected.length, reason: 'chunk-disposed' };
      let loaded = 0;
      for (const asset of selected) {
        if (!activeChunks.has(key) || !targetGroup.parent) break;
        try {
          const gltf = await new Promise((resolve, reject) => loader.load(asset.glb, resolve, undefined, reject));
          if (!activeChunks.has(key) || !targetGroup.parent) {
            disposeTree(gltf.scene);
            break;
          }
          const model = gltf.scene;
          model.name = 'hkgtat0-' + asset.id;
          model.position.set(asset.x, terrainHeight(asset.x, asset.z) + (Number(asset.yOffset) || 0), asset.z);
          model.rotation.y = Number(asset.rotationY) || 0;
          const scale = Number(asset.scale) || 1;
          model.scale.setScalar(scale);
          model.traverse((node) => {
            if (node.isMesh) {
              node.castShadow = true;
              node.receiveShadow = true;
            }
          });
          targetGroup.add(model);
          loaded++;
        } catch (error) {
          console.warn('[FLYLE HKGTAT0] asset load failed:', asset.id, error);
        }
      }
      return { loaded, skipped: selected.length - loaded, reason: 'complete' };
    } catch (error) {
      console.warn('[FLYLE HKGTAT0] manifest/worker unavailable:', error);
      return { loaded: 0, skipped: 0, reason: 'pipeline-unavailable' };
    }
  }

  function disposeChunk(cx, cz) {
    activeChunks.delete(cx + ':' + cz);
  }

  function dispose() {
    activeChunks.clear();
    if (worker) worker.terminate();
    for (const resolve of pending.values()) resolve([]);
    pending.clear();
  }

  return { loadChunk, disposeChunk, dispose };
}
