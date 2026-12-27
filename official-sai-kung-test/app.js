const API_BASE = 'https://data.map.gov.hk/api/3d-data/3dtiles/f2/tileset.json';
const CESIUM_VERSION = '1.148.1';
const TOWN_CENTER = [22.38147, 114.27246]; // Sai Kung Town Centre reference point
const ROUTE = [
  [22.381400, 114.270509],
  [22.382149, 114.270999],
  [22.381831, 114.271688],
  [22.381593, 114.271988],
  [22.381402, 114.272232],
  [22.381891, 114.272684],
  [22.381847, 114.272994],
  [22.381590, 114.273326],
  [22.381300, 114.273228]
];
const STUDY = {
  west: 114.2694,
  east: 114.2741,
  south: 22.3805,
  north: 22.3827,
  centerLon: 114.27205,
  centerLat: 22.38172
};

const $ = (id) => document.getElementById(id);
const apiKeyInput = $('api-key');
const guardianConfirm = $('guardian-confirm');
const loadButton = $('load-data');
const removeButton = $('remove-data');
const stateLabel = $('connection-state');
const errorLabel = $('connection-error');
const mapMessage = $('map-loading');
const loadProgress = $('load-progress');
const deviceModeLabel = $('device-mode');
const fpsLabel = $('fps');
const loadedLabel = $('tile-loads');
const pendingLabel = $('tile-pending');
const memoryLabel = $('gpu-memory');
const qualityLabel = $('quality-value');
const diagnosticNote = $('diagnostic-note');

let viewer = null;
let tileset = null;
let tileLoads = 0;
let tileUnloads = 0;
let pendingRequests = 0;
let tileProcessing = 0;
let currentQuality = 'smooth';
let lastFrameSample = performance.now();
let framesSinceSample = 0;
let rafStatsStarted = false;
let studyMarkerEntities = [];

const isTouchDevice = () =>
  navigator.maxTouchPoints > 1 || window.matchMedia('(pointer: coarse)').matches;

function setState(message) {
  stateLabel.textContent = message;
  diagnosticNote.textContent = message;
}

function setError(message) {
  errorLabel.textContent = message || '';
}

function showMapMessage(title, message, spinning = false) {
  mapMessage.classList.remove('hidden');
  mapMessage.innerHTML = `
    ${spinning ? '<div class="spinner"></div>' : ''}
    <strong>${title}</strong>
    <span>${message}</span>
  `;
}

function hideMapMessage() {
  mapMessage.classList.add('hidden');
}

function currentTileOptions() {
  const touch = isTouchDevice();
  if (currentQuality === 'detail' && !touch) {
    return { maximumScreenSpaceError: 16, cacheBytes: 160 * 1024 * 1024, maximumCacheOverflowBytes: 48 * 1024 * 1024 };
  }
  if (currentQuality === 'detail' && touch) {
    return { maximumScreenSpaceError: 24, cacheBytes: 112 * 1024 * 1024, maximumCacheOverflowBytes: 32 * 1024 * 1024 };
  }
  return { maximumScreenSpaceError: touch ? 34 : 28, cacheBytes: touch ? 72 * 1024 * 1024 : 112 * 1024 * 1024, maximumCacheOverflowBytes: 24 * 1024 * 1024 };
}

function addStudyOverlays() {
  const C = Cesium;
  const positions = ROUTE.map(([lat, lon]) => C.Cartesian3.fromDegrees(lon, lat));
  viewer.entities.add({
    id: 'study-route',
    polyline: {
      positions,
      width: 3,
      material: new C.PolylineGlowMaterialProperty({ glowPower: 0.12, color: C.Color.fromCssColorString('#72d4e5') }),
      arcType: C.ArcType.GEODESIC,
      clampToGround: true,
      classificationType: C.ClassificationType.CESIUM_3D_TILE
    }
  });
  viewer.entities.add({
    id: 'study-area-boundary',
    polyline: {
      positions: C.Cartesian3.fromDegreesArray([
        STUDY.west, STUDY.south,
        STUDY.east, STUDY.south,
        STUDY.east, STUDY.north,
        STUDY.west, STUDY.north,
        STUDY.west, STUDY.south
      ]),
      width: 1,
      clampToGround: true,
      classificationType: C.ClassificationType.CESIUM_3D_TILE,
      material: C.Color.fromCssColorString('#d4ad75').withAlpha(0.8)
    }
  });
  const villa = ROUTE[0];
  const town = TOWN_CENTER;
  const villaEntity = viewer.entities.add({
    id: 'villa-marker',
    position: C.Cartesian3.fromDegrees(villa[1], villa[0], 0),
    point: { pixelSize: 12, color: C.Color.fromCssColorString('#e0b56f'), outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    label: { text: '西貢海灣別墅', font: 'bold 13px sans-serif', fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -22), disableDepthTestDistance: Number.POSITIVE_INFINITY }
  });
  const townEntity = viewer.entities.add({
    id: 'town-marker',
    position: C.Cartesian3.fromDegrees(town[1], town[0], 0),
    point: { pixelSize: 10, color: C.Color.fromCssColorString('#72d4e5'), outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    label: { text: '西貢市中心方向', font: 'bold 12px sans-serif', fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -22), disableDepthTestDistance: Number.POSITIVE_INFINITY }
  });
  studyMarkerEntities = [
    { entity: villaEntity, lat: villa[0], lon: villa[1] },
    { entity: townEntity, lat: town[0], lon: town[1] }
  ];
}

async function alignStudyMarkersToTiles(activeTileset) {
  if (!viewer || !activeTileset || typeof viewer.scene.sampleHeightMostDetailed !== 'function' || !viewer.scene.sampleHeightSupported) {
    diagnosticNote.textContent = '此裝置未能從 3D 模型取樣地面高度；定位點仍以 WGS84 經緯度顯示。';
    return;
  }
  const positions = studyMarkerEntities.map(({ lat, lon }) => Cesium.Cartographic.fromDegrees(lon, lat));
  try {
    await viewer.scene.sampleHeightMostDetailed(positions, undefined, 1.0);
    if (tileset !== activeTileset) return;
    positions.forEach((position, index) => {
      if (position && Number.isFinite(position.height)) {
        const marker = studyMarkerEntities[index];
        marker.entity.position = Cesium.Cartesian3.fromDegrees(marker.lon, marker.lat, position.height + 2.5);
      }
    });
    viewer.scene.requestRender();
  } catch (error) {
    diagnosticNote.textContent = '3D 模型地面高度取樣未能完成；定位點仍以 WGS84 經緯度顯示。';
  }
}

function ensureViewer() {
  if (viewer) return true;
  if (!window.Cesium || !Cesium.Viewer) {
    setState('CesiumJS 程式庫未能載入');
    setError('CesiumJS CDN 載入失敗。請檢查網絡後重新整理。');
    showMapMessage('3D 引擎載入失敗', '無法下載 CesiumJS。此頁未有向地政總署發出資料請求。');
    return false;
  }
  try {
    viewer = new Cesium.Viewer('cesiumContainer', {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      baseLayer: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      infoBox: false,
      selectionIndicator: false,
      fullscreenButton: false,
      scene3DOnly: true,
      shouldAnimate: false,
      requestRenderMode: true,
      maximumRenderTimeChange: Number.POSITIVE_INFINITY,
      terrainProvider: new Cesium.EllipsoidTerrainProvider()
    });
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#0a1a26');
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#123144');
    viewer.scene.globe.enableLighting = false;
    viewer.scene.skyAtmosphere.show = false;
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 35;
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = 1800;
    viewer.scene.screenSpaceCameraController.enableCollisionDetection = true;
    addStudyOverlays();
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(STUDY.centerLon, STUDY.centerLat, 850),
      orientation: { heading: 0.25, pitch: Cesium.Math.toRadians(-58), roll: 0 },
      duration: 0
    });
    viewer.scene.postRender.addEventListener(onPostRender);
    startStatsLoop();
    deviceModeLabel.textContent = isTouchDevice() ? '觸控裝置' : '桌面';
    setQualityUi();
    hideMapMessage();
    showMapMessage('等待官方資料', '路線標記已就緒。輸入監護人取得的 API key 後，才會連接官方 3D Tiles。');
    return true;
  } catch (error) {
    setError('3D 檢視器初始化失敗。請嘗試較新的 Chrome、Edge 或 Safari。');
    setState('檢視器初始化失敗');
    showMapMessage('無法建立 3D 場景', '此裝置可能不支援所需 WebGL 功能。');
    return false;
  }
}

function onPostRender() {
  framesSinceSample++;
}

function startStatsLoop() {
  if (rafStatsStarted) return;
  rafStatsStarted = true;
  const tick = () => {
    const now = performance.now();
    const elapsed = now - lastFrameSample;
    if (elapsed >= 1000) {
      fpsLabel.textContent = viewer ? String(Math.round(framesSinceSample * 1000 / elapsed)) : '—';
      framesSinceSample = 0;
      lastFrameSample = now;
      if (tileset) {
        const memory = Number(tileset.totalMemoryUsageInBytes) || 0;
        memoryLabel.textContent = memory ? Math.round(memory / (1024 * 1024)) + ' MB' : '—';
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function setQualityUi() {
  document.querySelectorAll('[data-quality]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.quality === currentQuality);
  });
  qualityLabel.textContent = currentQuality === 'detail' ? '細節' : '流暢';
}

function applyQuality() {
  setQualityUi();
  if (!tileset) return;
  const options = currentTileOptions();
  tileset.maximumScreenSpaceError = options.maximumScreenSpaceError;
  tileset.cacheBytes = options.cacheBytes;
  tileset.maximumCacheOverflowBytes = options.maximumCacheOverflowBytes;
  viewer.scene.requestRender();
}

function moveToView(name) {
  if (!ensureViewer()) return;
  const views = {
    overview: { lon: STUDY.centerLon, lat: STUDY.centerLat, height: 850, heading: 0.25, pitch: -58 },
    villa: { lon: 114.27055, lat: 22.38145, height: 300, heading: 0.55, pitch: -48 },
    town: { lon: 114.27315, lat: 22.38155, height: 300, heading: 0.1, pitch: -48 }
  };
  const view = views[name] || views.overview;
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(view.lon, view.lat, view.height),
    orientation: { heading: view.heading, pitch: Cesium.Math.toRadians(view.pitch), roll: 0 },
    duration: 1.1
  });
}

function setProgress(pending, processing) {
  pendingRequests = pending;
  tileProcessing = processing;
  pendingLabel.textContent = String(pending + processing);
  const total = pending + processing;
  loadProgress.style.width = total === 0 && tileset?.tilesLoaded ? '100%' : Math.max(5, Math.min(95, 100 / (1 + total / 2))) + '%';
}

async function loadOfficialTiles() {
  if (!guardianConfirm.checked) {
    apiKeyInput.value = '';
    setError('請先由監護人閱讀並確認官方使用條款。');
    return;
  }
  let key = apiKeyInput.value.trim();
  if (!key) {
    setError('請輸入由監護人協助取得的 API key。');
    return;
  }
  if (!ensureViewer()) {
    apiKeyInput.value = '';
    return;
  }

  loadButton.disabled = true;
  removeButton.disabled = true;
  setError('');
  setState('正在連接地政總署官方 3D Tiles…');
  showMapMessage('正在連接官方 3D 資料', '只會載入目前鏡頭附近的分塊；首次連接需要網絡。', true);
  loadProgress.style.width = '2%';

  if (tileset) {
    viewer.scene.primitives.remove(tileset);
    tileset = null;
  }

  const endpoint = new URL(API_BASE);
  endpoint.searchParams.set('key', key);
  key = '';

  try {
    // The key is held only in this function's local memory and never persisted.
    const options = currentTileOptions();
    const loadedTileset = await Cesium.Cesium3DTileset.fromUrl(endpoint.href, {
      maximumScreenSpaceError: options.maximumScreenSpaceError,
      cacheBytes: options.cacheBytes,
      maximumCacheOverflowBytes: options.maximumCacheOverflowBytes,
      cullWithChildrenBounds: true,
      cullRequestsWhileMoving: true,
      dynamicScreenSpaceError: true,
      enableCollision: false,
      shadows: Cesium.ShadowMode.DISABLED
    });
    tileset = loadedTileset;
    tileLoads = 0;
    tileUnloads = 0;
    loadedTileset.tileLoad.addEventListener(() => {
      tileLoads++;
      loadedLabel.textContent = String(tileLoads);
    });
    loadedTileset.tileUnload.addEventListener(() => {
      tileUnloads++;
    });
    loadedTileset.loadProgress.addEventListener((pending, processing) => setProgress(pending, processing));
    loadedTileset.allTilesLoaded.addEventListener(() => {
      setProgress(0, 0);
      alignStudyMarkersToTiles(loadedTileset);
      loadProgress.style.width = '100%';
      setState('官方模型已載入，正在顯示西貢測試區域');
      hideMapMessage();
    });
    viewer.scene.primitives.add(loadedTileset);
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(STUDY.centerLon, STUDY.centerLat, 850),
      orientation: { heading: 0.25, pitch: Cesium.Math.toRadians(-58), roll: 0 },
      duration: 0.8
    });
    apiKeyInput.value = '';
    removeButton.disabled = false;
    setState('官方 3D Tiles 已連接');
    diagnosticNote.textContent = '正在依鏡頭視野串流官方分塊。橫移離開測試區會回到西貢走廊。';
    showMapMessage('官方模型已連接', '模型正在依鏡頭視野載入。請稍候讓細節逐步顯示。', true);
  } catch (error) {
    // Do not print the request URL: it contains the API key.
    const status = Number(error?.statusCode || error?.status);
    setState('官方 API 連接失敗');
    setError(status ? '官方 API 回應 HTTP ' + status + '。請確認 key 已啟用，或聯絡地政總署。' : '無法連接官方 3D Tiles。請檢查 key、網絡及 API 服務狀態。');
    showMapMessage('未能載入官方模型', '正式遊戲沒有受到影響。你可檢查 API key 或稍後重試。');
  } finally {
    // The key is deliberately not retained in the form, even after a failed request.
    apiKeyInput.value = '';
    loadButton.disabled = !guardianConfirm.checked;
  }
}

function unloadTiles() {
  if (tileset && viewer) {
    viewer.scene.primitives.remove(tileset);
    tileset = null;
  }
  tileLoads = 0;
  loadedLabel.textContent = '0';
  pendingLabel.textContent = '0';
  memoryLabel.textContent = '—';
  loadProgress.style.width = '0';
  removeButton.disabled = true;
  setState('官方模型已卸載');
  showMapMessage('官方模型已卸載', '西貢路線標記仍保留；沒有持續載入官方 tile。');
  if (viewer) viewer.scene.requestRender();
}

function keepCameraNearStudyArea() {
  if (!viewer || !tileset) return;
  const cartographic = viewer.camera.positionCartographic;
  if (!cartographic) return;
  const lon = Cesium.Math.toDegrees(cartographic.longitude);
  const lat = Cesium.Math.toDegrees(cartographic.latitude);
  const outside = lon < STUDY.west - 0.004 || lon > STUDY.east + 0.004 ||
    lat < STUDY.south - 0.003 || lat > STUDY.north + 0.003;
  if (outside) moveToView('overview');
}

function bindUi() {
  guardianConfirm.addEventListener('change', () => {
    loadButton.disabled = !guardianConfirm.checked;
    if (!guardianConfirm.checked) setError('未確認官方條款前，不會載入官方資料。');
    else setError('');
  });
  loadButton.addEventListener('click', loadOfficialTiles);
  removeButton.addEventListener('click', unloadTiles);
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => moveToView(button.dataset.view));
  });
  document.querySelectorAll('[data-quality]').forEach((button) => {
    button.addEventListener('click', () => {
      currentQuality = button.dataset.quality;
      applyQuality();
    });
  });
  window.addEventListener('resize', () => viewer?.resize());
}

async function waitForCesium() {
  if (window.Cesium?.Viewer) return;
  const script = document.querySelector('script[src*="Cesium.js"]');
  if (!script) throw new Error('CesiumJS script element not found');
  await new Promise((resolve, reject) => {
    if (window.Cesium?.Viewer) return resolve();
    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', reject, { once: true });
  });
  if (!window.Cesium?.Viewer) throw new Error('CesiumJS global is unavailable after script load');
}

bindUi();
waitForCesium().then(() => {
  if (!ensureViewer()) return;
  viewer.camera.moveEnd.addEventListener(keepCameraNearStudyArea);
}).catch(() => {
  setState('CesiumJS 程式庫未能載入');
  setError('CesiumJS CDN 載入失敗。請檢查網絡後重新整理。');
  showMapMessage('3D 引擎載入失敗', '無法下載 CesiumJS。此頁未有向地政總署發出資料請求。');
});
