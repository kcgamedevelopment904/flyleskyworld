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

function filterAssets(assets, cx, cz, chunkSize) {
  return assets.filter((asset) =>
    Number.isFinite(asset.x) && Number.isFinite(asset.z) &&
    Math.floor(asset.x / chunkSize) === cx &&
    Math.floor(asset.z / chunkSize) === cz
  );
}

export function createHKGTAT0Streamer({ THREE, project, terrainHeight, chunkSize = 800 }) {
  const loader = new GLTFLoader();
  let worker = null;
  try {
    if (typeof Worker === 'function') worker = new Worker(WORKER_URL, { type: 'module' });
  } catch (error) {
    console.warn('[FLYLE HKGTAT0] Worker unavailable; using main-thread selection:', error);
  }

  let manifestPromise = null;
  let requestId = 0;
  const pending = new Map();
  // Each active chunk owns its network abort controller. The map identity also
  // prevents an old request from attaching into a newly-created chunk at same cx/cz.
  const activeChunks = new Map();

  function readManifest() {
    if (!manifestPromise) {
      manifestPromise = fetch(MANIFEST_URL, { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw new Error('HKGTAT0 manifest HTTP ' + response.status);
          return response.json();
        })
        .then((manifest) => {
          if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets)) {
            throw new Error('HKGTAT0 manifest schema invalid');
          }
          return manifest;
        })
        .catch((error) => {
          // Do not permanently cache a transient network or parsing failure.
          manifestPromise = null;
          throw error;
        });
    }
    return manifestPromise;
  }

  function recoverWorker(event) {
    event?.preventDefault?.();
    if (!worker) return;
    const failedWorker = worker;
    worker = null;
    failedWorker.terminate();
    for (const request of pending.values()) {
      request.resolve(filterAssets(request.assets, request.cx, request.cz, chunkSize));
    }
    pending.clear();
    console.warn('[FLYLE HKGTAT0] Worker failed; switched to main-thread selection.');
  }

  if (worker) {
    worker.addEventListener('message', (event) => {
      const request = pending.get(event.data?.id);
      if (!request) return;
      pending.delete(event.data.id);
      request.resolve(Array.isArray(event.data.assets) ? event.data.assets : []);
    });
    worker.addEventListener('error', recoverWorker);
    worker.addEventListener('messageerror', recoverWorker);
  }

  function selectAssets(assets, cx, cz) {
    if (!worker) return Promise.resolve(filterAssets(assets, cx, cz, chunkSize));
    const id = ++requestId;
    return new Promise((resolve) => {
      pending.set(id, { resolve, assets, cx, cz });
      try {
        worker.postMessage({ id, type: 'select-assets', assets, cx, cz, chunkSize });
      } catch (error) {
        pending.delete(id);
        console.warn('[FLYLE HKGTAT0] Worker request failed; using main thread:', error);
        resolve(filterAssets(assets, cx, cz, chunkSize));
      }
    });
  }

  async function loadChunk(cx, cz, targetGroup) {
    const key = cx + ':' + cz;
    const previous = activeChunks.get(key);
    previous?.abort();
    const controller = new AbortController();
    activeChunks.set(key, controller);
    const isCurrent = () => activeChunks.get(key) === controller && !!targetGroup.parent;

    try {
      const manifest = await readManifest();
      if (!isCurrent()) return { loaded: 0, skipped: 0, reason: 'chunk-disposed' };
      if (manifest.status !== 'ready') {
        return { loaded: 0, skipped: manifest.assets.length, reason: manifest.status };
      }

      const projected = [];
      for (const asset of manifest.assets) {
        if (!asset || asset.license?.status !== 'verified' ||
            typeof asset.glb !== 'string' || !asset.glb.toLowerCase().endsWith('.glb') ||
            !Number.isFinite(asset.lat) || !Number.isFinite(asset.lon)) continue;
        try {
          const point = project(asset.lat, asset.lon);
          if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z)) continue;
          projected.push({ ...asset, x: point.x, z: point.z });
        } catch (error) {
          console.warn('[FLYLE HKGTAT0] invalid asset projection:', asset.id, error);
        }
      }

      const selected = await selectAssets(projected, cx, cz);
      if (!isCurrent()) return { loaded: 0, skipped: selected.length, reason: 'chunk-disposed' };

      let loaded = 0;
      for (const asset of selected) {
        if (!isCurrent()) break;
        try {
          // GLB files should be self-contained (embedded buffers and textures)
          // so one AbortController can cancel the complete asset download.
          const assetUrl = new URL(asset.glb, document.baseURI).href;
          const response = await fetch(assetUrl, { signal: controller.signal, cache: 'force-cache' });
          if (!response.ok) throw new Error('GLB HTTP ' + response.status);
          const bytes = await response.arrayBuffer();
          if (!isCurrent()) break;
          const basePath = new URL('.', assetUrl).href;
          const gltf = await loader.parseAsync(bytes, basePath);
          if (!isCurrent()) {
            disposeTree(gltf.scene);
            break;
          }

          const model = gltf.scene;
          model.name = 'hkgtat0-' + asset.id;
          const groundY = terrainHeight(asset.x, asset.z);
          const yOffset = Number(asset.yOffset);
          const scaleValue = Number(asset.scale);
          model.position.set(
            asset.x,
            (Number.isFinite(groundY) ? groundY : 0) + (Number.isFinite(yOffset) ? yOffset : 0),
            asset.z
          );
          model.rotation.y = Number.isFinite(Number(asset.rotationY)) ? Number(asset.rotationY) : 0;
          model.scale.setScalar(Number.isFinite(scaleValue) && scaleValue > 0 ? scaleValue : 1);
          model.traverse((node) => {
            if (node.isMesh) {
              node.castShadow = true;
              node.receiveShadow = true;
            }
          });
          targetGroup.add(model);
          loaded++;
        } catch (error) {
          if (error?.name === 'AbortError' || controller.signal.aborted) break;
          console.warn('[FLYLE HKGTAT0] asset load failed:', asset.id, error);
        }
      }
      return {
        loaded,
        skipped: selected.length - loaded,
        reason: isCurrent() ? 'complete' : 'chunk-disposed'
      };
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        return { loaded: 0, skipped: 0, reason: 'chunk-disposed' };
      }
      console.warn('[FLYLE HKGTAT0] manifest/worker unavailable:', error);
      return { loaded: 0, skipped: 0, reason: 'pipeline-unavailable' };
    }
  }

  function disposeChunk(cx, cz) {
    const key = cx + ':' + cz;
    activeChunks.get(key)?.abort();
    activeChunks.delete(key);
  }

  function dispose() {
    for (const controller of activeChunks.values()) controller.abort();
    activeChunks.clear();
    if (worker) worker.terminate();
    worker = null;
    for (const request of pending.values()) {
      request.resolve(filterAssets(request.assets, request.cx, request.cz, chunkSize));
    }
    pending.clear();
  }

  return { loadChunk, disposeChunk, dispose };
}
