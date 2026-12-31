// ===========================================================================
// FLYLE：巨星特首 — 次世代 1:1 真實世界引擎
// Part 1 · 核心、音效合成、渲染器、天空天氣、地形海洋
// ===========================================================================
import * as THREE from 'three';
import { createAudioSystem } from './src/audio-system.js';
import { eastKowloonBuildingBudget, prioritizeEastKowloonBuildings } from './src/east-kowloon-plan.js';
import { generateProceduralBuildings, prioritizeSaiKungBuildings } from './src/city-generation.js';
import { projectBuildingFootprint, polygonSelfIntersects } from './src/building-footprints.js';
import { buildSaiKungSidewalks, saiKungLandmarksForChunk, buildSaiKungWindowPlacements } from './src/saikung-streetscape.js';
import { buildSaiKungPedestrianGroup } from './src/sai-kung-pedestrian.js';
import { buildSaiKungOfficialTransportGroup } from './src/sai-kung-official-transport.js';
import { createEastKowloonFbxRegion } from './src/east-kowloon-fbx.js';
import { createSaiKungTownFbxRegion } from './src/sai-kung-town-fbx.js';
import { SAI_KUNG_TOWN_FBX_DEFAULTS, SAI_KUNG_TOWN_FBX_REGISTRATION } from './src/sai-kung-town-fbx-config.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  WORLD_AIRPORTS, AIRPORT_TYPE_NAME, COUNTRY_NAMES, AIRPORT_ZH, CITIES, WORLD_LAND,
  HK_SAIKUNG, HK_MAJOR_ROADS, HK_BUS_ROUTES, HK_DISTRICTS, VILLA, SAIKUNG_BBOX,
  AIRPORT_BY_CODE, airportLabel, locatePlace, nearestAirport, DEM_TERRAIN_ZOOM, DEM_TERRAIN_URL
} from './world-map-data.js';
// Correct the legacy display name while preserving the confirmed geographic coordinates.
VILLA.name = '香港西貢海灣別墅';
for (const _a of WORLD_AIRPORTS) AIRPORT_BY_CODE[_a[0]] = _a;
// Keep the active DEM at high detail even with an older map-data bundle.
const ACTIVE_DEM_ZOOM = Math.max(15, DEM_TERRAIN_ZOOM);
// Preserve the first real startup error if asynchronous DEM requests finish later.
let startupFailed = false;

// ---------------------------------------------------------------------------
// 基本工具
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
function fmtMoney(v) {
  if (v >= 1e12) return `HK$ ${(v / 1e12).toFixed(2)} 兆`;
  if (v >= 1e8) return `HK$ ${Math.round(v / 1e8).toLocaleString('en-US')} 億`;
  if (v >= 1e4) return `HK$ ${(v / 1e4).toFixed(1)} 萬`;
  return `HK$ ${Math.round(v).toLocaleString('en-US')}`;
}
function seedNoise(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, z) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { v += vnoise(x * f, z * f) * amp; amp *= 0.5; f *= 2.05; }
  return v;
}
function pointInPoly(lat, lon, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function canvasTexture(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); }
        m.dispose();
      }
    }
  });
}
function toast(html, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = html;
  $('toast-stack').appendChild(el);
  while ($('toast-stack').children.length > 4) $('toast-stack').firstChild.remove();
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 520); }, 4200);
}
let subtitleTimer = null;
function showSubtitle(text, ms = 3000) {
  const el = $('subtitle');
  el.textContent = text; el.classList.add('show');
  clearTimeout(subtitleTimer);
  subtitleTimer = setTimeout(() => el.classList.remove('show'), ms);
}
function dismissIntro() { const el = $('intro'); if (el) el.classList.remove('show'); }
function speakHK(text) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return false;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    utterance.voice = voices.find(v => /^zh-HK/i.test(v.lang)) || voices.find(v => /^zh/i.test(v.lang)) || null;
    utterance.lang = 'zh-HK'; utterance.rate = 0.96; utterance.pitch = 1; utterance.volume = 0.9;
    speechSynthesis.cancel(); speechSynthesis.speak(utterance); return true;
  } catch (_) { return false; }
}

// ---------------------------------------------------------------------------
// 遊戲狀態與存檔
// ---------------------------------------------------------------------------
const G = {
  quality: 'ultra', bloom: true, shadows: true, audioOn: true,
  touch: matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window,
  camMode: 'chase', weather: 'sunny',
  started: false, ready: false, phoneOpen: false, cameraOpen: false, transitOpen: false, flight: false,
  money: 885000000000, deter: 78, fame: 92, approve: 61,
  carId: 'gold', installed: [], photos: [],
  deterMax: 100, frame: 0, fps: 0, drone: false, escort: false,
  radioCh: 'off', nearAirport: null, nearAirportDist: 99999, navTarget: null,
  stats: { deals: 0, strikes: 0, fans: 0 }, socialPosts: [],
  ctos: { installed: false, blackout: false, greenWaveUntil: 0, busBoostUntil: 0 },
  onFoot: false, vehicleMode: 'car', envRT: null, startedAt: 0
};
const SAVE_KEY = 'flyle_save_v2';
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s) {
      for (const k of ['money', 'deter', 'fame', 'approve', 'carId', 'weather', 'quality', 'camMode', 'audioOn', 'touch', 'installed', 'photos', 'radioCh', 'stats', 'socialPosts', 'ctos']) {
        if (s[k] !== undefined) G[k] = s[k];
      }
    }
  } catch (e) { console.warn('save load', e); }
}
let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        money: G.money, deter: G.deter, fame: G.fame, approve: G.approve, carId: G.carId,
        weather: G.weather, quality: G.quality, camMode: G.camMode, audioOn: G.audioOn, touch: G.touch,
        installed: G.installed, photos: G.photos, radioCh: G.radioCh, stats: G.stats,
        socialPosts: G.socialPosts.slice(0, 30), ctos: G.ctos
      }));
    } catch (e) { toast('⚠️ 相簿儲存空間已滿，請刪除部分照片', 'warn'); }
  }, 350);
}
loadState();

// ---------------------------------------------------------------------------
// WGS84 → 公尺 投影
// ---------------------------------------------------------------------------
class GeoProjection {
  constructor(lat, lon) { this.setOrigin(lat, lon); }
  setOrigin(lat, lon) {
    this.lat = lat; this.lon = lon;
    this.mLat = 111320;
    this.mLon = 111320 * Math.cos(lat * DEG);
  }
  toWorld(lat, lon) { return { x: (lon - this.lon) * this.mLon, z: -(lat - this.lat) * this.mLat }; }
  toLatLon(x, z) { return { lat: this.lat - z / this.mLat, lon: this.lon + x / this.mLon }; }
}
let proj = new GeoProjection(VILLA.lat, VILLA.lon);
const origin = { lat: VILLA.lat, lon: VILLA.lon };
function setOrigin(lat, lon) {
  origin.lat = lat; origin.lon = lon;
  proj.setOrigin(lat, lon);
  loadElevationNeighborhood(lat, lon).catch(() => {});
}

// ---------------------------------------------------------------------------
// 音效系統由 src/audio-system.js 提供；保留原有 audio 控制器介面
// ---------------------------------------------------------------------------
const audio = createAudioSystem({ clamp, getCamera: () => camera, getGameState: () => G });

// ---------------------------------------------------------------------------
// 渲染器 / 場景 / 相機 / 後處理
// ---------------------------------------------------------------------------
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    // iPad/iPhone: avoid expensive MSAA and preserved back buffers during startup.
    antialias: !G.touch,
    powerPreference: G.touch ? 'low-power' : 'high-performance',
    preserveDrawingBuffer: !G.touch
  });
} catch (err) {
  const label = $('load-label');
  if (label) label.textContent = '圖像引擎啟動失敗：' + (err && err.message ? err.message : String(err)) + '。請重新載入；如仍失敗，請更新 iPadOS 或改用支援 WebGL 的瀏覽器。';
  console.error('FLYLE RENDERER INIT ERROR', err);
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, G.touch ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe0ea, 380, 2600);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 9000);
camera.position.set(10, 34, 60);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.45, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const sun = new THREE.DirectionalLight(0xfff2d0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -180; sun.shadow.camera.right = 180;
sun.shadow.camera.top = 180; sun.shadow.camera.bottom = -180;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 700;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);
const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x3a3222, 0.9);
scene.add(hemi);

// ---------------------------------------------------------------------------
// 天空
// ---------------------------------------------------------------------------
const skyUniforms = {
  top: { value: new THREE.Color(0x2f6fb8) },
  bottom: { value: new THREE.Color(0xe8f1f6) },
  sunDir: { value: new THREE.Vector3(0.4, 0.55, 0.3).normalize() },
  sunColor: { value: new THREE.Color(0xfff2cc) },
  cloud: { value: 0.35 },
  night: { value: 0 }
};
const skyMat = new THREE.ShaderMaterial({
  uniforms: skyUniforms,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
    uniform float cloud; uniform float night; varying vec3 vDir;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    void main(){
      vec3 d = normalize(vDir);
      float t = clamp(d.y*1.35+0.08, 0.0, 1.0);
      vec3 col = mix(bottom, top, pow(t,0.75));
      float sd = max(dot(d, normalize(sunDir)), 0.0);
      col += sunColor * pow(sd, 900.0) * 6.0;
      col += sunColor * pow(sd, 12.0) * 0.28;
      float cl = n(d.xz*4.0/(0.35+d.y)) * n(d.xz*9.0/(0.4+d.y));
      cl = smoothstep(0.18,0.72,cl) * smoothstep(0.0,0.18,d.y) * cloud;
      vec3 cloudCol = mix(vec3(0.75,0.8,0.86), sunColor, 0.35) * (1.0-night*0.8);
      col = mix(col, cloudCol, cl*0.65);
      gl_FragColor = vec4(col,1.0);
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 20), skyMat);
sky.frustumCulled = false;
scene.add(sky);

// ---------------------------------------------------------------------------
// 天氣設定
// ---------------------------------------------------------------------------
const WEATHERS = {
  sunny:  { name: '維港晴空', icon: '☀️', top: 0x2b6cb5, bottom: 0xa9c8de, sun: 0xfff0cc, sunI: 1.9, hemi: 0.55, fog: 0xb9cfdd, fogN: 520, fogF: 3400, exp: 0.92, cloud: 0.3, rain: 0, night: 0, sunDir: [0.45, 0.62, 0.35] },
  sunset: { name: '太平山黃昏', icon: '🌇', top: 0x25365e, bottom: 0xf0a05e, sun: 0xffb066, sunI: 1.6, hemi: 0.45, fog: 0xc08f70, fogN: 420, fogF: 2800, exp: 0.98, cloud: 0.45, rain: 0, night: 0.15, sunDir: [-0.65, 0.22, 0.3] },
  night:  { name: '霓虹夜景', icon: '🌃', top: 0x060a1a, bottom: 0x18233d, sun: 0x8fa8ff, sunI: 0.32, hemi: 0.22, fog: 0x0b1220, fogN: 320, fogF: 2400, exp: 1.15, cloud: 0.2, rain: 0, night: 1, sunDir: [-0.3, 0.55, -0.4] },
  rain:   { name: '紅色暴雨', icon: '🌧️', top: 0x3a4550, bottom: 0x7f8d97, sun: 0xb8c4cc, sunI: 0.7, hemi: 0.5, fog: 0x6f7d86, fogN: 200, fogF: 1600, exp: 0.95, cloud: 0.85, rain: 1, night: 0.2, sunDir: [0.2, 0.7, 0.2] },
  storm:  { name: '黑色暴雨雷暴', icon: '⛈️', top: 0x0c1018, bottom: 0x28313b, sun: 0x8fa0b0, sunI: 0.25, hemi: 0.35, fog: 0x1d252c, fogN: 120, fogF: 1100, exp: 1.08, cloud: 1.0, rain: 2, night: 0.55, sunDir: [-0.2, 0.5, 0.3] }
};
function setWeather(key, immediate = false) {
  const w = WEATHERS[key] || WEATHERS.sunny;
  G.weather = key;
  skyUniforms.top.value.setHex(w.top);
  skyUniforms.bottom.value.setHex(w.bottom);
  skyUniforms.sunColor.value.setHex(w.sun);
  skyUniforms.sunDir.value.set(...w.sunDir).normalize();
  skyUniforms.cloud.value = w.cloud;
  skyUniforms.night.value = w.night;
  sun.color.setHex(w.sun); sun.intensity = w.sunI;
  hemi.intensity = w.hemi;
  scene.fog.color.setHex(w.fog); scene.fog.near = w.fogN; scene.fog.far = w.fogF;
  renderer.toneMappingExposure = w.exp;
  $('weather-chip').textContent = `${w.icon} ${w.name}`;
  if (rain) { rain.visible = w.rain > 0; rain.userData.mode = w.rain; }
  updateEnvironment();
  if (G.started) toast(`<b>${w.icon} ${w.name}</b><br>香港天文台私人氣象衛星已切換。`, 'good');
  saveState();
}
let envTimer = null;
function updateEnvironment() {
  clearTimeout(envTimer);
  envTimer = setTimeout(() => {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const s = new THREE.Scene();
      const m = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), skyMat.clone());
      s.add(m);
      const rt = pmrem.fromScene(s, 0.04);
      if (G.envRT) G.envRT.dispose();
      G.envRT = rt.texture;
      scene.environment = G.envRT;
      pmrem.dispose();
    } catch (e) { console.warn('env', e); }
  }, 60);
}
function applyQuality() {
  const ultra = G.quality === 'ultra';
  bloomPass.enabled = ultra && G.bloom;
  bloomPass.strength = ultra ? 0.55 : 0.2;
  renderer.shadowMap.enabled = G.shadows;
  sun.castShadow = G.shadows;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ultra ? (G.touch ? 1.5 : 2) : 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.needsUpdate = true;
  if (terrainMesh) buildTerrain(terrainCenter.x, terrainCenter.z);
}

// ---------------------------------------------------------------------------
// 海岸線柵格（西貢）＋ 地形高度
// ---------------------------------------------------------------------------
const BBOX = { s: SAIKUNG_BBOX[0], w: SAIKUNG_BBOX[1], n: SAIKUNG_BBOX[2], e: SAIKUNG_BBOX[3] };
const SEA = { W: 420, H: 360, data: null };
function buildSeaGrid() {
  const { W, H } = SEA;
  const data = new Uint8Array(W * H);
  const x2i = (lon) => Math.round((lon - BBOX.w) / (BBOX.e - BBOX.w) * (W - 1));
  const y2j = (lat) => Math.round((lat - BBOX.s) / (BBOX.n - BBOX.s) * (H - 1));
  const wall = (i, j) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const x = i + a, y = j + b; if (x >= 0 && x < W && y >= 0 && y < H) data[y * W + x] = 1; } };
  for (const seg of HK_SAIKUNG.coast) {
    for (let k = 1; k < seg.length; k++) {
      const [la1, lo1] = seg[k - 1], [la2, lo2] = seg[k];
      const i1 = x2i(lo1), j1 = y2j(la1), i2 = x2i(lo2), j2 = y2j(la2);
      const steps = Math.max(Math.abs(i2 - i1), Math.abs(j2 - j1), 1);
      for (let s = 0; s <= steps; s++) wall(Math.round(lerp(i1, i2, s / steps)), Math.round(lerp(j1, j2, s / steps)));
    }
  }
  // 從東側與南側已知海域洪水填充
  const q = [];
  for (const [la, lo] of [[22.369, 114.288], [22.39, 114.2885], [22.372, 114.287], [22.38, 114.289]]) {
    const i = x2i(lo), j = y2j(la);
    if (data[j * W + i] === 0) { data[j * W + i] = 2; q.push([i, j]); }
  }
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i + di, y = j + dj;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const idx = y * W + x;
      if (data[idx] === 0) { data[idx] = 2; q.push([x, y]); }
    }
  }
  SEA.data = data;
}
buildSeaGrid();
// Optional AWS Terrain Tiles (Terrarium). The route tile is loaded first and exposed in FLYLE_DEBUG.
const elevationTiles = new Map(), elevationPending = new Map(), elevationTileFailures = new Map();
let elevationCenterKey = '', elevationRetryTimer = null, elevationSource = 'procedural fallback · DEM not yet verified', elevationRefreshPending = false;
let elevationWorldRefreshCount = 0, lastElevationRefreshNewTileCount = 0, pendingElevationNewTileCount = 0;
function refreshElevationWorld(newTileCount = 0) {
  if (!G.ready || !elevationTiles.size) {
    elevationRefreshPending = true;
    pendingElevationNewTileCount += Math.max(0, Number(newTileCount) || 0);
    return;
  }
  elevationWorldRefreshCount++;
  lastElevationRefreshNewTileCount = Math.max(0, Number(newTileCount) || pendingElevationNewTileCount);
  pendingElevationNewTileCount = 0;
  // Rebuild the villa and its private driveway first: their height samples must
  // use the newly loaded DEM rather than the procedural fallback used at boot.
  if (villaGroup) buildVilla();
  buildTerrain(terrainCenter.x, terrainCenter.z);
  if (typeof chunks !== 'undefined' && typeof disposeChunk === 'function') {
    for (const ch of [...chunks.values()]) disposeChunk(ch);
    updateChunks(0, true);
  }
  elevationRefreshPending = false;
}
function elevationTileXY(lat, lon, z = ACTIVE_DEM_ZOOM) {
  const n = 2 ** z, safeLat = clamp(lat, -85.0511, 85.0511);
  const x = Math.floor((lon + 180) / 360 * n);
  const r = safeLat * DEG;
  const y = Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n);
  return { x: clamp(x, 0, n - 1), y: clamp(y, 0, n - 1), z, n };
}
async function loadElevationTile(x, y, z = ACTIVE_DEM_ZOOM) {
  const key = `${z}/${x}/${y}`;
  if (elevationTiles.has(key)) return elevationTiles.get(key);
  if (elevationPending.has(key)) return elevationPending.get(key);
  const task = (async () => {
    const ctrl = new AbortController(), timeout = setTimeout(() => ctrl.abort(), 6500);
    try {
      const url = DEM_TERRAIN_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      const res = await fetch(url, { mode: 'cors', signal: ctrl.signal, cache: 'force-cache' });
      if (!res.ok) throw new Error(`DEM HTTP ${res.status}`);
      const bmp = await createImageBitmap(await res.blob());
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      try {
        cx.drawImage(bmp, 0, 0);
        const tile = { data: cx.getImageData(0, 0, cv.width, cv.height).data, width: cv.width, height: cv.height };
        elevationTiles.set(key, tile);
        elevationTileFailures.delete(key);
        while (elevationTiles.size > 100) elevationTiles.delete(elevationTiles.keys().next().value);
        return tile;
      } finally { bmp.close?.(); }
    } catch (error) {
      elevationTileFailures.set(key, String(error && error.message ? error.message : error).slice(0, 180));
      while (elevationTileFailures.size > 100) elevationTileFailures.delete(elevationTileFailures.keys().next().value);
      throw error;
    } finally { clearTimeout(timeout); elevationPending.delete(key); }
  })();
  elevationPending.set(key, task);
  return task;
}
function sampleElevation(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85.0511) return null;
  const t = elevationTileXY(lat, lon), key = `${t.z}/${t.x}/${t.y}`, tile = elevationTiles.get(key);
  if (!tile) return null;
  const n = t.n, fx = (lon + 180) / 360 * n - t.x;
  const r = clamp(lat, -85.0511, 85.0511) * DEG;
  const fy = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n - t.y;
  // Bilinear interpolation reduces visible stepping between DEM pixels.
  const px = clamp(fx * tile.width - 0.5, 0, tile.width - 1);
  const py = clamp(fy * tile.height - 0.5, 0, tile.height - 1);
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(x0 + 1, tile.width - 1), y1 = Math.min(y0 + 1, tile.height - 1);
  const tx = px - x0, ty = py - y0, d = tile.data;
  const read = (x, y) => { const i = (y * tile.width + x) * 4; return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; };
  return lerp(lerp(read(x0, y0), read(x1, y0), tx), lerp(read(x0, y1), read(x1, y1), tx), ty);
}
// OSM road corridor from the villa entrance via 普通道、萬年街 and 敬民街 to Sai Kung town centre.
const SAIKUNG_TERRAIN_ROUTE = [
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

async function loadElevationNeighborhood(lat, lon, radius = 3) {
  const t = elevationTileXY(lat, lon), center = t.z + '/' + t.x + '/' + t.y;
  if (center === elevationCenterKey) return;
  if (elevationRetryTimer) { clearTimeout(elevationRetryTimer); elevationRetryTimer = null; }
  elevationCenterKey = center;
  const tileCountBeforeLoad = elevationTiles.size;
  const jobs = [], queued = new Set();
  // Prioritise every unique tile touched by the villa-to-town drive before
  // spending requests on the surrounding background neighborhood.
  for (const [routeLat, routeLon] of SAIKUNG_TERRAIN_ROUTE) {
    const routeTile = elevationTileXY(routeLat, routeLon);
    const key = `${routeTile.x}/${routeTile.y}`;
    if (!queued.has(key)) { queued.add(key); jobs.push([routeTile.x, routeTile.y]); }
  }
  const neighborhoodJobs = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = t.x + dx, y = t.y + dy, key = `${x}/${y}`;
    if (x >= 0 && x < t.n && y >= 0 && y < t.n && !queued.has(key)) {
      queued.add(key); neighborhoodJobs.push([x, y]);
    }
  }
  // Route corridor first; nearby terrain tiles follow from the origin outward.
  neighborhoodJobs.sort((a, b) =>
    (Math.abs(a[0] - t.x) + Math.abs(a[1] - t.y)) -
    (Math.abs(b[0] - t.x) + Math.abs(b[1] - t.y)));
  jobs.push(...neighborhoodJobs);
  let cursor = 0, loaded = 0, failed = 0;
  const workers = Array.from({ length: Math.min(6, jobs.length) }, async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      try { await loadElevationTile(job[0], job[1], t.z); loaded++; }
      catch (error) { failed++; }
    }
  });
  await Promise.all(workers);
  if (elevationCenterKey !== center) return;
  const routeTileKeys = [...new Set(SAIKUNG_TERRAIN_ROUTE.map(([routeLat, routeLon]) => {
    const routeTile = elevationTileXY(routeLat, routeLon);
    return `${routeTile.z}/${routeTile.x}/${routeTile.y}`;
  }))];
  const routeCovered = routeTileKeys.every(key => elevationTiles.has(key));
  const newlyLoadedTileCount = Math.max(0, elevationTiles.size - tileCountBeforeLoad);
  elevationSource = routeCovered ? 'AWS Terrarium DEM · Sai Kung route covered' :
    loaded > 0 ? 'partial AWS DEM · Sai Kung route using fallback' : 'procedural fallback · Sai Kung route DEM unavailable';
  // Only rebuild the world when new DEM pixels have actually entered the cache.
  // Failed-tile retries can otherwise repeatedly dispose and recreate every
  // active chunk even though no terrain height has changed.
  const refreshRequired = newlyLoadedTileCount > 0 || (elevationRefreshPending && G.ready && elevationTiles.size > 0);
  if (refreshRequired && (loaded > 0 || elevationRefreshPending)) {
    if ($('load-label') && !G.ready && !startupFailed) $('load-label').textContent = routeCovered ?
      '西貢別墅至市中心實測高程已載入' : '西貢部分高程已載入；主路線暫用備援地形';
    if (G.ready && typeof buildTerrain === 'function') {
      refreshElevationWorld(newlyLoadedTileCount);
      toast(routeCovered ? '⛰️ 西貢別墅至市中心實測高程已套用。' :
        '⛰️ 部分 DEM 已載入；西貢主路線仍使用備援地形。', routeCovered ? 'good' : 'warn');
    } else {
      elevationRefreshPending = true;
      pendingElevationNewTileCount += newlyLoadedTileCount;
    }
  }
  if (failed > 0) {
    elevationRetryTimer = setTimeout(() => {
      elevationRetryTimer = null;
      if (elevationCenterKey === center) {
        elevationCenterKey = '';
        loadElevationNeighborhood(lat, lon, radius).catch(() => {});
      }
    }, 15000);
  }
}
function getSaiKungDemStatus() {
  const routeTiles = [...new Set(SAIKUNG_TERRAIN_ROUTE.map(([lat, lon]) => {
    const t = elevationTileXY(lat, lon);
    return `${t.z}/${t.x}/${t.y}`;
  }))];
  const loaded = routeTiles.filter(key => elevationTiles.has(key));
  const pending = routeTiles.filter(key => elevationPending.has(key));
  const missing = routeTiles.filter(key => !elevationTiles.has(key));
  return {
    zoom: ACTIVE_DEM_ZOOM,
    source: elevationSource,
    cacheSize: elevationTiles.size,
    pendingTileCount: elevationPending.size,
    failedTileCount: elevationTileFailures.size,
    routeCheckpointCount: SAIKUNG_TERRAIN_ROUTE.length,
    routeTileCount: routeTiles.length,
    routeCovered: missing.length === 0,
    loadedRouteTiles: loaded,
    pendingRouteTiles: pending,
    missingRouteTiles: missing,
    failedRouteTiles: missing.filter(key => elevationTileFailures.has(key)).map(key => ({ key, error: elevationTileFailures.get(key) })),
    worldRefreshCount: elevationWorldRefreshCount,
    lastRefreshNewTileCount: lastElevationRefreshNewTileCount,
    pendingRefresh: elevationRefreshPending,
    pendingNewTileCount: pendingElevationNewTileCount,
    checkpoints: SAIKUNG_TERRAIN_ROUTE.map(([lat, lon]) => ({
      lat, lon,
      tile: (() => { const t = elevationTileXY(lat, lon); return `${t.z}/${t.x}/${t.y}`; })(),
      elevation: sampleElevation(lat, lon)
    }))
  };
}
function isSea(lat, lon) {
  if (lat < BBOX.s || lat > BBOX.n || lon < BBOX.w || lon > BBOX.e) return false;
  const i = Math.round((lon - BBOX.w) / (BBOX.e - BBOX.w) * (SEA.W - 1));
  const j = Math.round((lat - BBOX.s) / (BBOX.n - BBOX.s) * (SEA.H - 1));
  return SEA.data[j * SEA.W + i] === 2;
}

const VILLA_R = 78;
let drivewaySamples = [];
let drivewayReady = false;
let villaSpawn = { x: 0, y: 26, z: 46, yaw: Math.PI };
let airportFlatten = null;

function terrainHeight(x, z) {
  if (airportFlatten && Math.hypot(x - airportFlatten.x, z - airportFlatten.z) < airportFlatten.r) return airportFlatten.y;
  const { lat, lon } = proj.toLatLon(x, z);
  const nearVilla = Math.abs(lat - VILLA.lat) < 0.004 && Math.abs(lon - VILLA.lon) < 0.004;
  let h;
  if (isSea(lat, lon)) {
    h = -4.5;
  } else {
    const dVilla = Math.hypot(x, z);
    const city = locatePlace(lat, lon).cityRef;
    const amp = city && city.terrain === 'hills' ? 26 : city ? 8 : 18;
    const dem = sampleElevation(lat, lon);
    h = dem === null ? 4 + fbm(x * 0.0016, z * 0.0016) * amp + fbm(x * 0.012, z * 0.012) * 2.2 : dem;
    if (nearVilla && dVilla < VILLA_R) h = lerp(26, h, smoothstep(46, VILLA_R, dVilla));
  }
  if (nearVilla && drivewayReady && drivewaySamples.length) {
    let best = 1e9, by = h;
    for (const s of drivewaySamples) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < best) { best = d; by = s.y; }
    }
    if (best < 14) h = lerp(by, h, smoothstep(5, 14, best));
  }
  return h;
}

// ---------------------------------------------------------------------------
// 海洋
// ---------------------------------------------------------------------------
const oceanMat = new THREE.MeshPhysicalMaterial({
  color: 0x0b3d5c, roughness: 0.08, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06,
  transparent: true, opacity: 0.96, envMapIntensity: 1.4
});
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1), oceanMat);
ocean.rotation.x = -Math.PI / 2;
ocean.position.y = -3.4;
ocean.receiveShadow = false;
scene.add(ocean);

// East Kowloon is loaded only when the player approaches the region. The supplied
// FBX replaces overlapping streamed visuals, while existing OSM colliders remain.
const eastKowloonFbxRegion = createEastKowloonFbxRegion({
  scene,
  toWorld: (lat, lon) => proj.toWorld(lat, lon),
  terrainHeight,
  getTerrainMesh: () => terrainMesh,
  getOcean: () => ocean,
  isTouch: G.touch,
  onStatus: (status) => {
    if (status.state === 'loaded') toast('<b>東九龍 3D 城市場景已載入</b><br>啟德、九龍灣及觀塘區域模型已接通。', 'good');
    if (status.state === 'failed') toast('⚠️ 東九龍 FBX 載入失敗，已保留原有地圖。', 'warn');
  }
});

// Sai Kung town FBX is integrated into the same Three.js streaming lifecycle.
// Its official-control registration is intentionally blocked until the measured
// multi-point residual is <= 3 m. Base-game terrain/buildings and the separate
// 西貢海灣別墅 remain visible and authoritative while registration is pending.
const saiKungTownFbxRegion = createSaiKungTownFbxRegion({
  scene,
  toWorld: (lat, lon) => proj.toWorld(lat, lon),
  terrainHeight,
  assetUrl: new URL('./assets/sai-kung-town/3.0.fbx', import.meta.url).href,
  getVillaGroup: () => villaGroup,
  getVillaSpawn: () => villaSpawn,
  isTouch: G.touch,
  registration: SAI_KUNG_TOWN_FBX_REGISTRATION,
  settings: { ...SAI_KUNG_TOWN_FBX_DEFAULTS, replaceBaseChunks: false },
  onStatus: (status) => {
    if (status.phase === 'loaded') toast('西貢市中心 FBX 場景已載入（測試區）。', 'good');
    if (status.phase === 'blocked-georeference') console.info('[FLYLE Sai Kung FBX] awaiting verified official control fit:', status.registrationReason);
    if (status.phase === 'failed') toast('⚠️ 西貢市中心 FBX 測試模型載入失敗，已保留原有地圖與別墅。', 'warn');
  }
});

// ---------------------------------------------------------------------------
// 雨與閃電
// ---------------------------------------------------------------------------
let rain = null;
function buildRain() {
  const N = 5200;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = rand(-70, 70); pos[i * 3 + 1] = rand(0, 70); pos[i * 3 + 2] = rand(-70, 70);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0xbfd8ff, size: 0.12, transparent: true, opacity: 0.55, depthWrite: false });
  rain = new THREE.Points(g, m);
  rain.visible = false;
  rain.userData.mode = 0;
  scene.add(rain);
}
function updateRain(dt) {
  if (!rain || !rain.visible) return;
  const p = rain.geometry.attributes.position.array;
  const speed = rain.userData.mode === 2 ? 48 : 28;
  for (let i = 0; i < p.length; i += 3) {
    p[i + 1] -= speed * dt;
    if (p[i + 1] < 0) { p[i + 1] = 65; p[i] = camera.position.x + rand(-70, 70); p[i + 2] = camera.position.z + rand(-70, 70); }
  }
  rain.geometry.attributes.position.needsUpdate = true;
}
let lightningTimer = 6;
function updateWeather(dt) {
  const base = WEATHERS[G.weather] || WEATHERS.sunny;
  const blackout = !!G.ctos?.blackout;
  sun.intensity = blackout ? Math.max(0.025, base.sunI * 0.035) : base.sunI;
  hemi.intensity = blackout ? Math.max(0.025, base.hemi * 0.08) : base.hemi;
  renderer.toneMappingExposure = blackout ? base.exp * 0.62 : base.exp;
  if (G.weather === 'storm') {
    lightningTimer -= dt;
    if (lightningTimer <= 0) {
      lightningTimer = rand(3, 9);
      const f = $('flash');
      f.classList.add('on');
      setTimeout(() => f.classList.remove('on'), 90);
      setTimeout(() => { f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 70); }, 160);
      thunder();
    }
  }
  if (oceanMat) oceanMat.envMapIntensity = G.weather === 'night' ? 0.7 : 1.4;
}
function thunder() {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  const src = audio.ctx.createBufferSource(); src.buffer = audio.noiseBuffer(1.6);
  const lp = audio.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
  const g = audio.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  src.connect(lp); lp.connect(g); g.connect(audio.master); src.start(t);
}

// ---------------------------------------------------------------------------
// 地面雨漣漪（簡易貼花）
// ---------------------------------------------------------------------------
let puddleMat = null;
function buildPuddles() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(190,220,255,.55)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(64, 64, 12 + i * 9, 7 + i * 6, 0, 0, TAU); g.stroke(); }
  puddleMat = new THREE.MeshBasicMaterial({ map: canvasTexture(c), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const geo = new THREE.PlaneGeometry(1.2, 1.2);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(geo, puddleMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(rand(-12, 12), 0, rand(-12, 12));
    m.userData.base = m.position.clone();
    scene.add(m);
  }
}

// ===========================================================================
// Part 2 · 2km 地圖資料瓦片 + 800m 可視分塊串流、真實路網／建築
// ===========================================================================
const CHUNK = 800;
const SAI_KUNG_OFFICIAL_BBOX = { west: 114.264, south: 22.376, east: 114.279, north: 22.388 };
const SAI_KUNG_OFFICIAL_CHUNKS = new Set(['-1,-1','-1,0','0,-1','0,0']);
function inSaiKungOfficialCoverage(lat, lon) {
  return lat >= SAI_KUNG_OFFICIAL_BBOX.south && lat <= SAI_KUNG_OFFICIAL_BBOX.north &&
    lon >= SAI_KUNG_OFFICIAL_BBOX.west && lon <= SAI_KUNG_OFFICIAL_BBOX.east;
}
function isSaiKungOfficialChunk(cx, cz) { return SAI_KUNG_OFFICIAL_CHUNKS.has(chunkKey(cx, cz)); }
const saiKungOfficialDataStatus = { requests: 0, failedAssets: 0, errors: [] };

// HKGTAT0 asset streaming is wired into the existing 800m chunk lifecycle,
// but remains disabled until source licensing and geospatial metadata are verified.
const HKGTAT0_STREAMING_ENABLED = false;
let hkgtat0StreamerPromise = null;
function streamHKGTAT0Chunk(cx, cz, targetGroup) {
  if (!HKGTAT0_STREAMING_ENABLED) return;
  if (!hkgtat0StreamerPromise) {
    hkgtat0StreamerPromise = import('./src/hkgtat0-streamer.js')
      .then(({ createHKGTAT0Streamer }) => createHKGTAT0Streamer({
        THREE,
        project: (lat, lon) => proj.toWorld(lat, lon),
        terrainHeight: (x, z) => terrainHeight(x, z),
        chunkSize: CHUNK
      }))
      .catch((error) => {
        // A failed module/worker initialization must not poison all later attempts.
        hkgtat0StreamerPromise = null;
        throw error;
      });
  }
  hkgtat0StreamerPromise.then(async (streamer) => {
    const live = chunks.get(chunkKey(cx, cz));
    if (!live || live.group !== targetGroup) return;
    const result = await streamer.loadChunk(cx, cz, targetGroup);
    if (result.loaded) console.info('[FLYLE HKGTAT0] chunk', cx, cz, result);
  }).catch((error) => console.warn('[FLYLE HKGTAT0] streaming disabled for this chunk:', error));
}
function cancelHKGTAT0Chunk(cx, cz) {
  if (hkgtat0StreamerPromise) {
    hkgtat0StreamerPromise.then((streamer) => streamer.disposeChunk(cx, cz)).catch(() => {});
  }
}
const OSM_TILE_SIZE = 2000;
const chunks = new Map();
const roadSegs = [];
const busStopsWorld = [];
let hkIndex = new Map();
let buildQueue = [];
let buildCooldown = 0;
let osmActive = 0;
let osmAttempts = new Map();
let osmSuccess = new Set();
const osmPending = new Set();
let osmRetryTimer = 0;
const osmTileData = new Map();
const osmFeatureIds = new Set();
const MAX_OSM_TILE_DATA = 48;

let facadeTex = null;
const MAT = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.88, metalness: 0.05 }),
  sidewalk: new THREE.MeshStandardMaterial({ color: 0xaaa99f, roughness: 0.94 }),
  curb: new THREE.MeshStandardMaterial({ color: 0x686b68, roughness: 0.9 }),
  lineW: new THREE.MeshBasicMaterial({ color: 0xd8d8d0 }),
  lineY: new THREE.MeshBasicMaterial({ color: 0xd8a63a }),
  building: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.1, envMapIntensity: 0.55, map: facadeTexture() }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x9fd3ea, roughness: 0.06, metalness: 0.35, transparent: true, opacity: 0.48, envMapIntensity: 1.4 }),
  green: new THREE.MeshStandardMaterial({ color: 0x3f6b34, roughness: 1 }),
  water: new THREE.MeshPhysicalMaterial({ color: 0x1d5a78, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.9, envMapIntensity: 1.2 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5b4630, roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x2f5a2b, roughness: 1 }),
  pole: new THREE.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.6, metalness: 0.5 }),
  windowFrame: new THREE.MeshStandardMaterial({ color: 0x424b50, roughness: 0.55, metalness: 0.28 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.95 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.25, metalness: 0.9 }),
  lightW: new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
  lightR: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
  lightO: new THREE.MeshBasicMaterial({ color: 0xffa020 })
};
const roadSignTextures = new Map();

function chunkKey(cx, cz) { return cx + ',' + cz; }

// ---------------------------------------------------------------------------
// 香港離線資料索引
// ---------------------------------------------------------------------------
function inSaikung(lat, lon) { return lat >= BBOX.s && lat <= BBOX.n && lon >= BBOX.w && lon <= BBOX.e; }
function osmRoadWidth(tags) {
  const explicit = parseFloat(tags.width);
  if (Number.isFinite(explicit) && explicit > 0) return clamp(explicit, 3.4, 24);
  const lanes = parseInt(tags.lanes, 10);
  if (Number.isFinite(lanes) && lanes > 0) return clamp(lanes * 3.25 + 1.2, 3.4, 24);
  const defaults = { motorway: 22, trunk: 18, primary: 14, secondary: 11, tertiary: 9, unclassified: 7, residential: 6.2, living_street: 5, service: 4.5, road: 7 };
  return defaults[tags.highway] || 7;
}
function indexRoad(r, isOsm, affected = null) {
  const pts = [];
  for (const [la, lo] of r.p) { const w = proj.toWorld(la, lo); pts.push(w); }
  const w = clamp(r.w || 6, 3.4, 24);
  const name = r.z || r.n || r.e || '未命名道路';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const cuts = [0, 1];
    const addGridCuts = (origin, delta) => {
      if (Math.abs(delta) < 1e-8) return;
      const low = Math.min(origin, origin + delta), high = Math.max(origin, origin + delta);
      for (let edge = (Math.floor(low / CHUNK) + 1) * CHUNK; edge < high - 1e-6; edge += CHUNK) {
        const t = (edge - origin) / delta;
        if (t > 1e-7 && t < 1 - 1e-7) cuts.push(t);
      }
    };
    addGridCuts(a.x, dx);
    addGridCuts(a.z, dz);
    cuts.sort((x, y) => x - y);
    for (let c = 1; c < cuts.length; c++) {
      const ta = cuts[c - 1], tb = cuts[c];
      const partLen = len * (tb - ta), steps = Math.max(1, Math.ceil(partLen / 120));
      for (let s = 0; s < steps; s++) {
        const t1 = lerp(ta, tb, s / steps), t2 = lerp(ta, tb, (s + 1) / steps);
        const ax = lerp(a.x, b.x, t1), az = lerp(a.z, b.z, t1);
        const bx = lerp(a.x, b.x, t2), bz = lerp(a.z, b.z, t2);
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const key = chunkKey(Math.floor(mx / CHUNK), Math.floor(mz / CHUNK));
        if (affected) affected.add(key);
        let ch = hkIndex.get(key);
        if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
        ch.roads.push({ ax, az, bx, bz, w, name, major: r.major !== undefined ? r.major : w >= 9, nodeStart: t1 < 1e-7, nodeEnd: t2 > 1 - 1e-7 });
      }
    }
  }
}
function reindexWorld() {
  hkIndex = new Map();
  roadSegs.length = 0;
  busStopsWorld.length = 0;
  const { lat, lon } = proj.toLatLon(0, 0);
  const nearHK = Math.abs(lat - 22.3815) < 0.35 && Math.abs(lon - 114.273) < 0.45;
  if (nearHK) {
    for (const r of HK_SAIKUNG.roads) indexRoad(r, false);
    for (const r of HK_MAJOR_ROADS) {
      const mid = r.p[(r.p.length / 2) | 0];
      if (mid && inSaikung(mid[0], mid[1])) continue;
      indexRoad(r, false);
    }
    for (const b of HK_SAIKUNG.buildings) {
      const c = b.p.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const la = c[0] / b.p.length, lo = c[1] / b.p.length;
      const w = proj.toWorld(la, lo);
      if (Math.hypot(w.x, w.z) < 178) continue;
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.buildings.push(b);
    }
    for (const s of HK_SAIKUNG.busStops) {
      const w = proj.toWorld(s.lat, s.lon);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.busStops.push({ ...s, x: w.x, z: w.z });
    }
    for (const p of HK_SAIKUNG.water) {
      const c = p.p.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]);
      const w = proj.toWorld(c[0] / p.p.length, c[1] / p.p.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.water.push(p);
    }
    for (const p of HK_SAIKUNG.green) {
      const c = p.p.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]);
      const w = proj.toWorld(c[0] / p.p.length, c[1] / p.p.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.green.push(p);
    }
  }
  osmFeatureIds.clear();
  for (const tile of osmTileData.values()) applyOSM(tile);
}

// ---------------------------------------------------------------------------
// 幾何：道路
// ---------------------------------------------------------------------------
function makeRoadMesh(segs) {
  const pos = [], uv = [], idx = [];
  const yPos = [], yIdx = [], wPos = [], wIdx = [];
  const edgePos = [], edgeIdx = [];
  const sidewalkPos = [], sidewalkIdx = [], curbPos = [], curbIdx = [];
  const junctions = new Map();
  function addQuad(out, indices, points) {
    const base = out.length / 3;
    for (const p of points) out.push(p[0], p[1], p[2]);
    // 正確繞序：從上方看為逆時針，避免單面材質背面剔除。
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  function addGroundQuad(out, indices, x1, z1, x2, z2, lift, halfWidth) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const nx = -dz / len, nz = dx / len;
    const xz = [[x1 + nx * halfWidth, z1 + nz * halfWidth], [x1 - nx * halfWidth, z1 - nz * halfWidth],
      [x2 - nx * halfWidth, z2 - nz * halfWidth], [x2 + nx * halfWidth, z2 + nz * halfWidth]];
    addQuad(out, indices, xz.map(([x, z]) => [x, terrainHeight(x, z) + lift, z]));
  }
  for (const s of segs) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const ex = dx / len, ez = dz / len, nx = -ez, nz = ex, hw = s.w / 2;
    const steps = Math.max(1, Math.ceil(len / 18));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const ax = lerp(s.ax, s.bx, t0), az = lerp(s.az, s.bz, t0);
      const bx = lerp(s.ax, s.bx, t1), bz = lerp(s.az, s.bz, t1);
      const corners = [[ax + nx * hw, az + nz * hw], [ax - nx * hw, az - nz * hw],
        [bx - nx * hw, bz - nz * hw], [bx + nx * hw, bz + nz * hw]];
      const base = pos.length / 3;
      for (const [x, z] of corners) { pos.push(x, terrainHeight(x, z) + 0.055, z); uv.push(x * 0.08, z * 0.08); }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    for (const [x, z, inwardX, inwardZ, isNode] of [[s.ax, s.az, ex, ez, s.nodeStart], [s.bx, s.bz, -ex, -ez, s.nodeEnd]]) {
      if (!isNode) continue;
      const key = Math.round(x / 3) + ',' + Math.round(z / 3);
      if (!junctions.has(key)) junctions.set(key, { x, z, roads: [] });
      junctions.get(key).roads.push({ s, inwardX, inwardZ });
    }
    // 主要道路：雙黃中心線及兩側白色路緣線，均逐段貼合 DEM 高程。
    const markingMidpoint = proj.toLatLon((s.ax + s.bx) * 0.5, (s.az + s.bz) * 0.5);
    const officialMarkingsCoverSegment = inSaiKungOfficialCoverage(markingMidpoint.lat, markingMidpoint.lon);
    if (s.major && len > 6 && !officialMarkingsCoverSegment) {
      const steps = Math.max(1, Math.ceil(len / 8));
      // Hong Kong road centre lines use white broken markings, not double-yellow centre lines.
      const dashSpacing = 9, dashLength = 3.6;
      for (let d = 0; d < len; d += dashSpacing) {
        const t0 = d / len, t1 = Math.min(1, (d + dashLength) / len);
        if (t1 <= t0) continue;
        const x0 = lerp(s.ax, s.bx, t0), z0 = lerp(s.az, s.bz, t0);
        const x1 = lerp(s.ax, s.bx, t1), z1 = lerp(s.az, s.bz, t1);
        addGroundQuad(wPos, wIdx, x0, z0, x1, z1, 0.095, 0.07);
      }
      for (const side of [-1, 1]) {
        const edgeOffset = Math.max(0.25, hw - 0.28) * side;
        for (let i = 0; i < steps; i++) {
          const t0 = i / steps, t1 = (i + 1) / steps;
          const x0 = lerp(s.ax, s.bx, t0) + nx * edgeOffset, z0 = lerp(s.az, s.bz, t0) + nz * edgeOffset;
          const x1 = lerp(s.ax, s.bx, t1) + nx * edgeOffset, z1 = lerp(s.az, s.bz, t1) + nz * edgeOffset;
          addGroundQuad(edgePos, edgeIdx, x0 - ex * 0.06, z0 - ez * 0.06, x1 + ex * 0.06, z1 + ez * 0.06, 0.09, 0.07);
        }
      }
      // Wide carriageways receive broken white lane separators.
      if (s.w >= 12) {
        const laneOffset = Math.min(2.0, hw * 0.42);
        const dashCount = Math.max(1, Math.floor(len / 12));
        for (const side of [-1, 1]) for (let i = 0; i < dashCount; i++) {
          const t0 = (i * 12 + 1.5) / len, t1 = Math.min(1, (i * 12 + 6.5) / len);
          if (t0 >= 1 || t1 <= t0) continue;
          const x0 = lerp(s.ax, s.bx, t0) + nx * laneOffset * side, z0 = lerp(s.az, s.bz, t0) + nz * laneOffset * side;
          const x1 = lerp(s.ax, s.bx, t1) + nx * laneOffset * side, z1 = lerp(s.az, s.bz, t1) + nz * laneOffset * side;
          addGroundQuad(wPos, wIdx, x0, z0, x1, z1, 0.095, 0.065);
        }
      }
    }
  }
  // 真實 OSM／離線節點加柏油接頭，封住轉彎及路口的三角縫；不在 120 米切段點造圓盤。
  for (const node of junctions.values()) {
    const links = [...new Map(node.roads.map(link => [link.s, link])).values()];
    if (!links.length) continue;
    const radius = clamp(Math.max(...links.map(link => link.s.w / 2)), 1.7, 12);
    const steps = Math.max(12, Math.ceil(radius * 4));
    const base = pos.length / 3;
    pos.push(node.x, terrainHeight(node.x, node.z) + 0.055, node.z);
    uv.push(node.x * 0.08, node.z * 0.08);
    for (let i = 0; i < steps; i++) {
      const angle = i * Math.PI * 2 / steps;
      const x = node.x + Math.cos(angle) * radius, z = node.z + Math.sin(angle) * radius;
      pos.push(x, terrainHeight(x, z) + 0.055, z); uv.push(x * 0.08, z * 0.08);
    }
    for (let i = 0; i < steps; i++) idx.push(base, base + 1 + ((i + 1) % steps), base + 1 + i);
  }
  const townCenter = proj.toWorld(22.3812, 114.2733);
  for (const path of buildSaiKungSidewalks(segs, townCenter)) {
    addGroundQuad(sidewalkPos, sidewalkIdx, path.ax, path.az, path.bx, path.bz, 0.13, path.halfWidth);
    addGroundQuad(curbPos, curbIdx, path.curbAx, path.curbAz, path.curbBx, path.curbBz, 0.20, 0.075);
  }
  // 只在真實端點三岔口加斑馬線；避免在長路段中間隨機產生。
  for (const node of junctions.values()) {
    const unique = new Map();
    for (const link of node.roads) unique.set(link.s, link);
    const links = [...unique.values()];
    const junctionGeo = proj.toLatLon(node.x, node.z);
    if (links.length < 3 || inSaiKungOfficialCoverage(junctionGeo.lat, junctionGeo.lon)) continue;
    links.sort((a, b) => a.s.w - b.s.w);
    const road = links[0], width = Math.min(4.4, road.s.w * 0.43);
    for (let stripe = 0; stripe < 6; stripe++) {
      const along = 4.2 + stripe * 0.78;
      const cx = node.x + road.inwardX * along, cz = node.z + road.inwardZ * along;
      addGroundQuad(wPos, wIdx, cx - road.inwardX * 0.22, cz - road.inwardZ * 0.22,
        cx + road.inwardX * 0.22, cz + road.inwardZ * 0.22, 0.105, width);
    }
  }
  const group = new THREE.Group();
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, MAT.asphalt); mesh.receiveShadow = true; mesh.userData.roadSurface = true; group.add(mesh);
  }
  if (yPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(yPos, 3));
    g.setIndex(yIdx); g.computeVertexNormals(); group.add(new THREE.Mesh(g, MAT.lineY));
  }
  if (wPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    g.setIndex(wIdx); g.computeVertexNormals(); group.add(new THREE.Mesh(g, MAT.lineW));
  }
  if (edgePos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    g.setIndex(edgeIdx); g.computeVertexNormals(); group.add(new THREE.Mesh(g, MAT.lineW));
  }
  if (sidewalkPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sidewalkPos, 3));
    g.setIndex(sidewalkIdx); g.computeVertexNormals(); const m = new THREE.Mesh(g, MAT.sidewalk); m.receiveShadow = true; group.add(m);
  }
  if (curbPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
    g.setIndex(curbIdx); g.computeVertexNormals(); group.add(new THREE.Mesh(g, MAT.curb));
  }
  return group;
}

function makeRoadSigns(segs) {
  const group = new THREE.Group(), placed = new Set();
  for (const s of segs) {
    if (!s.major || !s.name || s.name === '未命名道路' || placed.has(s.name)) continue;
    const dx = s.bx - s.ax, dz = s.bz - s.az, len = Math.hypot(dx, dz);
    if (len < 8) continue;
    placed.add(s.name);
    let texture = roadSignTextures.get(s.name);
    if (!texture) {
      const canvas = makeCanvas(512, 112), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#12613f'; ctx.fillRect(0, 0, 512, 112);
      ctx.strokeStyle = '#f5f0d8'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, 502, 102);
      ctx.fillStyle = '#fff9e6'; ctx.font = 'bold 52px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.name, 256, 56, 470); texture = canvasTexture(canvas); roadSignTextures.set(s.name, texture);
    }
    const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
    const y = terrainHeight(mx, mz), width = clamp(s.w + 4, 8, 16), yaw = Math.atan2(dx, dz);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.35), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
    board.position.set(mx, y + 5.7, mz); board.rotation.y = yaw; group.add(board);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 0.18), MAT.pole);
      post.position.set(mx + Math.cos(yaw) * (width / 2 - 0.3) * side, y + 2.6, mz - Math.sin(yaw) * (width / 2 - 0.3) * side);
      group.add(post);
    }
  }
  return group.children.length ? group : null;
}

// ---------------------------------------------------------------------------
// 幾何：建築
// ---------------------------------------------------------------------------
const BUILDING_COLORS = {
  residential: new THREE.Color(0xd7cbb5), commercial: new THREE.Color(0x9fb2c2),
  industrial: new THREE.Color(0x93999c), school: new THREE.Color(0xd9d2b8),
  hotel: new THREE.Color(0xc9b79a), sports: new THREE.Color(0x9eafc0),
  public: new THREE.Color(0xc6c2b6), default: new THREE.Color(0xc4b9a6)
};
function facadeTexture() {
  if (facadeTex) return facadeTex;
  const c = makeCanvas(256, 256), g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 256, 256);
  base.addColorStop(0, '#d8d1c4'); base.addColorStop(0.5, '#c6c0b5'); base.addColorStop(1, '#b8b3aa');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  // Repeating Hong Kong mid-rise facade: concrete bays, recessed glass, sills and balcony rails.
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const x = col * 64, y = row * 64;
    g.fillStyle = row % 2 ? '#c5beb1' : '#d4cdbf'; g.fillRect(x + 2, y + 2, 60, 60);
    g.fillStyle = 'rgba(75,72,66,.18)'; g.fillRect(x + 5, y + 5, 54, 3);
    const wx = x + 10, wy = y + 9, ww = 43, wh = 39;
    g.fillStyle = '#8d918e'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 7);
    const glass = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
    glass.addColorStop(0, '#536a78'); glass.addColorStop(0.42, '#253c4b'); glass.addColorStop(1, '#71838a');
    g.fillStyle = glass; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = 'rgba(222,231,230,.62)'; g.fillRect(wx + 3, wy + 2, 2, wh - 4);
    g.fillStyle = '#aeb8b8'; g.fillRect(wx + 21, wy, 2, wh);
    g.fillRect(wx, wy + 20, ww, 2);
    if ((row + col) % 3 === 0) { g.fillStyle = 'rgba(255,218,150,.42)'; g.fillRect(wx + 25, wy + 4, 14, 13); }
    // Narrow concrete balcony slab and metal rail.
    g.fillStyle = '#e2ddd1'; g.fillRect(x + 6, y + 49, 52, 4);
    g.fillStyle = '#777f80'; g.fillRect(x + 7, y + 54, 50, 2);
    g.fillStyle = '#aab0ad'; for (let rail = 0; rail < 9; rail++) g.fillRect(x + 9 + rail * 5.8, y + 52, 1, 7);
    // Occasional external air-conditioner housing, common on older local blocks.
    if ((row * 5 + col) % 4 === 0) { g.fillStyle = '#e8e5dc'; g.fillRect(x + 3, y + 27, 7, 10); g.fillStyle = '#737b7b'; g.fillRect(x + 4, y + 29, 5, 2); }
  }
  g.strokeStyle = 'rgba(80,78,72,.2)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); }
  const t = canvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; facadeTex = t; return t;
}
function buildingBudgetForArea(lat, lon) {
  const westKowloon = lat >= 22.285 && lat <= 22.345 && lon >= 114.13 && lon <= 114.205;
  const base = G.quality === 'ultra' ? 720 : G.quality === 'high' ? 560 : 360;
  // West Kowloon is a particularly dense urban core; preserve its existing boost.
  // Prioritise Kai Tak with the same 35% mapped-footprint allowance for Part 1 of East Kowloon.
  return westKowloon ? Math.round(base * 1.35) : eastKowloonBuildingBudget(base, lat, lon);
}
function makeBuildingsMesh(buildings) {
  const geos = [];
  const windowPlacements = [];
  const townCenter = proj.toWorld(22.3812, 114.2733);
  let count = 0;
  for (const b of buildings) {
    if (!b.p || b.p.length < 3) continue;
    const c = b.p.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
    const cla = c[0] / b.p.length, clo = c[1] / b.p.length;
    const buildingBudget = buildingBudgetForArea(cla, clo);
    if (count >= buildingBudget) continue;
    const cw = proj.toWorld(cla, clo);
    const base = terrainHeight(cw.x, cw.z) - 0.15;
    let h = clamp(b.h || 6, 2.8, 150);
    if (inSaikung(cla, clo) && Math.hypot(cw.x - townCenter.x, cw.z - townCenter.z) <= 900 && windowPlacements.length < 5000) {
      const details = buildSaiKungWindowPlacements(b, (lat, lon) => proj.toWorld(lat, lon), base, { height: h, maxWindows: Math.min(96, 5000 - windowPlacements.length) });
      windowPlacements.push(...details);
    }
    // Preserve surveyed tower heights near the player; never flatten the city skyline.
    const footprint = [];
    for (const p of b.p) {
      const w = proj.toWorld(p[0], p[1]);
      const q = { x: w.x - cw.x, y: -(w.z - cw.z) };
      const last = footprint[footprint.length - 1];
      if (!last || Math.hypot(last.x - q.x, last.y - q.y) > 0.15) footprint.push(q);
    }
    if (footprint.length > 2 && Math.hypot(footprint[0].x - footprint.at(-1).x, footprint[0].y - footprint.at(-1).y) < 0.15) footprint.pop();
    if (footprint.length < 3) continue;
    if (footprint.length > 72) {
      const source = footprint.slice(), reduced = [];
      for (let i = 0; i < 71; i++) reduced.push(source[Math.round(i * (source.length - 1) / 71)]);
      reduced.push(source[source.length - 1]);
      footprint.length = 0;
      footprint.push(...reduced);
    }
    const spanX = Math.max(...footprint.map(p => p.x)) - Math.min(...footprint.map(p => p.x));
    const spanZ = Math.max(...footprint.map(p => p.y)) - Math.min(...footprint.map(p => p.y));
    const namedLandmark = /啟德|Kai Tak|郵輪|Cruise|體育園|主場館|Stadium|宋皇臺|Sung Wong Toi|龍津石橋|Lung Tsun|車站廣場|Station Square/i.test(String(b.name || ''));
    const majorCivicFootprint = (Number.isFinite(b.priority) && b.priority >= 60) || namedLandmark;
    const maxLandmarkSpan = majorCivicFootprint ? 520 : 120;
    const maxLandmarkArea2 = majorCivicFootprint ? 250000 : 18000;
    let area2 = 0;
    for (let i = 0; i < footprint.length; i++) {
      const a = footprint[i], b = footprint[(i + 1) % footprint.length];
      area2 += a.x * b.y - b.x * a.y;
    }
    if (spanX < 2.2 || spanZ < 2.2 || spanX > maxLandmarkSpan || spanZ > maxLandmarkSpan || Math.abs(area2) < 8 || Math.abs(area2) > maxLandmarkArea2 || polygonSelfIntersects(footprint)) continue;
    const shape = new THREE.Shape();
    shape.moveTo(footprint[0].x, footprint[0].y);
    for (let i = 1; i < footprint.length; i++) shape.lineTo(footprint[i].x, footprint[i].y);
    shape.closePath();
    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, steps: 1, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      geo.translate(cw.x, base, cw.z);
      geo.computeVertexNormals();
    } catch (e) { continue; }
    count++;
    if (geo.index) geo = geo.toNonIndexed();
    const col = BUILDING_COLORS[b.t] || BUILDING_COLORS.default;
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    const nrm = geo.attributes.normal;
    for (let i = 0; i < n; i++) {
      const isRoof = nrm.getY(i) > 0.6;
      const f = isRoof ? 0.42 : (0.82 + 0.18 * hash2(i, i * 0.37));
      colors[i * 3] = col.r * f; colors[i * 3 + 1] = col.g * f; colors[i * 3 + 2] = col.b * f;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      if (nrm.getY(i) > 0.6) { uv[i * 2] = 0.02; uv[i * 2 + 1] = 0.02; }
      else { uv[i * 2] = (geo.attributes.position.getX(i) + geo.attributes.position.getZ(i)) * 0.085; uv[i * 2 + 1] = geo.attributes.position.getY(i) * 0.13; }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geos.push(geo);
  }
  if (!geos.length) return null;
  let merged;
  try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
  geos.forEach(g => g.dispose());
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, MAT.building);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const result = new THREE.Group();
  result.add(mesh);
  if (windowPlacements.length) {
    const frames = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.09), MAT.windowFrame, windowPlacements.length);
    const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.045), MAT.glass, windowPlacements.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < windowPlacements.length; i++) {
      const p = windowPlacements[i];
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.width + 0.14, p.height + 0.14, 1); dummy.updateMatrix(); frames.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x + p.normalX * 0.06, p.y, p.z + p.normalZ * 0.06);
      dummy.scale.set(p.width, p.height, 1); dummy.updateMatrix(); windows.setMatrixAt(i, dummy.matrix);
    }
    frames.instanceMatrix.needsUpdate = true; windows.instanceMatrix.needsUpdate = true;
    frames.computeBoundingSphere(); windows.computeBoundingSphere();
    result.add(frames, windows);
  }
  return result;
}

// ---------------------------------------------------------------------------
// 幾何：綠地、樹、水、巴士站
// ---------------------------------------------------------------------------
function makeGreenMesh(polys, trees) {
  const grp = new THREE.Group();
  const geos = [];
  for (const p of polys) {
    if (!Array.isArray(p.p) || p.p.length < 3 || p.p.length > 512) continue;
    const shape = new THREE.Shape();
    let first = true;
    let cw = null;
    const footprint = [];
    for (const pt of p.p) {
      const w = proj.toWorld(pt[0], pt[1]);
      if (first) { cw = w; shape.moveTo(0, 0); first = false; }
      else shape.lineTo(w.x - cw.x, -(w.z - cw.z));
      footprint.push({ x: w.x - cw.x, y: -(w.z - cw.z) });
    }
    if (!cw) continue;
    const spanX = Math.max(...footprint.map(v => v.x)) - Math.min(...footprint.map(v => v.x));
    const spanZ = Math.max(...footprint.map(v => v.y)) - Math.min(...footprint.map(v => v.y));
    if (spanX > 600 || spanZ > 600 || polygonSelfIntersects(footprint)) continue;
    try {
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = cw.x + pos.getX(i), z = cw.z + pos.getZ(i);
        pos.setY(i, terrainHeight(x, z) + 0.05);
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      g.translate(cw.x, 0, cw.z);
      geos.push(g);
    } catch (e) {}
  }
  if (geos.length) {
    try {
      const m = new THREE.Mesh(mergeGeometries(geos, false), MAT.green);
      m.receiveShadow = true; grp.add(m);
    } catch (e) {}
    geos.forEach(g => g.dispose());
  }
  // 樹木
  const trunkGeos = [], leafGeos = [];
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const y = terrainHeight(t.x, t.z);
    const h = rand(3.4, 7);
    const tr = new THREE.CylinderGeometry(0.18, 0.3, h, 5);
    tr.translate(t.x, y + h / 2, t.z);
    trunkGeos.push(tr);
    const lf = new THREE.ConeGeometry(rand(1.6, 2.8), rand(2.6, 4.4), 7);
    lf.translate(t.x, y + h + 1.2, t.z);
    leafGeos.push(lf);
  }
  if (trunkGeos.length) {
    try {
      const tm = new THREE.Mesh(mergeGeometries(trunkGeos, false), MAT.trunk);
      const lm = new THREE.Mesh(mergeGeometries(leafGeos, false), MAT.leaf);
      lm.castShadow = true; tm.castShadow = true;
      grp.add(tm); grp.add(lm);
    } catch (e) {}
    trunkGeos.forEach(g => g.dispose()); leafGeos.forEach(g => g.dispose());
  }
  return grp;
}
function makeWaterMesh(polys) {
  const geos = [];
  for (const p of polys) {
    const shape = new THREE.Shape();
    let first = true, cw = null;
    for (const pt of p.p) {
      const w = proj.toWorld(pt[0], pt[1]);
      if (first) { cw = w; shape.moveTo(0, 0); first = false; } else shape.lineTo(w.x - cw.x, -(w.z - cw.z));
    }
    if (!cw) continue;
    try {
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.translate(cw.x, Math.max(-3.2, terrainHeight(cw.x, cw.z) + 0.08), cw.z);
      geos.push(g);
    } catch (e) {}
  }
  if (!geos.length) return null;
  try {
    const m = new THREE.Mesh(mergeGeometries(geos, false), MAT.water);
    geos.forEach(g => g.dispose());
    return m;
  } catch (e) { return null; }
}
function busSignTexture(s) {
  const c = makeCanvas(256, 160);
  const g = c.getContext('2d');
  g.fillStyle = '#f2f2ea'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#d32f2f'; g.fillRect(0, 0, 256, 26);
  g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center';
  g.fillText('KMB 九龍巴士', 128, 19);
  g.fillStyle = '#111'; g.font = 'bold 17px sans-serif';
  g.fillText(s.n.split(' ')[0].slice(0, 12), 128, 58);
  g.font = '12px sans-serif'; g.fillStyle = '#333';
  g.fillText((s.r || '').slice(0, 26), 128, 82);
  g.fillStyle = '#666'; g.font = '11px sans-serif';
  g.fillText('FLYLE 智能交通 · 1:1 OSM', 128, 108);
  g.strokeStyle = '#d32f2f'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 154);
  return canvasTexture(c);
}
function makeBusStop(s, grp) {
  const y = terrainHeight(s.x, s.z);
  const g = new THREE.Group();
  g.position.set(s.x, y, s.z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), MAT.pole);
  pole.position.y = 1.4; g.add(pole);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.8), new THREE.MeshBasicMaterial({ map: busSignTexture(s), side: THREE.DoubleSide }));
  plate.position.set(0, 2.4, 0.06); g.add(plate);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.45), MAT.sidewalk);
  bench.position.set(0, 0.45, 0.55); g.add(bench);
  grp.add(g);
  const ref = { x: s.x, z: s.z, name: s.n, routes: s.r, op: s.o };
  busStopsWorld.push(ref);
  return ref;
}

// ---------------------------------------------------------------------------
// 程序化城市（20 城市離線路網）
// ---------------------------------------------------------------------------
function cityForChunk(cx, cz) {
  const w = proj.toWorld(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2);
  let best = null, bd = 1e12;
  for (const c of CITIES) {
    const cw = proj.toWorld(c.lat, c.lon);
    const d = Math.hypot(cw.x - w.x, cw.z - w.z);
    if (d < c.r * 1.7 && d < bd) { bd = d; best = c; }
  }
  return best;
}
function makeProceduralRoads(cx, cz, city) {
  const segs = [];
  const bx = cx * CHUNK + CHUNK / 2, bz = cz * CHUNK + CHUNK / 2;
  const cw = proj.toWorld(city.lat, city.lon);
  const grid = city.offline ? 150 : 190;
  const startX = Math.floor((bx - 400 - cw.x) / grid) * grid + cw.x;
  const startZ = Math.floor((bz - 400 - cw.z) / grid) * grid + cw.z;
  for (let gx = startX; gx < bx + 420; gx += grid) {
    const dist = Math.hypot(gx - cw.x, bz - cw.z);
    if (dist > city.r * 1.25) continue;
    segs.push({ ax: gx, az: bz - 430, bx: gx, bz: bz + 430, w: grid > 170 ? 9 : 6.5, name: pick(city.minor || ['城市街']), major: grid > 170 });
  }
  for (let gz = startZ; gz < bz + 420; gz += grid) {
    const dist = Math.hypot(bx - cw.x, gz - cw.z);
    if (dist > city.r * 1.25) continue;
    segs.push({ ax: bx - 430, az: gz, bx: bx + 430, bz: gz, w: grid > 170 ? 9 : 6.5, name: pick(city.minor || ['城市街']), major: grid > 170 });
  }
  // 城市主要道路模板
  for (const r of (city.roads || []).slice(0, 8)) {
    const ang = (r.a || 0) * DEG;
    const ox = cw.x + Math.cos(ang + Math.PI / 2) * (r.off || 0);
    const oz = cw.z + Math.sin(ang + Math.PI / 2) * (r.off || 0);
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const half = (r.len || 3000) / 2;
    const steps = Math.ceil((half * 2) / 240);
    for (let i = 0; i < steps; i++) {
      const t1 = -half + (i / steps) * half * 2, t2 = -half + ((i + 1) / steps) * half * 2;
      const ax = ox + dx * t1, az = oz + dz * t1, bx2 = ox + dx * t2, bz2 = oz + dz * t2;
      if (Math.hypot((ax + bx2) / 2 - bx, (az + bz2) / 2 - bz) > 700) continue;
      segs.push({ ax, az, bx: bx2, bz: bz2, w: r.w || 12, name: r.n, major: true });
    }
  }
  return segs;
}
function makeProceduralBuildings(segs, cx, cz) {
  // Deterministic fallback only: mapped OSM footprints always take priority.
  return generateProceduralBuildings(segs, cx, cz, (x, z) => proj.toLatLon(x, z), {
    chunkSize: CHUNK,
    maxBuildings: 70,
    edgeRadius: CHUNK * 0.5375
  });
}

// ---------------------------------------------------------------------------
// 分塊建構
// ---------------------------------------------------------------------------
function makeSaiKungLandmarkSigns(group, cx, cz) {
  for (const site of saiKungLandmarksForChunk(cx, cz, (lat, lon) => proj.toWorld(lat, lon), CHUNK)) {
    const anchor = proj.toWorld(site.lat, site.lon);
    const x = anchor.x + site.offsetX, z = anchor.z + site.offsetZ, y = terrainHeight(x, z);
    const c = makeCanvas(512, 128), ctx = c.getContext('2d');
    ctx.fillStyle = '#174d43'; ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#d9c58b'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, 502, 118);
    ctx.fillStyle = '#fff7df'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 48px sans-serif'; ctx.fillText(site.name, 256, 48);
    ctx.font = '24px sans-serif'; ctx.fillStyle = '#e8d8ae'; ctx.fillText(site.subtitle, 256, 91);
    const texture = canvasTexture(c);
    const sign = new THREE.Group(); sign.position.set(x, y, z);
    const postMat = MAT.pole;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 2.8, 8), postMat);
      post.position.set(side * 1.85, 1.4, 0); sign.add(post);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), MAT.curb);
      foot.position.set(side * 1.85, 0.08, 0); sign.add(foot);
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.15, 1.08, 0.16), new THREE.MeshStandardMaterial({ color: 0x174d43, roughness: 0.62 }));
    board.position.y = 2.55; sign.add(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.95, 0.88), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
    face.position.set(0, 2.55, 0.09); sign.add(face);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.10, 0.25), MAT.rim);
    cap.position.y = 3.12; sign.add(cap);
    group.add(sign);
  }
}

function buildChunk(cx, cz) {
  const key = chunkKey(cx, cz);
  if (chunks.has(key)) return chunks.get(key);
  const group = new THREE.Group();
  const ch = { key, cx, cz, group, roads: [], buildingCount: 0, busStops: [], loaded: true };
  const data = hkIndex.get(key);
  const city = cityForChunk(cx, cz);
  let segs = [];
  let buildings = [];
  if (data && data.roads.length) segs = segs.concat(data.roads);
  if (city && !data) segs = segs.concat(makeProceduralRoads(cx, cz, city));
  else if (city && data && data.roads.length < 6) segs = segs.concat(makeProceduralRoads(cx, cz, city));
  // 去重並限制
  if (segs.length > 900) segs = segs.slice(0, 900);
  if (segs.length) {
    group.add(makeRoadMesh(segs));
    const signs = makeRoadSigns(segs);
    if (signs) group.add(signs);
    ch.roads = segs;
  }
  if (data && data.buildings.length) {
    buildings = data.buildings;
    const chunkCenter = proj.toLatLon(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2);
    if (chunkCenter && inSaikung(chunkCenter.lat, chunkCenter.lon)) {
      buildings = prioritizeSaiKungBuildings(buildings, (lat, lon) => proj.toWorld(lat, lon));
    }
  } else if (segs.length && city) buildings = makeProceduralBuildings(segs, cx, cz);
  const chunkGeoCenter = proj.toLatLon(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2);
  buildings = prioritizeEastKowloonBuildings(buildings, chunkGeoCenter.lat, chunkGeoCenter.lon);
  ch.colliders = [];
  if (buildings.length) {
    const bm = makeBuildingsMesh(buildings);
    if (bm) { group.add(bm); ch.buildingCount = buildings.length; }
    for (const b of buildings.slice(0, 110)) {
      if (!b.p || b.p.length < 3) continue;
      const c0 = b.p.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w0 = proj.toWorld(c0[0] / b.p.length, c0[1] / b.p.length);
      const landmark = (Number.isFinite(b.priority) && b.priority >= 60) ||
        /啟德|Kai Tak|郵輪|Cruise|體育園|主場館|Stadium|宋皇臺|Sung Wong Toi|龍津石橋|Lung Tsun|車站廣場|Station Square/i.test(String(b.name || ''));
      if (landmark) {
        // Approximate major civic footprints with overlapping perimeter circles,
        // rather than one small centre collider that would let cars pass through.
        let samples = 0;
        for (let i = 0; i < b.p.length && samples < 128; i++) {
          const a = proj.toWorld(b.p[i][0], b.p[i][1]);
          const next = b.p[(i + 1) % b.p.length];
          const end = proj.toWorld(next[0], next[1]);
          const length = Math.hypot(end.x - a.x, end.z - a.z);
          const steps = Math.max(1, Math.ceil(length / 8));
          for (let step = 0; step < steps && samples < 128; step++) {
            const t = step / steps;
            ch.colliders.push({
              x: a.x + (end.x - a.x) * t,
              z: a.z + (end.z - a.z) * t,
              r: 4.6
            });
            samples++;
          }
        }
      } else {
        let r = 0;
        for (const p of b.p) { const w1 = proj.toWorld(p[0], p[1]); r = Math.max(r, Math.hypot(w1.x - w0.x, w1.z - w0.z)); }
        ch.colliders.push({ x: w0.x, z: w0.z, r: Math.max(2, Math.min(r, 22)) });
      }
    }
  }
  if (data) {
    if (data.green.length) {
      const trees = [];
      for (const p of data.green) {
        const sum = p.p.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]);
        const c = proj.toWorld(sum[0] / p.p.length, sum[1] / p.p.length);
        if (Math.hypot(c.x - (cx * CHUNK + 400), c.z - (cz * CHUNK + 400)) > 500) continue;
        for (let i = 0; i < 4; i++) trees.push({ x: c.x + rand(-22, 22), z: c.z + rand(-22, 22) });
      }
      if (trees.length) group.add(makeGreenMesh(data.green, trees.slice(0, 34)));
    }
    if (data.water.length) { const wm = makeWaterMesh(data.water); if (wm) group.add(wm); }
    ch.busStopRefs = [];
    for (const s of data.busStops) { ch.busStopRefs.push(makeBusStop(s, group)); ch.busStops.push(s); }
  }
  const saikungChunkCenter = proj.toLatLon(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2);
  if (saikungChunkCenter && inSaikung(saikungChunkCenter.lat, saikungChunkCenter.lon)) makeSaiKungLandmarkSigns(group, cx, cz);
  scene.add(group);
  chunks.set(key, ch);
  if (isSaiKungOfficialChunk(cx, cz)) loadSaiKungOfficialChunk(cx, cz, ch);
  streamHKGTAT0Chunk(cx, cz, group);
  return ch;
}

async function loadSaiKungOfficialChunk(cx, cz, chunk) {
  const key = chunkKey(cx, cz);
  if (!isSaiKungOfficialChunk(cx, cz)) return;
  const loadAsset = async (kind, filename, build) => {
    saiKungOfficialDataStatus.requests++;
    try {
      const response = await fetch(`./assets/sai-kung-official/${kind}/chunks/${filename}`, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`${kind} ${filename}: HTTP ${response.status}`);
      const payload = await response.json();
      if (chunks.get(key) !== chunk) return null;
      const overlay = build(payload);
      chunk.group.add(overlay);
      return overlay;
    } catch (error) {
      saiKungOfficialDataStatus.failedAssets++;
      const message = String(error && error.message ? error.message : error).slice(0, 180);
      saiKungOfficialDataStatus.errors.push({ chunk: key, kind, message });
      if (saiKungOfficialDataStatus.errors.length > 20) saiKungOfficialDataStatus.errors.shift();
      console.warn('[FLYLE Sai Kung official map]', key, kind, message);
      return null;
    }
  };
  const filename = `${cx}_${cz}.json`;
  const [pedestrian, transport] = await Promise.all([
    loadAsset('pedestrian-network', filename, payload =>
      buildSaiKungPedestrianGroup(THREE, payload, (x, z) => { const p = proj.toLatLon(x, z); return sampleElevation(p.lat, p.lon); }, { cx, cz })),
    loadAsset('transport-chunks', filename, payload =>
      buildSaiKungOfficialTransportGroup(THREE, payload, (x, z) => terrainHeight(x, z), { cx, cz }))
  ]);
  if (chunks.get(key) !== chunk) return;
  chunk.saiKungOfficialPedestrian = pedestrian?.userData?.saiKungPedestrian || null;
  chunk.saiKungOfficialTransport = transport?.userData?.saiKungOfficialTransport || null;
}
function getSaiKungOfficialDataStatus() {
  const loaded = [...chunks.values()].filter(ch => ch.saiKungOfficialPedestrian || ch.saiKungOfficialTransport);
  return {
    requests: saiKungOfficialDataStatus.requests,
    failedAssets: saiKungOfficialDataStatus.failedAssets,
    errors: [...saiKungOfficialDataStatus.errors],
    loadedChunks: loaded.length,
    pedestrianFeatures: loaded.reduce((n, ch) => n + (ch.saiKungOfficialPedestrian?.featureCount || 0), 0),
    pedestrianSegments: loaded.reduce((n, ch) => n + (ch.saiKungOfficialPedestrian?.renderedSegments || 0), 0),
    markingSegments: loaded.reduce((n, ch) => n + (ch.saiKungOfficialTransport?.markingFeatureSegments || 0), 0),
    railingSegments: loaded.reduce((n, ch) => n + (ch.saiKungOfficialTransport?.railingFeatureSegments || 0), 0),
    verticalCalibration: loaded.map(ch => ({ chunk: [ch.cx, ch.cz], ...(ch.saiKungOfficialPedestrian?.verticalCalibration || { calibrated: false, reason: 'no pedestrian layer loaded' }) })),
    chunks: loaded.map(ch => ({ chunk: [ch.cx, ch.cz], pedestrian: ch.saiKungOfficialPedestrian, transport: ch.saiKungOfficialTransport }))
  };
}
function getSaiKungRoadSurfaceAudit() {
  const residuals = [];
  let meshCount = 0, worstSample = null;
  for (const ch of chunks.values()) {
    ch.group.traverse((object) => {
      if (!object.userData?.roadSurface || !object.geometry?.attributes?.position) return;
      meshCount++;
      const position = object.geometry.attributes.position;
      const stride = Math.max(1, Math.floor(position.count / 180));
      for (let i = 0; i < position.count; i += stride) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const terrainY = terrainHeight(x, z), residual = Math.abs(y - (terrainY + 0.055));
        residuals.push(residual);
        if (!worstSample || residual > worstSample.residualM) {
          worstSample = { chunk: [ch.cx, ch.cz], x, y, z, terrainY, expectedRoadY: terrainY + 0.055, residualM: residual };
        }
      }
    });
  }
  return {
    meshCount,
    sampleCount: residuals.length,
    maxAbsoluteResidualM: residuals.length ? Math.max(...residuals) : null,
    meanAbsoluteResidualM: residuals.length ? residuals.reduce((sum, v) => sum + v, 0) / residuals.length : null,
    worstSample,
    roadSurfaceLiftAboveTerrainM: 0.055
  };
}

function disposeChunk(ch) {
  cancelHKGTAT0Chunk(ch.cx, ch.cz);
  scene.remove(ch.group);
  disposeObject(ch.group);
  if (ch.busStopRefs) for (const ref of ch.busStopRefs) { const i = busStopsWorld.indexOf(ref); if (i >= 0) busStopsWorld.splice(i, 1); }
  chunks.delete(ch.key);
}
function ensureChunk(cx, cz) {
  if (chunks.has(chunkKey(cx, cz))) return;
  const { lat, lon } = proj.toLatLon(cx * CHUNK + 400, cz * CHUNK + 400);
  const nearHK = Math.abs(lat - 22.3815) < 0.35 && Math.abs(lon - 114.273) < 0.45;
  buildChunk(cx, cz);
  if (nearHK) queueOSM(cx, cz, lat, lon);
}
function updateChunks(dt, force = false) {
  if (!playerCar) return;
  const focus = G.onFoot && typeof walker !== 'undefined' && walker ? walker.position : playerCar.pos;
  eastKowloonFbxRegion.update(focus);
  saiKungTownFbxRegion.update(focus);
  for (const ch of chunks.values()) {
    ch.group.visible = !eastKowloonFbxRegion.shouldReplaceChunk(ch.cx, ch.cz) &&
      !saiKungTownFbxRegion.shouldReplaceChunk(ch.cx, ch.cz);
  }
  const pcx = Math.floor(focus.x / CHUNK), pcz = Math.floor(focus.z / CHUNK);
  osmRetryTimer -= dt;
  if (osmRetryTimer <= 0) {
    osmRetryTimer = 12;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const { lat, lon } = proj.toLatLon((pcx + dx) * CHUNK + 400, (pcz + dz) * CHUNK + 400);
      if (Math.abs(lat - 22.3815) < 0.35 && Math.abs(lon - 114.273) < 0.45) queueOSM(pcx + dx, pcz + dz, lat, lon);
    }
  }
  // 卸載
  for (const [k, ch] of chunks) {
    if (Math.abs(ch.cx - pcx) > 3 || Math.abs(ch.cz - pcz) > 3) disposeChunk(ch);
  }
  // 排隊
  if (force) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) ensureChunk(pcx + dx, pcz + dz);
    return;
  }
  buildCooldown -= dt;
  if (buildCooldown > 0) return;
  buildCooldown = 0.18;
  let built = 0;
  for (let r = 0; r <= 2 && built < 2; r++) {
    for (let dz = -r; dz <= r && built < 2; dz++) {
      for (let dx = -r; dx <= r && built < 2; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const key = chunkKey(pcx + dx, pcz + dz);
        if (chunks.has(key)) continue;
        ensureChunk(pcx + dx, pcz + dz);
        built++;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// OpenStreetMap Overpass 即時街景（2km 網格資料瓦片 + 多鏡像 + IndexedDB）
// ---------------------------------------------------------------------------
const OSM_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.ch/api/interpreter'
];
let idbPromise = null;
function openIDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open('flyle-map-tiles-v2', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('tiles'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
  return idbPromise;
}
async function idbGet(key) {
  const db = await openIDB(); if (!db) return null;
  return new Promise((res) => {
    try { const r = db.transaction('tiles').objectStore('tiles').get(key); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch (e) { res(null); }
  });
}
async function idbPut(key, val) {
  const db = await openIDB(); if (!db) return;
  try { db.transaction('tiles', 'readwrite').objectStore('tiles').put(val, key); } catch (e) {}
}
function rememberOSMTile(key, data) {
  osmTileData.delete(key);
  osmTileData.set(key, data);
  while (osmTileData.size > MAX_OSM_TILE_DATA) {
    const oldest = osmTileData.keys().next().value;
    osmTileData.delete(oldest);
    osmSuccess.delete(oldest);
    osmAttempts.delete(oldest);
  }
}
function queueOSM(cx, cz) {
  const wx = cx * CHUNK + CHUNK / 2, wz = cz * CHUNK + CHUNK / 2;
  const tx = Math.floor(wx / OSM_TILE_SIZE), tz = Math.floor(wz / OSM_TILE_SIZE);
  const p0 = proj.toLatLon(tx * OSM_TILE_SIZE, tz * OSM_TILE_SIZE);
  const p1 = proj.toLatLon((tx + 1) * OSM_TILE_SIZE, (tz + 1) * OSM_TILE_SIZE);
  const bounds = [Math.min(p0.lat, p1.lat), Math.min(p0.lon, p1.lon), Math.max(p0.lat, p1.lat), Math.max(p0.lon, p1.lon)];
  const bbox = bounds.map(v => v.toFixed(6)).join(',');
  const key = `osm3k_${bbox}`;
  const previous = osmAttempts.get(key);
  if (osmSuccess.has(key) || osmPending.has(key) || osmActive >= 2 || (previous && Date.now() < previous.retryAt)) return;
  const attempt = (previous?.attempt || 0) + 1;
  osmAttempts.set(key, { attempt, retryAt: Date.now() + 8000 });
  osmPending.add(key);
  osmActive++;
  (async () => {
    let data = null, succeeded = false;
    try {
      data = await idbGet(key);
      if (!data) {
        const q = `[out:json][timeout:18];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road)$"](${bbox});way["building"](${bbox});way["leisure"~"^(stadium|sports_centre|sports_hall)$"](${bbox});way["amenity"~"^(school|hospital|university|place_of_worship)$"](${bbox});way["natural"="water"](${bbox});way["waterway"="riverbank"](${bbox});way["landuse"~"^(forest|grass|meadow|recreation_ground|village_green)$"](${bbox});way["leisure"~"^(park|garden|nature_reserve)$"](${bbox});node["highway"="bus_stop"](${bbox});node["public_transport"="platform"](${bbox}););out body geom;`;
        const firstMirror = (Math.abs(tx * 31 + tz * 17) + attempt - 1) % OSM_MIRRORS.length;
        for (let i = 0; i < OSM_MIRRORS.length; i++) {
          const m = OSM_MIRRORS[(firstMirror + i) % OSM_MIRRORS.length];
          let timer = null;
          try {
            const ctl = new AbortController();
            timer = setTimeout(() => ctl.abort(), 9000);
            const res = await fetch(m, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
            if (!res.ok) continue;
            const j = await res.json();
            if (j && Array.isArray(j.elements)) { data = j; await idbPut(key, j); break; }
          } catch (e) { /* timeout/鏡像錯誤：繼續下一個端點 */ }
          finally { if (timer !== null) clearTimeout(timer); }
        }
      }
      if (data && Array.isArray(data.elements)) {
        succeeded = true;
        osmSuccess.add(key);
        rememberOSMTile(key, data);
        applyOSM(data);
      }
    } catch (e) { /* 保留離線保底路網，稍後自動重試 */ }
    finally {
      if (!succeeded) {
        const delay = Math.min(90000, 8000 * (2 ** Math.min(attempt - 1, 4)));
        osmAttempts.set(key, { attempt, retryAt: Date.now() + delay });
      }
      osmPending.delete(key);
      osmActive--;
    }
  })();
}
function isClosedOSMArea(points) {
  if (!Array.isArray(points) || points.length < 4) return false;
  const first = points[0], last = points[points.length - 1];
  return Number.isFinite(first[0]) && Number.isFinite(first[1]) && Number.isFinite(last[0]) && Number.isFinite(last[1]) &&
    Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6;
}
function applyOSM(data) {
  if (!data || !Array.isArray(data.elements)) return;
  const affected = new Set();
  for (const el of data.elements) {
    const t = el.tags || {};
    const featureId = el.id == null ? '' : `${el.type || 'way'}:${el.id}`;
    if (featureId && osmFeatureIds.has(featureId)) continue;
    if (el.type === 'node' && (t.highway === 'bus_stop' || t.public_transport === 'platform') && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
      const w = proj.toWorld(el.lat, el.lon), key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.busStops.push({ lat: el.lat, lon: el.lon, x: w.x, z: w.z, n: t['name:zh-Hant'] || t['name:zh'] || t.name || '巴士站', r: t.ref || t.route_ref || '', o: 'OSM' });
      affected.add(key);
      if (featureId) osmFeatureIds.add(featureId);
      continue;
    }
    if (!el.geometry || el.geometry.length < 2) continue;
    const pts = el.geometry.map(p => [p.lat, p.lon]);
    if (t.highway) {
      const w = osmRoadWidth(t);
      const r = { p: pts, w, z: t['name:zh-Hant'] || t['name:zh'] || t.name || '街道', n: t.name || 'Street', major: /^(motorway|trunk|primary|secondary|tertiary)$/.test(t.highway) };
      indexRoad(r, true, affected);
    } else if ((t.building && t.building !== 'no') || ['stadium', 'sports_centre', 'sports_hall'].includes(t.leisure) || ['school', 'hospital', 'university', 'place_of_worship'].includes(t.amenity)) {
      if (!isClosedOSMArea(pts)) { if (featureId) osmFeatureIds.add(featureId); continue; }
      pts.pop();
      const levels = parseFloat(t['building:levels']);
      const taggedHeight = parseFloat(String(t.height || '').replace(/[^0-9.]/g, ''));
      const sportsVenue = ['stadium', 'sports_centre', 'sports_hall'].includes(t.leisure) || ['stadium', 'sports_centre', 'sports_hall', 'grandstand'].includes(t.building);
      const civicBuilding = ['transportation', 'terminal', 'public', 'government'].includes(t.building);
      const publicFacility = civicBuilding || ['hospital', 'university', 'place_of_worship'].includes(t.amenity);
      const defaultHeight = sportsVenue ? 22 : t.amenity === 'hospital' ? 28 : civicBuilding ? 24 : t.building === 'hotel' ? 36 :
        (t.building === 'commercial' || t.building === 'office') ? 18 :
        (t.building === 'industrial' || t.building === 'warehouse') ? 10 :
        (t.amenity === 'school' || t.building === 'school') ? 12 : 9.75;
      const floors = Number.isFinite(levels) && levels > 0 ? levels : Math.max(2, Math.round(defaultHeight / 3.25));
      const height = Number.isFinite(taggedHeight) && taggedHeight > 0 ? taggedHeight :
        (Number.isFinite(levels) && levels > 0 ? floors * 3.25 : defaultHeight);
      const kind = sportsVenue ? 'sports' : publicFacility ? 'public' :
        t.building === 'commercial' || t.building === 'office' ? 'commercial' :
        t.building === 'industrial' || t.building === 'warehouse' ? 'industrial' :
        t.building === 'school' || t.amenity === 'school' ? 'school' :
        t.building === 'hotel' ? 'hotel' : 'residential';
      const priority = sportsVenue ? 90 : t.amenity === 'hospital' ? 70 : publicFacility ? 55 :
        (t.building === 'commercial' || t.building === 'office') ? 30 :
        (t.building === 'industrial' || t.building === 'warehouse') ? 18 : 0;
      const b = { p: pts, h: height, levels: floors, t: kind, priority,
        name: t['name:zh-Hant'] || t['name:zh'] || t.name || '' };
      const c = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w = proj.toWorld(c[0] / pts.length, c[1] / pts.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      affected.add(key);
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.buildings.push(b);
    } else if (t.natural === 'water' || (t.water && t.water !== 'no') || t.waterway === 'riverbank') {
      if (!isClosedOSMArea(pts)) { if (featureId) osmFeatureIds.add(featureId); continue; }
      pts.pop();
      const center = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w = proj.toWorld(center[0] / pts.length, center[1] / pts.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      affected.add(key);
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.water.push({ p: pts });
      affected.add(key);
    } else if (['forest', 'grass', 'meadow', 'recreation_ground', 'village_green'].includes(t.landuse) || ['park', 'garden', 'nature_reserve'].includes(t.leisure)) {
      if (!isClosedOSMArea(pts)) { if (featureId) osmFeatureIds.add(featureId); continue; }
      pts.pop();
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of pts) {
        const v = proj.toWorld(p[0], p[1]);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
        minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
      }
      if (maxX - minX > 600 || maxZ - minZ > 600) { if (featureId) osmFeatureIds.add(featureId); continue; }
      const center = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w = proj.toWorld(center[0] / pts.length, center[1] / pts.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.green.push({ p: pts });
      affected.add(key);
    }
    if (featureId) osmFeatureIds.add(featureId);
  }
  if (affected.size) {
    for (const key of affected) {
      const ch = chunks.get(key);
      if (ch) disposeChunk(ch);
    }
    if (playerCar) {
      const pcx = Math.floor(playerCar.pos.x / CHUNK), pcz = Math.floor(playerCar.pos.z / CHUNK);
      for (const key of affected) {
        const [tx, tz] = key.split(',').map(Number);
        if (Math.abs(tx - pcx) <= 3 && Math.abs(tz - pcz) <= 3) ensureChunk(tx, tz);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// AI 交通
// ---------------------------------------------------------------------------
const traffic = [];
let trafficBuilt = false;
function nearestRoadSeg(x, z, minD = 10, maxD = 420) {
  let best = null, bd = maxD;
  for (const s of roadSegs) {
    const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
    const d = Math.hypot(mx - x, mz - z);
    if (d > minD && d < bd) { bd = d; best = s; }
  }
  if (!best) {
    for (const ch of chunks.values()) for (const s of ch.roads) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      const d = Math.hypot(mx - x, mz - z);
      if (d > minD && d < bd) { bd = d; best = s; }
    }
  }
  return best;
}
function makeWheelMesh(r, w) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), MAT.tyre);
  tyre.rotation.z = Math.PI / 2; g.add(tyre);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 10), MAT.rim);
  rim.rotation.z = Math.PI / 2; g.add(rim);
  return g;
}
function makeTrafficCarModel(type, color) {
  const g = new THREE.Group();
  const isBus = type === 'bus';
  const isTaxi = type === 'taxi';
  const L = isBus ? 11 : isTaxi ? 4.4 : rand(4.2, 5.0);
  const W = isBus ? 2.5 : 1.9;
  const H = isBus ? 4.3 : 1.25;
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.55, clearcoat: 0.7 });
  if (isBus) {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(W, 1.5, L), paint); lower.position.y = 1.0; g.add(lower);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 1.9, L - 0.4), new THREE.MeshPhysicalMaterial({ color: 0xe8e2d0, roughness: 0.5, metalness: 0.2 }));
    upper.position.y = 2.7; g.add(upper);
    const winMat = new THREE.MeshBasicMaterial({ color: 0x18222c });
    for (let i = -2; i <= 2; i++) {
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.85, 1.3), winMat);
      w1.position.set(0, 1.35, i * 1.9); g.add(w1);
      const w2 = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.95, 1.3), winMat);
      w2.position.set(0, 3.0, i * 1.9); g.add(w2);
    }
    const front = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 1.1, 0.1), winMat);
    front.position.set(0, 3.0, L / 2 + 0.01); g.add(front);
    const route = makeCanvas(256, 64);
    const rg = route.getContext('2d');
    rg.fillStyle = '#111'; rg.fillRect(0, 0, 256, 64);
    rg.fillStyle = '#ffd54f'; rg.font = 'bold 40px sans-serif'; rg.textAlign = 'center'; rg.fillText(pick(['92', '94', '99', '299X', '792M']), 128, 48);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: canvasTexture(route) }));
    sign.position.set(0, 3.9, L / 2 + 0.02); g.add(sign);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, H * 0.55, L), paint);
    body.position.y = H * 0.48; g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W - 0.18, H * 0.5, L * 0.5), new THREE.MeshPhysicalMaterial({ color: isTaxi ? 0x1a1a1a : 0x0e1116, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.9 }));
    cabin.position.set(0, H * 0.85, -L * 0.06); g.add(cabin);
    if (isTaxi) {
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.3), MAT.lightW);
      top.position.set(0, H * 1.12, 0); g.add(top);
    }
  }
  const wr = isBus ? 0.52 : 0.34;
  const wz = isBus ? L * 0.32 : L * 0.31;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wh = makeWheelMesh(wr, isBus ? 0.3 : 0.24);
    wh.position.set(sx * (W / 2 - 0.02), wr, sz * wz);
    g.add(wh);
  }
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.05), MAT.lightW);
  hl.position.set(-W * 0.28, isBus ? 0.9 : 0.55, L / 2 + 0.01); g.add(hl);
  const hl2 = hl.clone(); hl2.position.x = W * 0.28; g.add(hl2);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.05), MAT.lightR);
  tl.position.set(-W * 0.3, isBus ? 0.9 : 0.55, -L / 2 - 0.01); g.add(tl);
  const tl2 = tl.clone(); tl2.position.x = W * 0.3; g.add(tl2);
  g.userData = { L, W, isBus, wheels: [], headlights: [hl, hl2], taillights: [tl, tl2] };
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
function segForVehicle() {
  const seg = nearestRoadSeg(playerCar.pos.x, playerCar.pos.z, 24, 380);
  if (!seg) return null;
  return { ...seg };
}
function spawnTraffic(force = false) {
  if (!playerCar) return;
  const hk = Math.abs(proj.lat - 22.38) < 0.3;
  const max = G.touch ? 9 : 14;
  if (traffic.length >= max) return;
  const seg = segForVehicle();
  if (!seg) return;
  const r = Math.random();
  const type = hk && r < 0.18 ? 'bus' : hk && r < 0.42 ? 'taxi' : 'car';
  const colors = hk ? [0xdedede, 0x1a1a1a, 0x8a1f24, 0x24406b, 0x777f88, 0xc9c9c1] : [0xdedede, 0x222222, 0x9a2b2b, 0x2d4f7a, 0x8d9298, 0xd8d2c0];
  const model = makeTrafficCarModel(type, pick(colors));
  const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
  const len = Math.hypot(dx, dz) || 1;
  const dir = Math.random() < 0.5 ? 1 : -1;
  const v = {
    model, type, seg, t: Math.random() * 0.7, dir, speed: type === 'bus' ? 7 : rand(8, 14),
    maxSpeed: type === 'bus' ? 11 : rand(13, 20), lane: seg.w * 0.22, state: 'drive',
    stopTimer: 0, stop: null, wavCooldown: rand(6, 18), yaw: 0, len
  };
  model.position.set(seg.ax + dx * v.t, terrainHeight(seg.ax, seg.az) + 0.05, seg.az + dz * v.t);
  scene.add(model);
  traffic.push(v);
}
function nextSeg(v, bx, bz) {
  let best = null, bd = 34;
  for (const ch of chunks.values()) for (const s of ch.roads) {
    for (const [ex, ez] of [[s.ax, s.az], [s.bx, s.bz]]) {
      const d = Math.hypot(ex - bx, ez - bz);
      if (d < bd) { bd = d; best = s; }
    }
  }
  if (best) {
    const useA = Math.hypot(best.ax - bx, best.az - bz) < Math.hypot(best.bx - bx, best.bz - bz);
    return { ...best, ax: useA ? best.ax : best.bx, az: useA ? best.az : best.bz, bx: useA ? best.bx : best.ax, bz: useA ? best.bz : best.az };
  }
  const s = v.seg;
  return { ...s, ax: s.bx, az: s.bz, bx: s.ax, bz: s.az };
}
function updateTraffic(dt) {
  if (!G.started) return;
  if (Math.random() < dt * 0.45) spawnTraffic();
  for (let i = traffic.length - 1; i >= 0; i--) {
    const v = traffic[i];
    const dx = v.seg.bx - v.seg.ax, dz = v.seg.bz - v.seg.az;
    const len = Math.hypot(dx, dz) || 1;
    let speed = v.speed;
    // 到站
    if (v.type === 'bus' && v.state === 'drive') {
      v.wavCooldown -= dt;
      for (const s of busStopsWorld) {
        const d = Math.hypot(s.x - v.model.position.x, s.z - v.model.position.z);
        if (d < 18 && v.wavCooldown <= 0) {
          v.state = 'arriving'; v.stopTimer = 3.2; v.stop = s;
          v.wavCooldown = 45;
          audio.playBusWav(pick(['TH7102 B_D Buzzer.wav', 'Voith Gear Button.wav', '95XX Telargo Sound.wav', '7058 B_D Open.wav', '2298 Octopus.wav', '8038 Door Lock.wav']), v.model.position.clone());
          break;
        }
      }
    }
    if (v.state === 'arriving') {
      speed = Math.max(0, speed * 0.94 - 2 * dt);
      v.stopTimer -= dt;
      if (v.stopTimer < 2.4 && v.stopTimer > 2.3) audio.playBusWav('8325 Handbrake.wav', v.model.position.clone());
      if (v.stopTimer < 1.4 && v.stopTimer > 1.3) audio.playBusWav('7058 B_D Open.wav', v.model.position.clone());
      if (v.stopTimer < 0.5 && v.stopTimer > 0.4) audio.playBusWav('8038 Door Lock.wav', v.model.position.clone());
      if (v.stopTimer <= 0) {
        v.state = 'drive'; v.speed = 2;
        audio.playBusWav('8325 Off Handbrake.wav', v.model.position.clone());
      }
    } else {
      // 與玩家保持距離
      const pdx = playerCar.pos.x - v.model.position.x, pdz = playerCar.pos.z - v.model.position.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < 13 && pd > 2) speed = Math.min(speed, pd * 0.9);
      const priority = Date.now() < (G.ctos?.greenWaveUntil || 0);
      const busBoost = v.type === 'bus' && Date.now() < (G.ctos?.busBoostUntil || 0);
      const cap = v.maxSpeed * (priority ? 1.35 : 1) * (busBoost ? 1.8 : 1);
      v.speed = Math.min(cap, v.speed + 5 * dt);
      speed = v.speed;
    }
    v.t += (v.dir * speed * dt) / len;
    if (v.t >= 1) { v.seg = nextSeg(v, v.seg.bx, v.seg.bz); v.t = 0; }
    if (v.t <= 0) { v.seg = nextSeg(v, v.seg.ax, v.seg.az); v.t = 1; }
    const nx = -dz / len, nz = dx / len;
    const px = lerp(v.seg.ax, v.seg.bx, v.t) + nx * v.lane;
    const pz = lerp(v.seg.az, v.seg.bz, v.t) + nz * v.lane;
    const y = terrainHeight(px, pz) + 0.02;
    v.model.position.set(px, y, pz);
    v.yaw = Math.atan2(dx * v.dir, dz * v.dir);
    v.model.rotation.y = v.yaw;
    // 車輪
    v.model.userData.wheels.forEach(w => { w.rotation.x += speed * dt * 2.2; });
    // 燈光
    const night = G.weather === 'night' || G.weather === 'storm' || G.weather === 'rain';
    v.model.userData.headlights.forEach(h => h.material = night ? MAT.lightW : MAT.lightW);
    if (Math.hypot(px - playerCar.pos.x, pz - playerCar.pos.z) > 700) {
      scene.remove(v.model); disposeObject(v.model); traffic.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// 行人
// ---------------------------------------------------------------------------
const pedestrians = [];
function makePedestrian() {
  const g = new THREE.Group();
  const shirt = new THREE.MeshStandardMaterial({ color: pick([0xd8d0c0, 0x2b3a55, 0x7a2b2b, 0x394d3a, 0x1a1a1a, 0xc9a15a]), roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.62, 4, 8), shirt);
  body.position.y = 0.85; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd9a87c, roughness: 0.8 }));
  head.position.y = 1.5; g.add(head);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x23252b }));
  leg.position.set(0, 0.35, 0); g.add(leg);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function spawnPedestrian() {
  if (pedestrians.length >= (G.touch ? 6 : 10)) return;
  const seg = nearestRoadSeg(playerCar.pos.x, playerCar.pos.z, 8, 160);
  if (!seg) return;
  const g = makePedestrian();
  const side = Math.random() < 0.5 ? -1 : 1;
  const v = { model: g, seg, t: Math.random(), dir: Math.random() < 0.5 ? 1 : -1, side, speed: rand(0.8, 1.5), phase: rand(0, TAU) };
  scene.add(g);
  pedestrians.push(v);
}
function updatePedestrians(dt) {
  if (!G.started) return;
  if (Math.random() < dt * 0.3) spawnPedestrian();
  for (let i = pedestrians.length - 1; i >= 0; i--) {
    const p = pedestrians[i];
    const dx = p.seg.bx - p.seg.ax, dz = p.seg.bz - p.seg.az;
    const len = Math.hypot(dx, dz) || 1;
    p.t += p.dir * p.speed * dt / len;
    if (p.t > 1) { p.seg = nextSeg(p, p.seg.bx, p.seg.bz); p.t = 0; }
    if (p.t < 0) { p.seg = nextSeg(p, p.seg.ax, p.seg.az); p.t = 1; }
    const nx = -dz / len, nz = dx / len;
    const off = p.seg.w / 2 + 1.2;
    const px = lerp(p.seg.ax, p.seg.bx, p.t) + nx * off * p.side;
    const pz = lerp(p.seg.az, p.seg.bz, p.t) + nz * off * p.side;
    p.model.position.set(px, terrainHeight(px, pz) + 0.02, pz);
    p.model.rotation.y = Math.atan2(dx * p.dir, dz * p.dir);
    p.model.position.y += Math.abs(Math.sin(G.frame * 0.12 + p.phase)) * 0.05;
    if (Math.hypot(px - playerCar.pos.x, pz - playerCar.pos.z) > 260) {
      scene.remove(p.model); disposeObject(p.model); pedestrians.splice(i, 1);
    }
  }
}

// ===========================================================================
// Part 3 · 西貢海灣別墅、座駕、FLYLE、獅子、拖車、機場
// ===========================================================================
const MAT_CAR = {
  gold: new THREE.MeshPhysicalMaterial({ color: 0xffb81f, metalness: 0.45, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.5, emissive: 0x4a2a00, emissiveIntensity: 0.3 }),
  goldTrim: new THREE.MeshStandardMaterial({ color: 0xe8c26a, metalness: 1, roughness: 0.18 }),
  carbon: new THREE.MeshPhysicalMaterial({ color: 0x111214, metalness: 0.6, roughness: 0.35, clearcoat: 0.8 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x9cc9dd, metalness: 0.35, roughness: 0.04, transparent: true, opacity: 0.38, envMapIntensity: 2.2, clearcoat: 1 }),
  leather: new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.62 }),
  leatherDark: new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.6 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.12 }),
  head: new THREE.MeshBasicMaterial({ color: 0xfff8e0 }),
  tail: new THREE.MeshBasicMaterial({ color: 0xff1a10 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.95 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd8b45a, metalness: 0.95, roughness: 0.15 }),
  suit: new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.62 }),
  shirt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
  tie: new THREE.MeshStandardMaterial({ color: 0xb01e2a, roughness: 0.55 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xd9a87c, roughness: 0.75 }),
  hair: new THREE.MeshStandardMaterial({ color: 0x0c0b0a, roughness: 0.55 }),
  metalFrame: new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.12 }),
  lion: new THREE.MeshStandardMaterial({ color: 0xc99b58, roughness: 0.85 }),
  mane: new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.95 }),
  black: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 })
};

// ---------------------------------------------------------------------------
// 車輛模型
// ---------------------------------------------------------------------------
const CARS = {
  gold:    { name: 'FLYLE 金黃開篷超跑', sub: 'AURUM GT · 開篷 · 6.8L V12', color: 'gold', convertible: true, speed: 88, accel: 19, handling: 1.15 },
  phantom: { name: '防彈勞斯萊斯幻影', sub: 'PHANTOM B6 · 行政防彈', color: 'black', convertible: false, speed: 62, accel: 10, handling: 0.9 },
  hyper:   { name: '碳纖維極速超跑', sub: 'VORTEX X · 碳纖 · 1,600 匹', color: 'cyan', convertible: false, speed: 108, accel: 25, handling: 1.25 },
  armored: { name: '重裝防彈越野車', sub: 'TITAN MRAP · 軍規裝甲', color: 'green', convertible: false, speed: 52, accel: 9, handling: 0.8 }
};
function carPaint(id) {
  if (id === 'gold') return MAT_CAR.gold;
  if (id === 'phantom') return new THREE.MeshPhysicalMaterial({ color: 0x08080a, metalness: 0.9, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.6 });
  if (id === 'hyper') return new THREE.MeshPhysicalMaterial({ color: 0x0a3546, metalness: 0.85, roughness: 0.18, clearcoat: 1, envMapIntensity: 1.8 });
  return new THREE.MeshPhysicalMaterial({ color: 0x2b3329, metalness: 0.6, roughness: 0.45, clearcoat: 0.6 });
}
function carBodyGeometry(L, W, profile) {
  const shape = new THREE.Shape();
  shape.moveTo(profile[0][0] * L, profile[0][1]);
  for (let i = 1; i < profile.length; i++) shape.lineTo(profile[i][0] * L, profile[i][1]);
  shape.closePath();
  let g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, steps: 1 });
  g.rotateY(Math.PI / 2);
  g.translate(-W / 2, 0, 0);
  return g;
}
function makeWheel(r = 0.36, w = 0.26, rimMat = MAT_CAR.rim) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), MAT_CAR.tyre);
  tyre.rotation.z = Math.PI / 2; g.add(tyre);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 12), rimMat);
  rim.rotation.z = Math.PI / 2; g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w + 0.05, 8), MAT_CAR.chrome);
  hub.rotation.z = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, r * 0.08, r * 1.05), MAT_CAR.rim);
    spoke.rotation.x = i * Math.PI / 5; g.add(spoke);
  }
  return g;
}
function buildFlyle() {
  const g = new THREE.Group();
  // 軀幹、白西裝
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.26), MAT_CAR.suit);
  torso.position.set(0, 0.98, 0); torso.castShadow = true; g.add(torso);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 0.03), MAT_CAR.shirt);
  shirt.position.set(0, 0.99, 0.14); g.add(shirt);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.02), MAT_CAR.tie);
  tie.position.set(0, 0.95, 0.16); g.add(tie);
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.2), MAT_CAR.suit);
  collar.position.set(0, 1.25, 0); g.add(collar);
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.02), new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.6 }));
    lapel.position.set(side * 0.12, 1.02, 0.155); lapel.rotation.z = side * 0.22; g.add(lapel);
  }
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), MAT_CAR.goldTrim);
    btn.position.set(0, 0.86 - i * 0.11, 0.17); g.add(btn);
  }
  // 頭、髮型、反光金屬框墨鏡
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), MAT_CAR.skin);
  neck.position.set(0, 1.3, 0); g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), MAT_CAR.skin);
  head.position.set(0, 1.46, 0); head.castShadow = true; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, 0, TAU, 0, Math.PI * 0.55), MAT_CAR.hair);
  hair.position.set(0, 1.47, -0.01); g.add(hair);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.035), MAT_CAR.metalFrame);
  frame.position.set(0, 1.47, 0.145); g.add(frame);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.062, 0.012), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, metalness: 0.9, roughness: 0.05, reflectivity: 1 }));
  lens.position.set(0, 1.47, 0.165); g.add(lens);
  const glint = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.005), new THREE.MeshBasicMaterial({ color: 0xbfe8ff }));
  glint.position.set(-0.06, 1.49, 0.173); glint.rotation.z = -0.2; g.add(glint);
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), MAT_CAR.skin); earL.position.set(-0.155, 1.45, 0); g.add(earL);
  const earR = earL.clone(); earR.position.x = 0.155; g.add(earR);
  // 坐姿雙腿
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.16, 0.42), MAT_CAR.suit);
    thigh.position.set(side * 0.11, 0.62, 0.2); g.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.38, 0.14), MAT_CAR.suit);
    shin.position.set(side * 0.11, 0.34, 0.4); g.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.27), MAT_CAR.black);
    shoe.position.set(side * 0.11, 0.16, 0.5); g.add(shoe);
  }
  // 握方向盤的手臂
  for (const side of [-1, 1]) {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.12), MAT_CAR.suit);
    upper.position.set(side * 0.23, 1.05, 0.12); upper.rotation.x = 0.65; upper.rotation.z = side * -0.18; g.add(upper);
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.3, 0.09), MAT_CAR.suit);
    fore.position.set(side * 0.16, 0.86, 0.32); fore.rotation.x = 1.15; g.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), MAT_CAR.skin);
    hand.position.set(side * 0.13, 0.78, 0.4); g.add(hand);
  }
  const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), MAT_CAR.goldTrim);
  watch.position.set(-0.16, 0.82, 0.35); watch.rotation.x = 1.15; g.add(watch);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function buildLion() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), MAT_CAR.lion);
  body.scale.set(0.3, 0.28, 0.5); body.position.set(0, 0.55, 0.05); body.castShadow = true; g.add(body);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), MAT_CAR.lion);
  chest.position.set(0, 0.66, 0.32); g.add(chest);
  // 多層鬃毛
  for (let layer = 0; layer < 3; layer++) {
    const r = 0.3 + layer * 0.06;
    const mane = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), MAT_CAR.mane);
    mane.scale.set(1.05, 1.12, 0.55);
    mane.position.set(0, 0.95, 0.38 - layer * 0.02);
    g.add(mane);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), MAT_CAR.lion);
  head.position.set(0, 0.98, 0.55); head.castShadow = true; g.add(head);
  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xe3c08a, roughness: 0.8 }));
  muzzle.position.set(0, 0.92, 0.7); g.add(muzzle);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.07, 0.05), MAT_CAR.black);
  nose.position.set(0, 0.965, 0.80); g.add(nose);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.02), MAT_CAR.black);
  mouth.position.set(0, 0.90, 0.785); g.add(mouth);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.16, 7), MAT_CAR.lion);
    ear.position.set(side * 0.27, 1.20, 0.40); ear.rotation.z = side * -0.55; ear.rotation.x = -0.2; g.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.09, 7), new THREE.MeshStandardMaterial({ color: 0xe3c08a, roughness: 0.85 }));
    inner.position.set(side * 0.29, 1.20, 0.44); inner.rotation.z = side * -0.55; inner.rotation.x = -0.2; g.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe8b84a }));
    eye.position.set(side * 0.075, 1.03, 0.73); g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), MAT_CAR.black);
    pupil.position.set(side * 0.075, 1.03, 0.755); g.add(pupil);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.02), MAT_CAR.mane);
    brow.position.set(side * 0.075, 1.075, 0.735); brow.rotation.z = side * 0.25; g.add(brow);
  }
  // 四肢
  for (const side of [-1, 1]) {
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.42, 8), MAT_CAR.lion);
    front.position.set(side * 0.18, 0.28, 0.4); g.add(front);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), MAT_CAR.lion);
    paw.position.set(side * 0.18, 0.08, 0.47); g.add(paw);
    const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.38, 8), MAT_CAR.lion);
    rear.position.set(side * 0.2, 0.26, -0.2); g.add(rear);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.6, 6), MAT_CAR.lion);
  tail.position.set(0.1, 0.55, -0.5); tail.rotation.x = -0.7; g.add(tail);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), MAT_CAR.mane);
  tuft.position.set(0.1, 0.36, -0.72); g.add(tuft);
  g.scale.setScalar(1.02);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function buildCarModel(id) {
  const def = CARS[id] || CARS.gold;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const paint = carPaint(id);
  const L = id === 'phantom' ? 5.8 : id === 'armored' ? 5.4 : id === 'hyper' ? 4.8 : 4.6;
  const W = id === 'armored' ? 2.3 : id === 'phantom' ? 2.05 : 1.96;
  let profile;
  if (id === 'gold') profile = [[-0.5, 0.30], [-0.47, 0.56], [-0.32, 0.72], [-0.10, 0.92], [0.08, 0.99], [0.30, 0.96], [0.44, 0.82], [0.5, 0.42]];
  else if (id === 'hyper') profile = [[-0.5, 0.24], [-0.46, 0.52], [-0.30, 0.66], [-0.06, 0.82], [0.08, 0.84], [0.28, 0.76], [0.46, 0.56], [0.5, 0.32]];
  else if (id === 'armored') profile = [[-0.5, 0.36], [-0.5, 0.9], [-0.42, 0.98], [0.32, 0.98], [0.44, 0.86], [0.5, 0.5], [0.5, 0.34]];
  else profile = [[-0.5, 0.32], [-0.5, 0.78], [-0.4, 0.9], [-0.12, 1.0], [0.16, 1.0], [0.36, 0.9], [0.48, 0.68], [0.5, 0.36]];
  const bodyMesh = new THREE.Mesh(carBodyGeometry(L, W, profile), paint);
  bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; body.add(bodyMesh);
  // 碳纖前擾流、側裙、尾翼
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.07, 0.52), MAT_CAR.carbon);
  splitter.position.set(0, 0.22, L / 2 - 0.12); body.add(splitter);
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(W * 0.99, 0.36, 0.22), paint);
  frontFascia.position.set(0, 0.46, L / 2 - 0.03); body.add(frontFascia);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.56, 0.17, 0.05), MAT_CAR.carbon);
  grille.position.set(0, 0.40, L / 2 + 0.09); body.add(grille);
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(W * 0.99, 0.56, 0.18), paint);
  rearFascia.position.set(0, 0.56, -L / 2 + 0.03); body.add(rearFascia);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.20, 0.30), MAT_CAR.carbon);
  diffuser.position.set(0, 0.27, -L / 2 + 0.04); body.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.28), MAT_CAR.carbon);
    fin.position.set(i * W * 0.14, 0.27, -L / 2 + 0.04); body.add(fin);
  }
  const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, L * 0.55), MAT_CAR.carbon);
  skirtL.position.set(-W / 2, 0.28, 0); body.add(skirtL);
  const skirtR = skirtL.clone(); skirtR.position.x = W / 2; body.add(skirtR);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.05, 0.34), MAT_CAR.carbon);
  spoiler.position.set(0, id === 'armored' ? 1.28 : 1.06, -L / 2 + 0.14); body.add(spoiler);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.08), MAT_CAR.carbon);
    strut.position.set(side * W * 0.36, (id === 'armored' ? 1.16 : 0.94), -L / 2 + 0.14); body.add(strut);
  }
  // 擋風玻璃
  if (id !== 'armored') {
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.84, 0.58), MAT_CAR.glass);
    ws.position.set(0, id === 'hyper' ? 0.95 : 1.14, id === 'hyper' ? 0.62 : 0.52);
    ws.rotation.x = -0.62; body.add(ws);
    const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, 0.035, 0.04), MAT_CAR.chrome);
    wsFrame.position.set(0, id === 'hyper' ? 1.24 : 1.42, id === 'hyper' ? 0.46 : 0.38);
    wsFrame.rotation.x = -0.62; body.add(wsFrame);
  } else {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.55, 0.04), MAT_CAR.glass);
    ws.position.set(0, 1.15, L / 2 - 0.32); ws.rotation.x = -0.25; body.add(ws);
  }
  // 座艙、方向盤、座椅
  const cockpit = new THREE.Group();
  cockpit.position.set(0, 0.30, 0); body.add(cockpit);
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.46), MAT_CAR.leather);
    seat.position.set(side * 0.44, 0.42, -0.05); cockpit.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.12), MAT_CAR.leather);
    back.position.set(side * 0.44, 0.66, -0.3); back.rotation.x = -0.12; cockpit.add(back);
  }
  const sw = new THREE.Group();
  const swRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 20), MAT_CAR.black);
  swRing.rotation.x = 1.15; sw.add(swRing);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), MAT_CAR.goldTrim);
  swHub.rotation.x = 1.15; sw.add(swHub);
  sw.position.set(-0.44, 0.82, 0.4); cockpit.add(sw);
  // 車輪
  const wheels = [], frontWheels = [];
  const wr = id === 'armored' ? 0.5 : id === 'hyper' ? 0.40 : 0.45;
  const wz = L * 0.31;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wh = makeWheel(wr, id === 'armored' ? 0.38 : 0.32);
    wh.position.set(sx * (W / 2 + 0.04), wr, sz * wz);
    body.add(wh); wheels.push(wh);
    if (sz > 0) frontWheels.push(wh);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(wr + 0.05, 0.06, 6, 20), MAT_CAR.carbon);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(sx * (W / 2 + 0.055), wr, sz * wz);
    body.add(arch);
  }
  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.30, 0.86), MAT_CAR.carbon);
    intake.position.set(sx * (W / 2 + 0.015), 0.58, -wz + 0.86); body.add(intake);
    const doorLine = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.02, 1.15), MAT_CAR.chrome);
    doorLine.position.set(sx * (W / 2 + 0.02), 0.9, 0.1); body.add(doorLine);
  }
  // 燈
  const headlights = [], taillights = [];
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.05), MAT_CAR.head);
    hl.position.set(sx * W * 0.30, 0.60, L / 2 + 0.055); hl.rotation.y = sx * -0.12; body.add(hl); headlights.push(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.05), MAT_CAR.tail);
    tl.position.set(sx * W * 0.30, 0.78, -L / 2 - 0.055); body.add(tl); taillights.push(tl);
  }
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.055, 0.035), new THREE.MeshBasicMaterial({ color: 0xff2018 }));
  tailBar.position.set(0, 0.88, -L / 2 - 0.06); body.add(tailBar);
  for (const sx of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.035, L * 0.62), MAT_CAR.goldTrim);
    trim.position.set(sx * (W / 2 + 0.015), 0.6, 0); body.add(trim);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.5, 0.07), MAT_CAR.chrome);
    pillar.position.set(sx * W * 0.4, 0.9, 0.55); pillar.rotation.x = -0.3; body.add(pillar);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.09, 0.26), MAT_CAR.leatherDark);
  dash.position.set(0, 0.80, 0.32); body.add(dash);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.14), new THREE.MeshBasicMaterial({ map: labelTexture('FLYLE 1', '#f4f2e6', '#1a1a1a', 512, 128) }));
  plate.position.set(0, 0.40, -L / 2 - 0.105); plate.rotation.y = Math.PI; body.add(plate);
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.20), new THREE.MeshBasicMaterial({ map: labelTexture('FLYLE', '#111111', '#e8c26a', 640, 128), transparent: true }));
  badge.position.set(0, 0.66, -L / 2 - 0.106); badge.rotation.y = Math.PI; body.add(badge);
  // 四出排氣管
  const exhausts = [];
  for (const sx of [-1, 1]) for (const o of [0.22, 0.38]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.20, 10), MAT_CAR.chrome);
    ex.rotation.x = Math.PI / 2; ex.position.set(sx * o, 0.30, -L / 2 - 0.10); body.add(ex); exhausts.push(ex);
  }
  // 後視鏡
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.05), MAT_CAR.chrome);
    stalk.position.set(sx * (W / 2 + 0.08), 0.98, 0.62); body.add(stalk);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.20), paint);
    mirror.position.set(sx * (W / 2 + 0.17), 1.01, 0.62); body.add(mirror);
  }
  // 防滾架
  for (const sx of [-1, 1]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 14, Math.PI), MAT_CAR.goldTrim);
    hoop.rotation.y = Math.PI / 2;
    hoop.position.set(sx * 0.44, 1.02, -0.48); body.add(hoop);
  }
  // LED 日行燈
  for (const sx of [-1, 1]) {
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.035, 0.03), new THREE.MeshBasicMaterial({ color: 0xf6fbff }));
    drl.position.set(sx * W * 0.30, 0.51, L / 2 + 0.06); body.add(drl);
  }
  g.userData = { body, wheels, frontWheels, steeringWheel: sw, headlights, taillights, exhausts, L, W, convertible: def.convertible };
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------------------------------------------------------------------------
// 別墅
// ---------------------------------------------------------------------------
let villaGroup = null;
function findDrivewayExit() {
  let best = null, bd = 1e9;
  for (const r of HK_SAIKUNG.roads) {
    if (r.n !== '普通道') continue;
    for (const [la, lo] of r.p) {
      const w = proj.toWorld(la, lo);
      const d = Math.hypot(w.x, w.z);
      if (d >= 76 && d <= 112 && d < bd) { bd = d; best = w; }
    }
  }
  // 保底點位在內建普通道上，無需等待即時 OSM。
  return best || { x: 45, z: -66 };
}
function buildDriveway() {
  drivewayReady = false; drivewaySamples = [];
  const target = findDrivewayExit();
  const pts = [
    new THREE.Vector3(0, 0, 52), new THREE.Vector3(0, 0, 38), new THREE.Vector3(0, 0, 18),
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(14, 0, -11),
    new THREE.Vector3(24, 0, -22), new THREE.Vector3(32, 0, -34),
    new THREE.Vector3(36, 0, -44),
    new THREE.Vector3(target.x, 0, target.z)
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const N = 110;
  const raw = [];
  for (let i = 0; i <= N; i++) {
    const p = curve.getPoint(i / N);
    // 直接採用原生地形高度，避免車道下切至地表網格以下；路線整體由別墅坡地降至市區道路。
    const y = terrainHeight(p.x, p.z);
    raw.push({ x: p.x, z: p.z, y, w: 4.2 });
  }
  drivewaySamples = raw;
  drivewayReady = true;
  const grp = new THREE.Group();
  const pos = [], idx = [], uv = [];
  let vi = 0;
  const hw = 4.7;
  for (let i = 0; i < N; i++) {
    const a = raw[i], b = raw[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const p4 = [
      [a.x + nx * hw, terrainHeight(a.x + nx * hw, a.z + nz * hw) + 0.055, a.z + nz * hw],
      [a.x - nx * hw, terrainHeight(a.x - nx * hw, a.z - nz * hw) + 0.055, a.z - nz * hw],
      [b.x - nx * hw, terrainHeight(b.x - nx * hw, b.z - nz * hw) + 0.055, b.z - nz * hw],
      [b.x + nx * hw, terrainHeight(b.x + nx * hw, b.z + nz * hw) + 0.055, b.z + nz * hw]
    ];
    for (const p of p4) { pos.push(...p); uv.push(p[0] * 0.1, p[2] * 0.1); }
    idx.push(vi, vi + 2, vi + 1, vi, vi + 3, vi + 2); vi += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const road = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x34383e, roughness: 0.88, metalness: 0.04 }));
  road.receiveShadow = true; grp.add(road);
  // 連續雙金線
  const lpos = [], lidx = []; let lvi = 0;
  for (const off of [-0.24, 0.24]) {
    for (let i = 0; i <= N; i++) {
      const a = raw[i];
      const b = raw[Math.min(N, i + 1)], pv = raw[Math.max(0, i - 1)];
      const dx = b.x - pv.x, dz = b.z - pv.z, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const x1 = a.x + nx * off, z1 = a.z + nz * off, x2 = a.x + nx * (off + 0.10), z2 = a.z + nz * (off + 0.10);
      lpos.push(x1, terrainHeight(x1, z1) + 0.085, z1);
      lpos.push(x2, terrainHeight(x2, z2) + 0.085, z2);
    }
    for (let i = 0; i < N; i++) {
      const k = i * 2;
      lidx.push(lvi + k, lvi + k + 1, lvi + k + 2, lvi + k + 1, lvi + k + 3, lvi + k + 2);
    }
    lvi += (N + 1) * 2;
  }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
  lgeo.setIndex(lidx); lgeo.computeVertexNormals();
  grp.add(new THREE.Mesh(lgeo, new THREE.MeshBasicMaterial({ color: 0xf0c96a, side: THREE.DoubleSide })));
  const epos = [], eidx = []; let evi = 0;
  for (const side of [-1, 1]) {
    const off = (hw - 0.38) * side;
    for (let i = 0; i <= N; i++) {
      const a = raw[i], b = raw[Math.min(N, i + 1)], pv = raw[Math.max(0, i - 1)];
      const dx = b.x - pv.x, dz = b.z - pv.z, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const x1 = a.x + nx * (off - 0.09), z1 = a.z + nz * (off - 0.09);
      const x2 = a.x + nx * (off + 0.09), z2 = a.z + nz * (off + 0.09);
      epos.push(x1, terrainHeight(x1, z1) + 0.09, z1);
      epos.push(x2, terrainHeight(x2, z2) + 0.09, z2);
    }
    for (let i = 0; i < N; i++) {
      const k = i * 2;
      eidx.push(evi + k, evi + k + 1, evi + k + 2, evi + k + 1, evi + k + 3, evi + k + 2);
    }
    evi += (N + 1) * 2;
  }
  const egeo = new THREE.BufferGeometry();
  egeo.setAttribute('position', new THREE.Float32BufferAttribute(epos, 3));
  egeo.setIndex(eidx); egeo.computeVertexNormals();
  grp.add(new THREE.Mesh(egeo, new THREE.MeshBasicMaterial({ color: 0xf2efe6, side: THREE.DoubleSide })));
  // 兩側石質路緣
  for (const side of [-1, 1]) for (let i = 0; i < N; i += 4) {
    const a = raw[i], b = raw[Math.min(N, i + 4)];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, len + 0.1), new THREE.MeshStandardMaterial({ color: 0xc9c1ae, roughness: 0.8 }));
    curb.position.set((a.x + b.x) / 2 + nx * (hw + 0.14) * side, (a.y + b.y) / 2 + 0.1, (a.z + b.z) / 2 + nz * (hw + 0.14) * side);
    curb.rotation.y = Math.atan2(dx, dz); curb.castShadow = true; grp.add(curb);
  }
  // 金色路燈與護欄
  for (let i = 4; i < N; i += 9) {
    const s = raw[i];
    const dx = raw[i + 1].x - s.x, dz = raw[i + 1].z - s.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const side = i % 2 ? 1 : -1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6), MAT.pole);
    pole.position.set(s.x + nx * 5.4 * side, s.y + 2.1, s.z + nz * 5.4 * side);
    grp.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe1a0 }));
    lamp.position.set(s.x + nx * 5.4 * side, s.y + 4.2, s.z + nz * 5.4 * side);
    grp.add(lamp);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 3.2), MAT_CAR.goldTrim);
    rail.position.set(s.x - nx * 4.4 * side, s.y + 0.55, s.z - nz * 4.4 * side);
    rail.rotation.y = Math.atan2(dx, dz);
    grp.add(rail);
  }
  // 車輛在牌樓內側，車頭朝 -Z，可直線通過入口駛上外接道路。
  villaSpawn = { x: 0, y: terrainHeight(0, 45) + 0.10, z: 45, yaw: Math.PI };
  return grp;
}
function addBox(parent, w, h, d, mat, x, y, z, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m);
  return m;
}
function labelTexture(text, bg, fg, w = 512, h = 128) {
  const c = makeCanvas(w, h); const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = `bold ${Math.round(h * 0.62)}px "Arial Black", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
  return canvasTexture(c);
}
function textPlaque(text, sub) {
  const c = makeCanvas(1024, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#4a1010'; g.fillRect(0, 0, 1024, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#f6dd9c'); grad.addColorStop(0.5, '#e8c26a'); grad.addColorStop(1, '#a97822');
  g.strokeStyle = grad; g.lineWidth = 10; g.strokeRect(14, 14, 996, 228);
  g.fillStyle = grad; g.textAlign = 'center';
  g.font = 'bold 72px "Noto Serif TC", serif';
  g.fillText(text, 512, 128);
  g.font = '34px "Noto Sans TC", sans-serif'; g.fillStyle = '#f4e3b2';
  g.fillText(sub, 512, 196);
  return canvasTexture(c);
}
function buildVilla() {
  if (villaGroup) { scene.remove(villaGroup); disposeObject(villaGroup); }
  const g = new THREE.Group();
  const base = 26;
  const stone = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf0ebdf, roughness: 0.48 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232220, roughness: 0.55 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.75 });
  // 山海平台
  addBox(g, 104, 8, 84, stone, -6, base - 4.2, 2);
  addBox(g, 106, 0.5, 86, white, -6, base - 0.25, 2);
  // 三層現代海灣風格主別墅
  const hx = -18, hz = 4;
  for (let f = 0; f < 3; f++) {
    const y = base + f * 3.5;
    addBox(g, 36, 0.46, 19, white, hx, y + 0.16, hz + 0.2);
    for (const cx of [-16.4, -8.2, 0, 8.2, 16.4]) addBox(g, 0.44, 3.3, 0.44, white, hx + cx, y + 1.8, hz + 8.45);
    // 側牆
    addBox(g, 1.2, 3.3, 17, white, hx - 16.4, y + 1.8, hz);
    addBox(g, 1.2, 3.3, 17, white, hx + 16.4, y + 1.8, hz);
    addBox(g, 34, 3.3, 0.8, f === 0 ? white : stone, hx, y + 1.8, hz - 8.1);
    // 大面玻璃海景幕牆（兩端實牆）
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(22, 3.0), MAT.glass);
    glass.position.set(hx, y + 1.85, hz + 8.18); g.add(glass);
    addBox(g, 6, 3.3, 0.5, white, hx - 14, y + 1.8, hz + 8.2);
    addBox(g, 6, 3.3, 0.5, white, hx + 14, y + 1.8, hz + 8.2);
    addBox(g, 4.2, 0.5, 0.14, dark, hx - 14, y + 2.1, hz + 8.47, false);
    addBox(g, 4.2, 0.5, 0.14, dark, hx + 14, y + 2.1, hz + 8.47, false);
    if (f === 0) for (let i = 0; i < 9; i++) addBox(g, 0.10, 3.1, 0.10, wood, hx + 11.3 + i * 0.62, y + 1.75, hz + 8.52, false);
    // 窗框
    for (let i = -3; i <= 3; i++) addBox(g, 0.12, 3.2, 0.16, dark, hx + i * 4.4, y + 1.8, hz + 8.2, false);
    // 露台
    addBox(g, 36, 0.22, 3.2, white, hx, y + 0.3, hz + 9.8);
    addBox(g, 36, 1.0, 0.18, white, hx, y + 0.9, hz + 11.3);
    addBox(g, 36.2, 0.08, 0.24, MAT_CAR.goldTrim, hx, y + 1.44, hz + 11.3, false);
    // 室內暖光與家具
    const lamp = new THREE.PointLight(0xffd9a0, f === 0 ? 14 : 8, 30, 2);
    lamp.position.set(hx, y + 2.3, hz + 4); g.add(lamp);
    const rug = new THREE.MeshStandardMaterial({ color: f === 0 ? 0x8a6a48 : f === 1 ? 0x39424c : 0x6a3a3a, roughness: 0.9 });
    addBox(g, 9, 0.04, 5.4, rug, hx + 3, y + 0.36, hz + 1.2, false);
    addBox(g, 3.8, 0.62, 1.3, MAT_CAR.leather, hx + 7, y + 0.7, hz + 3.2);
    addBox(g, 3.8, 0.62, 0.28, MAT_CAR.leather, hx + 7, y + 1.12, hz + 3.7);
    addBox(g, 1.7, 0.36, 0.9, wood, hx + 6.4, y + 0.52, hz + 1.1);
    addBox(g, 2.4, 1.5, 0.08, f === 0 ? MAT_CAR.goldTrim : MAT_CAR.chrome, hx - 11, y + 2.0, hz - 7.85, false);
    addBox(g, 0.9, 0.9, 0.9, MAT_CAR.goldTrim, hx + 13, y + 0.82, hz - 5.5);
  }
  // 屋頂板與女兒牆
  addBox(g, 40, 0.7, 23, white, hx, base + 10.55, hz + 0.6);
  addBox(g, 40.5, 0.3, 0.5, dark, hx, base + 10.2, hz + 12.1, false);
  addBox(g, 40.6, 0.55, 0.8, new THREE.MeshStandardMaterial({ color: 0x3a3530, roughness: 0.45, metalness: 0.3 }), hx, base + 10.28, hz + 11.95, false);
  addBox(g, 4.6, 0.22, 2.4, MAT_CAR.goldTrim, hx, base + 3.4, hz + 9.8);
  addBox(g, 2.8, 2.9, 0.16, new THREE.MeshStandardMaterial({ color: 0x1a2429, metalness: 0.5, roughness: 0.1 }), hx, base + 1.45, hz + 8.55, false);
  const parapet = new THREE.Mesh(new THREE.PlaneGeometry(38, 1.0), MAT.glass);
  parapet.position.set(hx, base + 11.4, hz + 11.9); g.add(parapet);
  // 入口階梯
  for (let i = 0; i < 4; i++) addBox(g, 7, 0.16, 0.7, white, hx, base + 0.08 + i * 0.16, hz + 13.2 - i * 0.55);
  addBox(g, 4.6, 2.6, 0.18, MAT_CAR.glass, hx, base + 1.3, hz + 8.55, false);
  // 頂樓無邊際露台與涼亭
  addBox(g, 30, 0.3, 14, wood, hx, base + 11.0, hz + 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 8), MAT_CAR.goldTrim);
    col.position.set(hx + sx * 13, base + 12.3, hz + sz * 5.4); g.add(col);
  }
  addBox(g, 29, 0.2, 12.5, new THREE.MeshStandardMaterial({ color: 0xe8c26a, metalness: 0.8, roughness: 0.25 }), hx, base + 13.9, hz + 1);
  // 無邊際海景泳池
  const pool = new THREE.Group(); pool.position.set(24, base, 20); g.add(pool);
  addBox(pool, 26, 0.5, 12, new THREE.MeshStandardMaterial({ color: 0x1b6b88, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9 }), 0, 0.25, 0);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(25.4, 11.4), new THREE.MeshPhysicalMaterial({ color: 0x1f8fb5, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.86, envMapIntensity: 2 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.52; pool.add(water);
  addBox(pool, 27, 0.25, 13, white, 0, 0.06, 0);
  // 泳池玻璃無邊際邊緣
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(26, 0.9), MAT.glass);
  edge.position.set(0, 0.5, 6.2); pool.add(edge);
  for (let i = -2; i <= 2; i++) {
    const bed = addBox(pool, 1.4, 0.35, 2.2, MAT_CAR.leather, i * 4.2, 0.45, -8.2);
    bed.rotation.y = 0;
  }
  // 直升機坪（發光金色 H）
  const heli = new THREE.Group(); heli.position.set(-42, base + 0.06, -26); g.add(heli);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.3, 0.4, 40), new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.9 }));
  heli.add(pad);
  const hc = makeCanvas(512, 512); const hg = hc.getContext('2d');
  hg.strokeStyle = '#e8c26a'; hg.lineWidth = 14; hg.beginPath(); hg.arc(256, 256, 210, 0, TAU); hg.stroke();
  hg.fillStyle = '#e8c26a'; hg.font = 'bold 300px sans-serif'; hg.textAlign = 'center'; hg.textBaseline = 'middle'; hg.fillText('H', 256, 268);
  const hm = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshBasicMaterial({ map: canvasTexture(hc), transparent: true }));
  hm.rotation.x = -Math.PI / 2; hm.position.y = 0.23; heli.add(hm);
  const heliLight = new THREE.PointLight(0xe8c26a, 6, 30, 2); heliLight.position.y = 1.5; heli.add(heliLight);
  // 紅柱金瓦牌樓
  const gate = new THREE.Group(); gate.position.set(0, base, 38); g.add(gate);
  const red = new THREE.MeshStandardMaterial({ color: 0x8f1d1d, roughness: 0.55 });
  for (const sx of [-1, 1]) {
    addBox(gate, 1.4, 8.2, 1.4, red, sx * 7.2, 4.1, 0);
    addBox(gate, 2.2, 0.6, 2.2, stone, sx * 7.2, 0.3, 0);
  }
  addBox(gate, 19, 1.0, 2.2, red, 0, 8.0, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(21, 0.5, 3.4), new THREE.MeshStandardMaterial({ color: 0xd9a520, metalness: 0.7, roughness: 0.3 }));
  roof.position.set(0, 8.9, 0); gate.add(roof);
  const roof2 = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 2.8), new THREE.MeshStandardMaterial({ color: 0xb8872f, metalness: 0.7, roughness: 0.3 }));
  roof2.position.set(0, 9.4, 0); gate.add(roof2);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: textPlaque('西貢海灣別墅', 'FLYLE 府邸 · SAI KUNG BAY VILLA') }));
  plaque.position.set(0, 6.9, 1.15); gate.add(plaque);
  const plaque2 = plaque.clone(); plaque2.rotation.y = Math.PI; plaque2.position.z = -1.15; gate.add(plaque2);
  for (const sx of [-1, 1]) {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    lantern.position.set(sx * 7.2, 7.2, 0.9); gate.add(lantern);
  }
  // 遊艇碼頭（泳池海景延伸）
  const marina = new THREE.Group(); marina.position.set(58, base, 8); g.add(marina);
  const mwater = new THREE.Mesh(new THREE.PlaneGeometry(34, 26), new THREE.MeshPhysicalMaterial({ color: 0x156a8a, roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.9, envMapIntensity: 1.5 }));
  mwater.rotation.x = -Math.PI / 2; mwater.position.y = 0.08; marina.add(mwater);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 13), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.3, metalness: 0.2 }));
  hull.position.set(0, 0.9, 0); marina.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.5, 4, 4), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.3 }));
  bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.65); bow.position.set(0, 0.9, 8.3); marina.add(bow);
  addBox(marina, 3.6, 1.4, 5, new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.4 }), 0, 2.2, -1);
  const yachtGlass = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 4.2), MAT.glass);
  yachtGlass.position.set(0, 2.6, -0.6); marina.add(yachtGlass);
  for (let i = 0; i < 6; i++) addBox(marina, 0.3, 0.3, 0.3, MAT.pole, 8 + i * 3.5, 0.3, 10.5);
  addBox(marina, 30, 0.16, 2.2, wood, 14, 0.18, 10.5);
  // 棕櫚樹
  for (const [px, pz] of [[-52, 30], [-50, -12], [8, -34], [46, -30], [52, 30]]) {
    const palm = new THREE.Group(); palm.position.set(px, base, pz); g.add(palm);
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.2, 6), MAT.trunk);
      seg.position.set(Math.sin(i * 0.18) * 0.5, 1.1 + i * 2.0, 0); seg.rotation.z = i * 0.05; palm.add(seg);
    }
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4.2, 4), MAT.leaf);
      leaf.position.set(0, 12.6, 0); leaf.rotation.z = Math.PI / 2.4; leaf.rotation.y = i * TAU / 7; palm.add(leaf);
    }
  }
  // 車道
  const drive = buildDriveway(); g.add(drive);
  // 車道綠化：修剪灌木、金花、草坪
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f6a2a, roughness: 0.9 });
  const flowerMats = [new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xe8b83a, roughness: 0.7 })];
  for (const side of [-1, 1]) for (let i = 8; i < 60; i += 6) {
    const a = drivewaySamples[i], b = drivewaySamples[i + 6];
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const hx2 = a.x + nx * 6.6 * side, hz2 = a.z + nz * 6.6 * side;
    const hedgeY = terrainHeight(hx2, hz2);
    const hedge = addBox(g, 1.3, 1.0, 3.0, hedgeMat, hx2, hedgeY + 0.5, hz2);
    hedge.rotation.y = Math.atan2(dx, dz);
    for (let k = 0; k < 3; k++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), flowerMats[(i + k) % 2]);
      fl.position.set(hx2 + (k - 1) * 0.38, hedgeY + 1.06, hz2 + (k % 2 ? 0.2 : -0.2)); g.add(fl);
    }
  }
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.95 });
  addBox(g, 20, 0.06, 12, lawnMat, -18, base + 0.03, 22, false);
  // 戶外沙發與金色陽傘
  addBox(g, 4.2, 0.55, 1.4, MAT_CAR.leather, 22, base + 0.55, 27);
  addBox(g, 4.2, 0.5, 0.3, MAT_CAR.leather, 22, base + 0.95, 27.55);
  addBox(g, 1.5, 0.35, 1.0, wood, 22, base + 0.42, 24.8);
  for (const [ux, uz] of [[16, 26], [30, 26]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.0, 8), MAT_CAR.goldTrim);
    pole.position.set(ux, base + 1.5, uz); g.add(pole);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.8 }));
    canopy.position.set(ux, base + 3.05, uz); g.add(canopy);
  }
  villaGroup = g;
  scene.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// 平板拖車
// ---------------------------------------------------------------------------
let towTruck = null;
function buildTowTruck() {
  const g = new THREE.Group();
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.6, 2.6), new THREE.MeshStandardMaterial({ color: 0x1b2a44, metalness: 0.6, roughness: 0.35 }));
  cab.position.set(0, 1.6, 4.2); g.add(cab);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.1), MAT_CAR.glass);
  glass.position.set(0, 2.2, 5.51); g.add(glass);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 9), new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.5, roughness: 0.6 }));
  bed.position.set(0, 1.0, -2.4); g.add(bed);
  for (const sx of [-1, 1]) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 4.2), new THREE.MeshStandardMaterial({ color: 0x4a4f56, metalness: 0.5, roughness: 0.6 }));
    ramp.position.set(sx * 0.72, 0.5, -8.2); ramp.rotation.x = -0.42; g.add(ramp);
    const wheel = makeWheel(0.5, 0.32, MAT.rim);
    wheel.position.set(sx * 1.2, 0.5, 3.6); g.add(wheel);
    const wheel2 = makeWheel(0.5, 0.32, MAT.rim); wheel2.position.set(sx * 1.2, 0.5, -1.2); g.add(wheel2);
    const wheel3 = makeWheel(0.5, 0.32, MAT.rim); wheel3.position.set(sx * 1.2, 0.5, -3.2); g.add(wheel3);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.18), MAT.lightO);
  bar.position.set(0, 2.95, 5.2); g.add(bar);
  for (let i = -1; i <= 1; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), MAT.lightO);
    lamp.position.set(i * 0.9, 3.15, 5.2); g.add(lamp);
  }
  g.userData = { lights: [] };
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
let towState = { active: false, phase: 0, timer: 0, target: null, carId: 'gold' };
function callTowTruck(carId) {
  if (towState.active) { toast('拖車已在路上，請稍候。', 'warn'); return; }
  towState = { active: true, phase: 0, timer: 0, target: new THREE.Vector3(), carId };
  if (!towTruck) { towTruck = buildTowTruck(); scene.add(towTruck); }
  const c = playerCar;
  const back = new THREE.Vector3(c.pos.x - Math.sin(c.yaw) * 16, 0, c.pos.z - Math.cos(c.yaw) * 16);
  towState.target.set(back.x, terrainHeight(back.x, back.z) + 0.05, back.z);
  towTruck.position.set(back.x - Math.sin(c.yaw) * 30, terrainHeight(back.x, back.z) + 0.05, back.z - Math.cos(c.yaw) * 30);
  towTruck.rotation.y = c.yaw;
  towTruck.visible = true;
  toast(`<b>🚛 平板拖車已出發</b><br>正運送「${CARS[carId].name}」沿當前道路駛近。`, 'good');
  speakHK('報告特首，平板拖車已出發，正沿道路駛近。');
  addSocialPost(`公司管理部已派出平板拖車，為 FLYLE 運送「${CARS[carId].name}」。`, '🚛');
  audio.horn();
}
function updateTowTruck(dt) {
  if (!towState.active || !towTruck) return;
  towState.timer += dt;
  const c = playerCar;
  if (towState.phase === 0) {
    const d = towTruck.position.distanceTo(towState.target);
    const dir = towState.target.clone().sub(towTruck.position);
    if (d > 1.5) {
      dir.y = 0; dir.normalize();
      towTruck.position.addScaledVector(dir, Math.min(d, 12 * dt));
      towTruck.rotation.y = Math.atan2(dir.x, dir.z);
      towTruck.position.y = terrainHeight(towTruck.position.x, towTruck.position.z) + 0.05;
    } else { towState.phase = 1; towState.timer = 0; }
  } else if (towState.phase === 1) {
    if (towState.timer > 2.4) {
      spawnPlayerCar(towState.carId, c.pos.x, c.pos.z, c.yaw);
      G.carId = towState.carId;
      toast(`<b>✨ 新座駕已卸載</b><br>${CARS[towState.carId].name} 已就位，鑰匙已交給 FLYLE。`, 'good');
      showSubtitle(`${CARS[towState.carId].name} · 平板拖車交付完成`, 3000);
      towState.phase = 2; towState.timer = 0;
      saveState();
    }
  } else if (towState.phase === 2) {
    if (towState.timer > 1.6) {
      towTruck.visible = false;
      towState.active = false;
    }
  }
}

// ---------------------------------------------------------------------------
// 機場場景
// ---------------------------------------------------------------------------
let airportGroup = null;
function makePlaneModel(scale = 1, livery = 0xf4f2ea) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: livery, roughness: 0.4, metalness: 0.3 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 26, 14), mat);
  fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.9, 14, 10), mat); nose.position.z = 13; g.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4, 12), mat); tailCone.rotation.x = -Math.PI / 2; tailCone.position.z = -15; g.add(tailCone);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 5.2), mat); wing.position.z = 1; g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 3), mat); tail.position.z = -13; g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 4), mat); fin.position.set(0, 2.4, -13.5); g.add(fin);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 26), new THREE.MeshStandardMaterial({ color: 0xe8c26a, metalness: 0.8, roughness: 0.2 }));
  stripe.position.set(1.9, 0.3, 0); g.add(stripe);
  for (const sx of [-1, 1]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 4, 10), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.3 }));
    eng.rotation.x = Math.PI / 2; eng.position.set(sx * 8, -0.6, 1.5); g.add(eng);
    const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), MAT.pole);
    gear.position.set(sx * 1.3, -2.4, 2); g.add(gear);
    const wheel = makeWheel(0.55, 0.3); wheel.position.set(sx * 1.3, -3.5, 2); g.add(wheel);
  }
  g.scale.setScalar(scale);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function buildAirportScene(ap) {
  if (airportGroup) { scene.remove(airportGroup); disposeObject(airportGroup); }
  airportFlatten = { x: 0, z: 0, r: 950, y: 2.5 };
  const g = new THREE.Group();
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.9 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8f9297, roughness: 0.95 });
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(60, 1200), asphalt);
  runway.rotation.x = -Math.PI / 2; runway.position.y = 2.55; runway.receiveShadow = true; g.add(runway);
  // 跑道中線
  for (let z = -560; z < 560; z += 28) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 14), MAT.lineW);
    dash.rotation.x = -Math.PI / 2; dash.position.set(0, 2.58, z); g.add(dash);
  }
  for (let z = -580; z <= 580; z += 60) {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0x66c8ff : 0xffe28a }));
      l.position.set(sx * 30, 2.8, z); g.add(l);
    }
  }
  // 進場燈與滑行道藍燈
  for (let z = -580; z <= 580; z += 18) {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 5, 4), new THREE.MeshBasicMaterial({ color: 0xfff1b8 }));
      l.position.set(sx * 31, 2.8, z); g.add(l);
    }
  }
  for (let z = -420; z <= 420; z += 24) {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 5, 4), new THREE.MeshBasicMaterial({ color: 0x3a9bff }));
      l.position.set(70 + sx * 21, 2.8, z); g.add(l);
    }
  }
  // 滑行道、停機坪
  const taxi = new THREE.Mesh(new THREE.PlaneGeometry(40, 900), asphalt);
  taxi.rotation.x = -Math.PI / 2; taxi.position.set(70, 2.55, 0); g.add(taxi);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), concrete);
  apron.rotation.x = -Math.PI / 2; apron.position.set(120, 2.56, 300); g.add(apron);
  // 航廈
  const terminal = new THREE.Group(); terminal.position.set(230, 2.6, 330); terminal.rotation.y = -Math.PI / 2; g.add(terminal);
  addBox(terminal, 160, 20, 60, new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.5, metalness: 0.2 }), 0, 10, 0);
  const tg = new THREE.Mesh(new THREE.PlaneGeometry(150, 14), MAT.glass);
  tg.position.set(0, 10, 30.2); terminal.add(tg);
  addBox(terminal, 170, 1.2, 70, new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.6, roughness: 0.3 }), 0, 20.5, 0);
  for (let i = -7; i <= 7; i++) addBox(terminal, 0.6, 20, 0.6, new THREE.MeshStandardMaterial({ color: 0x5a6268, metalness: 0.7, roughness: 0.3 }), i * 10, 10, 30.5, false);
  // 塔台
  const tower = new THREE.Group(); tower.position.set(40, 2.6, 420); g.add(tower);
  addBox(tower, 10, 38, 10, concrete, 0, 19, 0);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(7, 6, 5, 12), MAT.glass);
  cab.position.y = 40; tower.add(cab);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.6, 12), MAT_CAR.goldTrim);
  top.position.y = 43; tower.add(top);
  // 停機的客機與私人噴射機
  for (let i = 0; i < 3; i++) {
    const p = makePlaneModel(0.85, i === 2 ? 0xf6dd9c : 0xf4f2ea);
    p.position.set(80 + i * 60, 3.2, 250); p.rotation.y = Math.PI / 2 + (i - 1) * 0.08; g.add(p);
  }
  const jet = makePlaneModel(0.42, 0xf2f2ea);
  jet.position.set(30, 4.6, 300); jet.rotation.y = Math.PI / 2; g.add(jet);
  // 地勤車
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Group();
    addBox(t, 3, 1.4, 5, new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.6 }), 0, 1, 0);
    addBox(t, 1.6, 0.8, 1.4, MAT_CAR.glass, 0, 2, 0.6);
    t.position.set(40 + i * 22, 2.6, 350 + (i % 2) * 18); g.add(t);
  }
  for (const [gx, gz] of [[170, 365], [120, 385]]) {
    const t = new THREE.Group();
    addBox(t, 2.6, 2.4, 6, new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.5 }), 0, 1.4, 0);
    addBox(t, 1.5, 1.0, 1.4, MAT_CAR.glass, 0, 2.4, 2.0);
    t.position.set(gx, 2.6, gz); g.add(t);
  }
  // 機庫與遠處天際線
  for (const [hx, hz] of [[330, 170], [330, 470]]) {
    addBox(g, 90, 22, 60, new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.5, roughness: 0.5 }), hx, 13.6, hz);
    addBox(g, 92, 2, 62, new THREE.MeshStandardMaterial({ color: 0x7d8388, metalness: 0.6, roughness: 0.4 }), hx, 25, hz);
    for (let i = -2; i <= 2; i++) addBox(g, 12, 16, 0.4, new THREE.MeshStandardMaterial({ color: 0x2f3a42, metalness: 0.4, roughness: 0.2 }), hx + i * 16, 9, hz - 30.3, false);
  }
  const skyMat = new THREE.MeshStandardMaterial({ color: 0x9aa8b5, roughness: 0.7, metalness: 0.2 });
  for (let i = 0; i < 18; i++) {
    const h = 30 + (i * 37) % 90;
    addBox(g, 14 + (i % 4) * 6, h, 14 + (i % 3) * 5, skyMat, 520 + (i % 6) * 42, 2.6 + h / 2, 160 + Math.floor(i / 6) * 130 + (i % 2) * 30, false);
  }
  const goldJet = makePlaneModel(0.55, 0xe8c26a);
  goldJet.position.set(110, 4.8, 385); goldJet.rotation.y = Math.PI / 2; g.add(goldJet);
  // 跑道標示
  const signC = makeCanvas(1024, 256); const sg = signC.getContext('2d');
  sg.fillStyle = '#0c0f14'; sg.fillRect(0, 0, 1024, 256);
  sg.fillStyle = '#e8c26a'; sg.font = 'bold 120px sans-serif'; sg.textAlign = 'center';
  sg.fillText((ap ? ap[0] : 'HKG') + ' · FLYLE AIR', 512, 165);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(60, 15), new THREE.MeshBasicMaterial({ map: canvasTexture(signC) }));
  sign.position.set(198, 28, 330); sign.rotation.y = -Math.PI / 2; g.add(sign);
  airportGroup = g;
  scene.add(g);
  return g;
}

// ===========================================================================
// Part 4 · 地形網格、超跑物理、攝影機、輸入、HUD、小地圖、導航
// ===========================================================================
let terrainMesh = null;
let terrainCenter = { x: 1e9, z: 1e9 };
function buildTerrain(cx = 0, cz = 0) {
  const size = 2400;
  // Keep high detail on desktop while limiting vertex count on touch devices.
  // Finer terrain sampling reduces visible stair-stepping across Sai Kung's slopes and coast.
  const seg = G.touch ? (G.quality === 'ultra' ? 224 : 160) : (G.quality === 'ultra' ? 384 : 256);
  if (terrainMesh) {
    scene.remove(terrainMesh);
    terrainMesh.geometry.dispose();
    terrainMesh.material.dispose();
  }
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x55743f), cRock = new THREE.Color(0x7d7a6a), cSand = new THREE.Color(0xb9a87c), cUrban = new THREE.Color(0x777a74), cSea = new THREE.Color(0x183a45);
  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i), wz = cz + pos.getZ(i);
    const h = terrainHeight(wx, wz);
    pos.setY(i, h);
    let c;
    if (h < -3) c = cSea;
    else if (h < 0.6) c = cSand;
    else if (h > 38) c = cRock;
    else c = cGrass.clone().lerp(cUrban, smoothstep(6, 0.5, Math.hypot(wx, wz) / 130) * 0.65);
    c = c.clone().multiplyScalar(0.86 + hash2(wx * 0.13, wz * 0.13) * 0.26);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  terrainMesh = new THREE.Mesh(geo, mat);
  terrainMesh.position.set(cx, 0, cz);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);
  if (eastKowloonFbxRegion.isActive) terrainMesh.visible = false;
  terrainCenter = { x: cx, z: cz };
  ocean.position.x = cx; ocean.position.z = cz;
}
function maybeRebuildTerrain() {
  if (!playerCar) return;
  const focus = G.onFoot && walker ? walker.position : playerCar.pos;
  if (Math.hypot(focus.x - terrainCenter.x, focus.z - terrainCenter.z) > 520) {
    buildTerrain(focus.x, focus.z);
    ocean.position.x = focus.x; ocean.position.z = focus.z;
  }
}

// ---------------------------------------------------------------------------
// 玩家座駕
// ---------------------------------------------------------------------------
let playerCar = null;
let flyle = null, lion = null;
let walker = null, walkYaw = 0;
const staticColliders = [];
function spawnPlayerCar(id, x, z, yaw) {
  if (walker) { scene.remove(walker); disposeObject(walker); walker = null; }
  if (playerCar?.lion?.parent === scene) { scene.remove(playerCar.lion); disposeObject(playerCar.lion); }
  G.onFoot = false; G.vehicleMode = 'car';
  if (playerCar) { scene.remove(playerCar.group); disposeObject(playerCar.group); }
  const group = buildCarModel(id);
  const y = terrainHeight(x, z) + 0.02;
  group.position.set(x, y, z);
  group.rotation.order = 'YXZ';
  group.rotation.y = yaw;
  scene.add(group);
  flyle = buildFlyle();
  flyle.position.set(-0.44, 0.30, -0.02);
  group.userData.body.add(flyle);
  lion = buildLion();
  lion.position.set(0.44, 0.34, -0.02); lion.scale.setScalar(1.22);
  group.userData.body.add(lion);
  const hl = new THREE.SpotLight(0xfff3d0, 0, 70, 0.42, 0.5, 1.2);
  hl.position.set(0, 0.8, group.userData.L / 2);
  hl.target.position.set(0, 0, group.userData.L / 2 + 30);
  group.add(hl); group.add(hl.target);
  playerCar = {
    group, pos: group.position, yaw, speed: 0, steer: 0, drift: 0, slip: 0,
    wheels: group.userData.wheels, frontWheels: group.userData.frontWheels,
    sw: group.userData.steeringWheel, headlights: group.userData.headlights,
    taillights: group.userData.taillights, spot: hl, flyle, lion,
    pitch: 0, roll: 0, lastSkid: 0, lastSmoke: 0, nitro: 1, boost: 0,
    wheelSpin: 0, airborne: 0, id
  };
  G.carId = id;
  if (!staticColliders.some(c => c.id === 'villa')) {
    // 縮小別墅碰撞半徑，讓朝 -Z 的私家車道不會被虛擬碰撞圓封住。
    staticColliders.push({ id: 'villa', x: -18, z: 4, r: 15 });
    staticColliders.push({ id: 'pool', x: 24, z: 20, r: 14 });
    staticColliders.push({ id: 'heli', x: -42, z: -26, r: 9 });
  }
  return playerCar;
}

function buildWalkingAvatar() {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.62 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.42 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a87c, roughness: 0.75 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.62, 4, 8), suit); torso.position.y = 0.95; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), skin); head.position.y = 1.62; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 8, 0, TAU, 0, Math.PI * 0.55), dark); hair.position.y = 1.65; g.add(hair);
  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.035), dark); glasses.position.set(0, 1.64, 0.17); g.add(glasses);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.68, 8), dark); leg.position.set(sx * 0.13, 0.35, 0); g.add(leg);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.58, 8), suit); arm.position.set(sx * 0.34, 0.98, 0); arm.rotation.z = sx * -0.12; g.add(arm);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function syncWalkControls() {
  document.body.classList.toggle('on-foot', G.onFoot);
  const b = $('pedal-enter');
  if (b) { b.querySelector('b').textContent = G.onFoot ? '🚗' : 'F'; b.lastChild.textContent = G.onFoot ? '上車' : '下車'; }
  const gas = $('pedal-gas');
  if (gas) gas.lastChild.textContent = G.onFoot ? '行走' : '油門';
}
function toggleWalk() {
  if (!G.started || !playerCar) return;
  const c = playerCar;
  if (!G.onFoot) {
    if (Math.abs(c.speed) > 1.5) { toast('請先停車再下車。', 'warn'); return; }
    G.onFoot = true; G.vehicleMode = 'foot'; input.gas = input.brake = input.steer = 0;
    walkYaw = c.yaw; walker = buildWalkingAvatar();
    walker.position.set(c.pos.x + Math.sin(c.yaw) * 1.8, terrainHeight(c.pos.x + Math.sin(c.yaw) * 1.8, c.pos.z + Math.cos(c.yaw) * 1.8) + 0.04, c.pos.z + Math.cos(c.yaw) * 1.8);
    walker.rotation.y = walkYaw; scene.add(walker); c.flyle.visible = false;
    if (c.lion) { c.group.userData.body.remove(c.lion); scene.add(c.lion); c.lion.position.set(c.pos.x - Math.sin(c.yaw) * 1.5, c.pos.y + 0.02, c.pos.z - Math.cos(c.yaw) * 1.5); }
    showSubtitle('步行模式 · WASD 移動 · F 靠近座駕上車', 3200);
  } else {
    if (Math.hypot(walker.position.x - c.pos.x, walker.position.z - c.pos.z) > 5) { toast('走近超跑（5 米內）再按 F 上車。', 'warn'); return; }
    G.onFoot = false; G.vehicleMode = 'car';
    if (walker) { scene.remove(walker); disposeObject(walker); walker = null; }
    c.flyle.visible = true;
    if (c.lion) { scene.remove(c.lion); c.group.userData.body.add(c.lion); c.lion.position.set(0.44, 0.34, -0.02); c.lion.rotation.set(0, 0, 0); }
    c.yaw = walkYaw; c.group.rotation.y = c.yaw;
    showSubtitle('已返回駕駛座 · 油門已就緒', 1800);
  }
  syncWalkControls(); audio.ensure(); audio.click();
}
function updateWalker(dt) {
  if (!walker) return;
  readKeys();
  walkYaw += input.steer * 2.1 * dt;
  const fwd = (input.gas || keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (input.brake || keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
  const pace = keys['ShiftLeft'] || keys['ShiftRight'] ? 5 : 3.3;
  walker.position.x += Math.sin(walkYaw) * fwd * pace * dt;
  walker.position.z += Math.cos(walkYaw) * fwd * pace * dt;
  for (const col of staticColliders) {
    const dx = walker.position.x - col.x, dz = walker.position.z - col.z, d = Math.hypot(dx, dz);
    if (d < col.r + 0.32 && d > 0.001) { walker.position.x += dx / d * (col.r + 0.32 - d); walker.position.z += dz / d * (col.r + 0.32 - d); }
  }
  for (const ch of chunks.values()) for (const col of ch.colliders || []) {
    const dx = walker.position.x - col.x, dz = walker.position.z - col.z, d = Math.hypot(dx, dz);
    if (d < col.r + 0.32 && d > 0.001) { walker.position.x += dx / d * (col.r + 0.32 - d); walker.position.z += dz / d * (col.r + 0.32 - d); }
  }
  walker.position.y = terrainHeight(walker.position.x, walker.position.z) + 0.04;
  walker.rotation.y = walkYaw;
  if (playerCar?.lion && G.onFoot) {
    const tx = walker.position.x - Math.sin(walkYaw) * 1.8, tz = walker.position.z - Math.cos(walkYaw) * 1.8;
    playerCar.lion.position.lerp(new THREE.Vector3(tx, terrainHeight(tx, tz) + 0.05, tz), 1 - Math.exp(-3.5 * dt));
    playerCar.lion.rotation.y = walkYaw;
  }
  maybeRebuildTerrain();
}

// ---------------------------------------------------------------------------
// 特效：胎痕、白煙、回火
// ---------------------------------------------------------------------------
const skidMarks = [];
const smokePuffs = [];
const flames = [];
const skidGeo = new THREE.PlaneGeometry(0.28, 0.8);
const skidMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.55, depthWrite: false });
const smokeMat = new THREE.MeshBasicMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.35, depthWrite: false });
const smokeGeo = new THREE.SphereGeometry(0.35, 6, 5);
function addSkid(x, z, yaw) {
  const m = new THREE.Mesh(skidGeo, skidMat.clone());
  m.rotation.x = -Math.PI / 2; m.rotation.z = -yaw;
  m.position.set(x, terrainHeight(x, z) + 0.03, z);
  m.userData.life = 14;
  scene.add(m); skidMarks.push(m);
  if (skidMarks.length > 260) { const o = skidMarks.shift(); scene.remove(o); o.material.dispose(); }
}
function addSmoke(x, y, z) {
  const m = new THREE.Mesh(smokeGeo, smokeMat.clone());
  m.position.set(x, y, z); m.userData.life = 1.2; m.userData.vy = rand(0.4, 1.2);
  scene.add(m); smokePuffs.push(m);
  if (smokePuffs.length > 60) { const o = smokePuffs.shift(); scene.remove(o); o.material.dispose(); }
}
function updateBackfires(dt) {
  for (let i = skidMarks.length - 1; i >= 0; i--) {
    const m = skidMarks[i]; m.userData.life -= dt;
    m.material.opacity = Math.min(0.55, m.userData.life * 0.05);
    if (m.userData.life <= 0) { scene.remove(m); m.material.dispose(); skidMarks.splice(i, 1); }
  }
  for (let i = smokePuffs.length - 1; i >= 0; i--) {
    const m = smokePuffs[i]; m.userData.life -= dt;
    m.position.y += m.userData.vy * dt; m.scale.multiplyScalar(1 + dt * 1.6);
    m.material.opacity = Math.max(0, m.userData.life * 0.3);
    if (m.userData.life <= 0) { scene.remove(m); m.material.dispose(); smokePuffs.splice(i, 1); }
  }
  for (let i = flames.length - 1; i >= 0; i--) {
    const f = flames[i]; f.life -= dt;
    f.mesh.scale.multiplyScalar(1 + dt * 5); f.mesh.material.opacity = Math.max(0, f.life * 2);
    if (f.life <= 0) { scene.remove(f.mesh); disposeObject(f.mesh); flames.splice(i, 1); }
  }
}
function backfire() {
  if (!playerCar) return;
  const c = playerCar;
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.8, 6), new THREE.MeshBasicMaterial({ color: 0x66b8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = Math.PI / 2; g.add(m);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.4, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.rotation.x = Math.PI / 2; core.position.z = 0.2; g.add(core);
  g.position.set(c.pos.x - Math.sin(c.yaw) * 2.3, c.pos.y + 0.35, c.pos.z - Math.cos(c.yaw) * 2.3);
  g.rotation.y = c.yaw + Math.PI;
  scene.add(g);
  flames.push({ mesh: g, life: 0.35 });
}

// ---------------------------------------------------------------------------
// 輸入
// ---------------------------------------------------------------------------
const input = { gas: false, brake: false, steer: 0, turbo: false, hand: false, up: false, down: false, left: false, right: false };
const keys = {};
function setupInput() {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') { input.gas = true; dismissIntro(); }
    if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = true;
    if (e.code === 'Space') input.hand = true;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyC') cycleCamera();
    if (e.code === 'KeyH') audio.horn();
    if (e.code === 'KeyP') togglePhone();
    if (e.code === 'KeyF') toggleWalk();
    if (e.code === 'KeyR') resetToVilla();
    if (e.code === 'Escape') { if (G.cameraOpen) closeCamera(); else if (G.phoneOpen) togglePhone(false); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { input.turbo = true; if (playerCar && playerCar.speed > 8) { audio.turbo(); backfire(); playerCar.boost = 0.7; } }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') input.gas = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = false;
    if (e.code === 'Space') input.hand = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.turbo = false;
  });
  // 觸控搖桿
  const joy = $('joy'), knob = $('joy-knob');
  let joyId = null, joyC = null;
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault(); joyId = e.pointerId; joy.setPointerCapture(e.pointerId);
    const r = joy.getBoundingClientRect(); joyC = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId || !joyC) return;
    const dx = clamp((e.clientX - joyC.x) / 55, -1, 1);
    const dy = clamp((e.clientY - joyC.y) / 55, -1, 1);
    knob.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
    input.steer = Math.abs(dx) > 0.14 ? -dx : 0;
  });
  const endJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; input.steer = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
  // 踏板
  const bindPedal = (id, on, off) => {
    const el = $(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('on'); on(); });
    const up = () => { el.classList.remove('on'); off(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
  };
  bindPedal('pedal-gas', () => { dismissIntro(); input.gas = true; }, () => input.gas = false);
  bindPedal('pedal-brake', () => input.brake = true, () => input.brake = false);
  bindPedal('pedal-turbo', () => { input.turbo = true; if (playerCar && playerCar.speed > 8) { audio.turbo(); backfire(); playerCar.boost = 0.8; } }, () => input.turbo = false);
  bindPedal('pedal-hand', () => input.hand = true, () => input.hand = false);
  $('pedal-horn').addEventListener('pointerdown', (e) => { e.preventDefault(); audio.horn(); });
  $('pedal-cam').addEventListener('pointerdown', (e) => { e.preventDefault(); cycleCamera(); });
  $('pedal-enter').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleWalk(); });
  $('phone-btn').addEventListener('click', () => togglePhone());
  window.addEventListener('resize', onResize);
  if (G.touch) document.body.classList.add('touch');
}
function readKeys() {
  let s = 0;
  if (keys['KeyA'] || keys['ArrowLeft']) s = 1;
  if (keys['KeyD'] || keys['ArrowRight']) s = -1;
  if (s !== 0 || Math.abs(input.steer) < 0.01) input.steer = s;
}
function cycleCamera() {
  const modes = ['chase', 'cinema', 'sat'];
  G.camMode = modes[(modes.indexOf(G.camMode) + 1) % modes.length];
  toast(`🎥 攝影機：${G.camMode === 'chase' ? 'GTA 動態追尾' : G.camMode === 'cinema' ? '電影環繞' : '衛星俯視'}`, 'good');
  saveState();
}
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
}

// ---------------------------------------------------------------------------
// 車輛物理
// ---------------------------------------------------------------------------
let elapsed = 0, driftPostCooldown = 0;
function updatePlayerCar(dt) {
  if (!playerCar) return;
  elapsed += dt;
  readKeys();
  if (G.onFoot) { updateWalker(dt); audio.updateEngine(0, 0, 0); return; }
  const c = playerCar, def = CARS[c.id] || CARS.gold;
  // 油門／煞車／阻力
  let acc = 0;
  if (input.gas) acc += def.accel;
  if (input.brake) acc -= 30;
  if (input.turbo && c.speed > 4) { acc += 16; c.nitro = Math.max(0, c.nitro - dt * 0.22); }
  else c.nitro = Math.min(1, c.nitro + dt * 0.06);
  acc -= c.speed * 0.045 + Math.sign(c.speed) * 0.4;
  c.speed = clamp(c.speed + acc * dt, -9, def.speed * (input.turbo ? 1.18 : 1));
  if (!input.gas && !input.brake && Math.abs(c.speed) < 0.3) c.speed = 0;
  // 轉向
  c.steer = lerp(c.steer, input.steer, 1 - Math.exp(-9 * dt));
  const grip = input.hand ? 0.42 : 1;
  const steerRate = 1.55 / (1 + Math.abs(c.speed) * 0.028);
  c.yaw += c.steer * steerRate * clamp(Math.abs(c.speed) / 7, 0, 1) * Math.sign(c.speed || 1) * def.handling * (input.hand ? 1.55 : 1) * dt;
  c.drift = lerp(c.drift, input.hand ? c.steer * 0.65 * clamp(c.speed / 30, 0, 1) : 0, 1 - Math.exp(-3 * dt));
  // 位移
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  c.pos.x += (fx * c.speed - rx * c.drift * c.speed * 0.5) * dt;
  c.pos.z += (fz * c.speed - rz * c.drift * c.speed * 0.5) * dt;
  // 碰撞：建築與別墅
  for (const ch of chunks.values()) {
    if (!ch.colliders) continue;
    for (const col of ch.colliders) {
      const dx = c.pos.x - col.x, dz = c.pos.z - col.z;
      const d = Math.hypot(dx, dz);
      if (d < col.r + 1.4 && d > 0.001) {
        const push = col.r + 1.4 - d;
        c.pos.x += (dx / d) * push; c.pos.z += (dz / d) * push;
        c.speed *= 0.55;
        if (Math.abs(c.speed) > 8) { audio.skid(0.8); for (let i = 0; i < 3; i++) addSmoke(c.pos.x, c.pos.y + 0.6, c.pos.z); }
      }
    }
  }
  for (const col of staticColliders) {
    const dx = c.pos.x - col.x, dz = c.pos.z - col.z;
    const d = Math.hypot(dx, dz);
    if (d < col.r + 1.2 && d > 0.001) { c.pos.x += dx / d * (col.r + 1.2 - d); c.pos.z += dz / d * (col.r + 1.2 - d); c.speed *= 0.5; }
  }
  // 地形
  const gh = terrainHeight(c.pos.x, c.pos.z);
  c.pos.y = lerp(c.pos.y, gh + 0.02, 1 - Math.exp(-12 * dt));
  // 坡度姿態
  const ahead = terrainHeight(c.pos.x + fx * 2.4, c.pos.z + fz * 2.4);
  const behind = terrainHeight(c.pos.x - fx * 2.4, c.pos.z - fz * 2.4);
  const left = terrainHeight(c.pos.x - rx * 1.1, c.pos.z - rz * 1.1);
  const right = terrainHeight(c.pos.x + rx * 1.1, c.pos.z + rz * 1.1);
  const tp = Math.atan2(behind - ahead, 4.8);
  const tr = Math.atan2(right - left, 2.2);
  c.pitch = lerp(c.pitch, tp * 0.8 - acc * 0.0012, 1 - Math.exp(-6 * dt));
  c.roll = lerp(c.roll, tr * 0.6 + c.steer * c.speed * 0.0009, 1 - Math.exp(-6 * dt));
  c.group.rotation.set(c.pitch, c.yaw, c.roll, 'YXZ');
  // 車輪
  c.wheelSpin += c.speed * dt / 0.36;
  for (const w of c.wheels) w.rotation.x = c.wheelSpin;
  for (const w of c.frontWheels) w.rotation.y = c.steer * 0.5;
  c.sw.rotation.z = -c.steer * 1.4;
  // 甩尾特效
  c.slip = Math.abs(c.drift) * clamp(c.speed / 18, 0, 1) + (input.hand && Math.abs(c.speed) > 6 ? 0.45 : 0);
  driftPostCooldown -= dt;
  if (c.slip > 0.3 && c.speed > 12 && driftPostCooldown <= 0) { driftPostCooldown = 14; addSocialPost('FLYLE 超跑在街頭完成高速甩尾，現場粉絲手機同步刷屏。', '🏎️'); }
  audio.skid(c.slip);
  if (c.slip > 0.16) {
    c.lastSkid -= dt;
    if (c.lastSkid <= 0) {
      c.lastSkid = 0.05;
      for (const side of [-1, 1]) addSkid(c.pos.x - rx * 0.8 * side - fx * 1.3, c.pos.z - rz * 0.8 * side - fz * 1.3, c.yaw);
    }
    c.lastSmoke -= dt;
    if (c.lastSmoke <= 0) { c.lastSmoke = 0.09; addSmoke(c.pos.x - fx * 1.5 + rand(-0.5, 0.5), c.pos.y + 0.4, c.pos.z - fz * 1.5 + rand(-0.5, 0.5)); }
  }
  // 回火
  if (input.turbo && Math.random() < dt * 6) backfire();
  // 音效
  const rpm = clamp(Math.abs(c.speed) / def.speed * 0.8 + (input.gas ? 0.2 : 0), 0, 1);
  audio.updateEngine(Math.abs(c.speed), rpm, input.gas ? 1 : 0);
  // 頭燈
  const night = G.weather === 'night' || G.weather === 'storm';
  c.spot.intensity = night ? 80 : 0;
  for (const h of c.headlights) h.material = night ? MAT_CAR.head : MAT_CAR.head;
  for (const t of c.taillights) t.material = input.brake ? MAT_CAR.tail : MAT_CAR.tail;
  // 獅子呼吸與張望
  if (c.lion) {
    c.lion.position.y = 0.34 + Math.sin(elapsed * 2.2) * 0.014;
    c.lion.rotation.y = Math.sin(elapsed * 0.45) * 0.22;
    c.lion.rotation.z = Math.sin(elapsed * 1.3) * 0.02;
  }
  if (c.flyle) c.flyle.rotation.y = Math.sin(elapsed * 0.8) * 0.05;
  maybeRebuildTerrain();
}

// ---------------------------------------------------------------------------
// 攝影機
// ---------------------------------------------------------------------------
const camTarget = new THREE.Vector3();
let cinemaAngle = 0;
function updateCamera(dt) {
  if (!playerCar) return;
  const c = playerCar;
  const speed = Math.abs(c.speed);
  if (G.onFoot && walker) {
    const p = walker.position;
    const desired = new THREE.Vector3(p.x - Math.sin(walkYaw) * 5.5, p.y + 2.7, p.z - Math.cos(walkYaw) * 5.5);
    camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
    camera.lookAt(p.x + Math.sin(walkYaw) * 2.2, p.y + 1.0, p.z + Math.cos(walkYaw) * 2.2);
    camera.fov = 62; camera.updateProjectionMatrix();
    sun.position.set(p.x + skyUniforms.sunDir.value.x * 160, p.y + skyUniforms.sunDir.value.y * 160, p.z + skyUniforms.sunDir.value.z * 160);
    sun.target.position.set(p.x, p.y, p.z);
    return;
  }
  if (G.drone) {
    camera.position.lerp(new THREE.Vector3(c.pos.x + 30, c.pos.y + 150, c.pos.z + 90), 1 - Math.exp(-2 * dt));
    camera.lookAt(c.pos.x, c.pos.y, c.pos.z);
    camera.fov = 55; camera.updateProjectionMatrix();
    return;
  }
  if (G.camMode === 'sat') {
    const t = new THREE.Vector3(c.pos.x, c.pos.y + 95, c.pos.z + 1);
    camera.position.lerp(t, 1 - Math.exp(-3 * dt));
    camera.lookAt(c.pos.x, c.pos.y, c.pos.z);
    camera.fov = 55;
  } else if (G.camMode === 'cinema') {
    cinemaAngle += dt * 0.18;
    const r = 12 + Math.sin(elapsed * 0.2) * 3;
    const t = new THREE.Vector3(c.pos.x + Math.sin(cinemaAngle) * r, c.pos.y + 5.5 + Math.sin(elapsed * 0.3) * 1.5, c.pos.z + Math.cos(cinemaAngle) * r);
    camera.position.lerp(t, 1 - Math.exp(-3 * dt));
    camera.lookAt(c.pos.x, c.pos.y + 1.1, c.pos.z);
    camera.fov = 55;
  } else {
    const portrait = camera.aspect < 0.82;
    const dist = (portrait ? 10.8 : 7.8) + speed * 0.055;
    const height = (portrait ? 4.6 : 3.2) + speed * 0.012;
    const desired = new THREE.Vector3(c.pos.x - Math.sin(c.yaw) * dist, c.pos.y + height, c.pos.z - Math.cos(c.yaw) * dist);
    camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
    const look = new THREE.Vector3(c.pos.x + Math.sin(c.yaw) * 8, c.pos.y + 1.4, c.pos.z + Math.cos(c.yaw) * 8);
    camTarget.lerp(look, 1 - Math.exp(-9 * dt));
    camera.lookAt(camTarget);
    camera.fov = (portrait ? 64 : 58) + clamp(speed / 90, 0, 1) * 16;
    if (speed > 30) {
      camera.position.x += rand(-1, 1) * 0.015 * speed / 90;
      camera.position.y += rand(-1, 1) * 0.012 * speed / 90;
    }
  }
  camera.updateProjectionMatrix();
  sun.position.set(c.pos.x + skyUniforms.sunDir.value.x * 160, c.pos.y + skyUniforms.sunDir.value.y * 160, c.pos.z + skyUniforms.sunDir.value.z * 160);
  sun.target.position.set(c.pos.x, c.pos.y, c.pos.z);
}
function updateAudioListener() {
  if (!audio.ctx || !camera) return;
  const l = audio.ctx.listener;
  if (l.positionX) {
    l.positionX.value = camera.position.x; l.positionY.value = camera.position.y; l.positionZ.value = camera.position.z;
    l.forwardX.value = Math.sin(camera.rotation.y); l.forwardZ.value = Math.cos(camera.rotation.y);
  }
}

// ---------------------------------------------------------------------------
// GPS 導航光柱
// ---------------------------------------------------------------------------
let navPillar = null;
function setNavigation(ap) {
  clearNavigation();
  if (!ap) return;
  G.navTarget = ap;
  const w = proj.toWorld(ap[4], ap[5]);
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 7, 80, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xe8c26a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 40; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(8, 12, 32), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4; g.add(ring);
  g.position.set(w.x, terrainHeight(w.x, w.z), w.z);
  navPillar = g; scene.add(g);
  toast(`🧭 已設定導航：<b>${airportLabel(ap)}</b><br>跟隨金色光柱前往機場。`, 'good');
}
function clearNavigation() {
  if (navPillar) { scene.remove(navPillar); disposeObject(navPillar); navPillar = null; }
  G.navTarget = null;
}

// ---------------------------------------------------------------------------
// HUD / 小地圖
// ---------------------------------------------------------------------------
let hudTimer = 0, airportTimer = 0, placeCache = null;
function nearestRoadName(x, z, maxD = 45) {
  let best = null, bd = maxD;
  for (const ch of chunks.values()) {
    for (const s of ch.roads) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      const d = Math.hypot(mx - x, mz - z);
      if (d < bd) { bd = d; best = s; }
    }
  }
  return best;
}
function updateHUD(dt) {
  if (!playerCar) return;
  const c = playerCar, pos = G.onFoot && walker ? walker.position : playerCar.pos;
  const kmh = G.onFoot ? 0 : Math.abs(c.speed) * 3.6;
  $('speed-num').textContent = Math.round(kmh);
  $('gear').textContent = c.speed < -0.5 ? 'R' : kmh < 1 ? '1' : kmh < 30 ? '1' : kmh < 60 ? '2' : kmh < 100 ? '3' : kmh < 150 ? '4' : kmh < 210 ? '5' : '6';
  $('rpm-bar').style.width = clamp(kmh / (CARS[c.id] ? CARS[c.id].speed * 3.6 : 320) * 100, 3, 100) + '%';
  $('money').textContent = fmtMoney(G.money);
  $('stat-deter').textContent = G.deter; $('stat-fame').textContent = G.fame; $('stat-approve').textContent = G.approve;
  $('bar-deter').style.width = G.deter + '%'; $('bar-fame').style.width = G.fame + '%'; $('bar-approve').style.width = G.approve + '%';
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.4;
    const { lat, lon } = proj.toLatLon(pos.x, pos.z);
    $('gps-line').textContent = `${lat.toFixed(5)}°N ${lon.toFixed(5)}°E · 海拔 ${Math.round(terrainHeight(pos.x, pos.z))} m`;
    placeCache = locatePlace(lat, lon);
    let street = '未命名道路';
    const rs = nearestRoadName(pos.x, pos.z);
    if (rs) street = rs.name;
    if (Math.hypot(pos.x, pos.z) < 170) street = '西貢海灣別墅 · 私人海景車道';
    let district = placeCache.city;
    if (placeCache.co === 'HK') {
      let bd = 1e9, dn = '西貢';
      for (const d of HK_DISTRICTS) {
        const w = proj.toWorld(d.lat, d.lon);
        const dd = Math.hypot(w.x - pos.x, w.z - pos.z);
        if (dd < d.r && dd < bd) { bd = dd; dn = d.n; }
      }
      district = dn;
    }
    let districtLabel = `${placeCache.country} · ${district}`;
    if (G.atAirport) { street = `${G.atAirport[0]} ${G.atAirport[1]} · 機場禁區`; districtLabel = `${COUNTRY_NAMES[G.atAirport[3]] || G.atAirport[3]} · ${G.atAirport[2]}`; }
    const sn = $('street-name');
    if (sn.firstChild) sn.firstChild.textContent = street;
    $('district-name').textContent = districtLabel;
  }
  airportTimer -= dt;
  if (airportTimer <= 0) {
    airportTimer = 1.3;
    const { lat, lon } = proj.toLatLon(pos.x, pos.z);
    const near = nearestAirport(lat, lon);
    G.nearAirport = near.airport; G.nearAirportDist = near.dist;
    const distTxt = near.dist < 1000 ? `${Math.round(near.dist)} m` : `${(near.dist / 1000).toFixed(1)} km`;
    $('airport-dist').innerHTML = `距最近機場 <b>${near.airport[0]} · ${distTxt}</b>`;
    const hint = $('airport-hint');
    const grace = G.airportGrace && performance.now() < G.airportGrace;
    if (near.dist <= 1500 && !grace) {
      hint.classList.remove('hidden'); hint.classList.add('pulse');
      $('ah-title').textContent = `✈️ 已進入 ${airportLabel(near.airport)} 1.5 公里範圍`;
      $('ah-sub').textContent = `距離 ${Math.round(near.dist)} m · 全球航線任意選擇`;
    } else hint.classList.add('hidden');
    const mapAp = $('map-airport');
    if (mapAp) mapAp.textContent = `${near.airport[0]} · ${(near.dist / 1000).toFixed(1)} km`;
  }
  if (navPillar) {
    const s = 1 + Math.sin(elapsed * 2.4) * 0.12;
    navPillar.scale.set(s, 1, s);
  }
  drawMinimap();
  drawPhoneMap();
}
const mmCtx = $('minimap').getContext('2d');
function drawMinimap() {
  if (!playerCar) return;
  const W = 420, H = 420, scale = 0.31;
  const c = playerCar, pos = G.onFoot && walker ? walker.position : playerCar.pos, yaw = G.onFoot ? walkYaw : c.yaw;
  mmCtx.fillStyle = '#0b1214'; mmCtx.fillRect(0, 0, W, H);
  mmCtx.save(); mmCtx.translate(W / 2, H / 2);
  mmCtx.lineCap = 'round';
  for (const ch of chunks.values()) {
    for (const s of ch.roads) {
      const x1 = (s.ax - pos.x) * scale, z1 = (s.az - pos.z) * scale;
      const x2 = (s.bx - pos.x) * scale, z2 = (s.bz - pos.z) * scale;
      if (Math.abs(x1) > 240 || Math.abs(z1) > 240) continue;
      mmCtx.strokeStyle = s.major ? 'rgba(232,194,106,.55)' : 'rgba(150,170,180,.4)';
      mmCtx.lineWidth = Math.max(1.2, s.w * scale);
      mmCtx.beginPath(); mmCtx.moveTo(x1, z1); mmCtx.lineTo(x2, z2); mmCtx.stroke();
    }
  }
  for (const s of busStopsWorld) {
    const x = (s.x - pos.x) * scale, z = (s.z - pos.z) * scale;
    if (Math.abs(x) > 220 || Math.abs(z) > 220) continue;
    mmCtx.fillStyle = '#59a7ff'; mmCtx.beginPath(); mmCtx.arc(x, z, 2.4, 0, TAU); mmCtx.fill();
  }
  // 機場
  if (G.nearAirport) {
    const w = proj.toWorld(G.nearAirport[4], G.nearAirport[5]);
    let x = (w.x - pos.x) * scale, z = (w.z - pos.z) * scale;
    const d = Math.hypot(x, z);
    if (d > 190) { x *= 190 / d; z *= 190 / d; }
    mmCtx.fillStyle = '#fff3cf'; mmCtx.font = '18px sans-serif'; mmCtx.textAlign = 'center';
    mmCtx.fillText('✈', x, z + 6);
  }
  // 導航線
  if (G.navTarget) {
    const w = proj.toWorld(G.navTarget[4], G.navTarget[5]);
    let x = (w.x - pos.x) * scale, z = (w.z - pos.z) * scale;
    const d = Math.hypot(x, z);
    if (d > 190) { x *= 190 / d; z *= 190 / d; }
    mmCtx.strokeStyle = 'rgba(232,194,106,.7)'; mmCtx.setLineDash([6, 6]);
    mmCtx.beginPath(); mmCtx.moveTo(0, 0); mmCtx.lineTo(x, z); mmCtx.stroke(); mmCtx.setLineDash([]);
  }
  mmCtx.save(); mmCtx.rotate(yaw);
  mmCtx.fillStyle = '#e8c26a'; mmCtx.strokeStyle = '#fff'; mmCtx.lineWidth = 2;
  mmCtx.beginPath(); mmCtx.moveTo(0, -14); mmCtx.lineTo(-9, 9); mmCtx.lineTo(0, 4); mmCtx.lineTo(9, 9); mmCtx.closePath(); mmCtx.fill(); mmCtx.stroke();
  mmCtx.restore();
  mmCtx.restore();
}

// ===========================================================================
// Part 5 · 黃金手機、相機、相簿、商店、世界機場地圖、飛行
// ===========================================================================
let currentApp = null;
function showScreen(name) {
  document.querySelectorAll('.app-screen').forEach(s => s.classList.toggle('active', s.dataset.screen === name));
  $('phone-home').classList.toggle('dim', !!name);
  currentApp = name;
}
function togglePhone(force) {
  if (G.cameraOpen) return;
  const open = force === undefined ? !G.phoneOpen : force;
  if (open && G.flight) return;
  G.phoneOpen = open;
  $('phone').classList.toggle('open', open);
  audio.ensure(); audio.click();
  if (open) {
    const intro = $('intro'); if (intro) intro.classList.remove('show');
    showScreen(null);
    renderHomeApps(); renderAlbum(); renderHoldings(); renderFleet(); renderStore(); renderMarkets(); renderPrivileges(); renderBusList();
    updateClock();
  } else input.gas = false;
}
function openApp(name) {
  audio.click();
  if (name === 'camera') { openCamera(); return; }
  showScreen(name);
  if (name === 'album') renderAlbum();
  if (name === 'company') { renderHoldings(); renderFleet(); }
  if (name === 'store') renderStore();
  if (name === 'markets') renderMarkets();
  if (name === 'maps') { renderMaps(); drawPhoneMap(); }
  if (name === 'privileges') renderPrivileges();
  if (name === 'radio') renderRadio();
  if (name === 'escort') { /* 靜態 */ }
  if (name === 'drone') { $('drone-toggle').textContent = G.drone ? '收回無人機' : '釋放無人機'; }
  if (name === 'flylegram') renderFlylegram();
  if (name === 'ctos') syncCTOS();
}
function bindPhoneUI() {
  document.querySelectorAll('[data-app]').forEach(el => {
    el.addEventListener('click', () => { audio.ensure(); openApp(el.dataset.app); });
  });
  document.querySelectorAll('[data-back]').forEach(el => el.addEventListener('click', () => { audio.click(); showScreen(null); }));
  $('phone').addEventListener('click', (e) => { if (e.target === $('phone')) togglePhone(false); });
  // 設定
  document.querySelectorAll('#seg-quality button').forEach(b => b.addEventListener('click', () => {
    G.quality = b.dataset.q;
    document.querySelectorAll('#seg-quality button').forEach(x => x.classList.toggle('on', x === b));
    applyQuality(); saveState(); toast(`畫質：${G.quality === 'ultra' ? 'GTA 極致光影' : '手機流暢模式'}`, 'good');
  }));
  $('sw-bloom').addEventListener('click', () => { G.bloom = !G.bloom; $('sw-bloom').classList.toggle('on', G.bloom); applyQuality(); saveState(); });
  $('sw-shadow').addEventListener('click', () => { G.shadows = !G.shadows; $('sw-shadow').classList.toggle('on', G.shadows); applyQuality(); saveState(); });
  $('sw-audio').addEventListener('click', () => { G.audioOn = !G.audioOn; $('sw-audio').classList.toggle('on', G.audioOn); audio.enabled = G.audioOn; if (G.audioOn) audio.ensure(); saveState(); });
  $('sw-touch').addEventListener('click', () => { G.touch = !G.touch; $('sw-touch').classList.toggle('on', G.touch); document.body.classList.toggle('touch', G.touch); saveState(); });
  document.querySelectorAll('#seg-cam button').forEach(b => b.addEventListener('click', () => {
    G.camMode = b.dataset.c; document.querySelectorAll('#seg-cam button').forEach(x => x.classList.toggle('on', x === b));
    if (G.camMode !== 'chase') toast(`🎥 攝影機：${G.camMode === 'cinema' ? '電影環繞' : '衛星俯視'}`, 'good');
    saveState();
  }));
  document.querySelectorAll('#weather-grid button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#weather-grid button').forEach(x => x.classList.toggle('on', x === b));
    setWeather(b.dataset.w); audio.click();
  }));
  // 相機 App
  $('open-camera').addEventListener('click', openCamera);
  $('cam-close').addEventListener('click', closeCamera);
  $('cam-switch').addEventListener('click', () => { camUI.mode = camUI.mode === 'selfie' ? 'landmark' : 'selfie'; $('cam-mode-label').textContent = camUI.mode === 'selfie' ? 'FLYLE 與副駕獅子自拍' : '城市地標街拍'; $('cam-switch').textContent = camUI.mode === 'selfie' ? '🤳' : '🏙️'; });
  document.querySelectorAll('#filter-row button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#filter-row button').forEach(x => x.classList.toggle('on', x === b));
    camUI.filter = b.dataset.f; applyFilter();
  }));
  $('zoom').addEventListener('input', (e) => { camUI.zoom = parseFloat(e.target.value); $('zoom-val').textContent = camUI.zoom.toFixed(1) + '×'; });
  $('shutter').addEventListener('click', takePhoto);
  // 相簿
  $('album-close').addEventListener('click', () => $('album-viewer').classList.remove('open'));
  $('album-download').addEventListener('click', () => { if (albumIndex >= 0 && G.photos[albumIndex]) { const a = document.createElement('a'); a.href = G.photos[albumIndex].data; a.download = `FLYLE_${Date.now()}.jpg`; a.click(); } });
  $('album-delete').addEventListener('click', () => { if (albumIndex >= 0) { G.photos.splice(albumIndex, 1); albumIndex = -1; $('album-viewer').classList.remove('open'); renderAlbum(); saveState(); toast('🗑️ 相片已刪除'); } });
  // 特權
  $('launch-strike').addEventListener('click', launchStrike);
  document.querySelectorAll('#country-grid button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#country-grid button').forEach(x => x.classList.toggle('on', x === b));
    strikeCountry = b.dataset.co;
  }));
  document.querySelectorAll('#op-list .op').forEach(o => o.addEventListener('click', () => {
    document.querySelectorAll('#op-list .op').forEach(x => x.classList.toggle('on', x === o));
    strikeOp = o.dataset.op;
  }));
  $('clear-road').addEventListener('click', clearRoadAhead);
  $('escort-btn').addEventListener('click', summonPoliceEscort);
  $('fan-tour').addEventListener('click', fanTour);
  // 地圖 App
  $('nav-airport').addEventListener('click', () => { if (G.nearAirport) { setNavigation(G.nearAirport); togglePhone(false); } });
  $('map-transit').addEventListener('click', openWorldMap);
  $('ah-btn').addEventListener('click', openWorldMap);
  $('ah-title').addEventListener('click', openWorldMap);
  // 保鑣、電台、無人機
  $('summon-escort').addEventListener('click', () => { summonEscort(); togglePhone(false); });
  document.querySelectorAll('#radio-channels button').forEach(b => b.addEventListener('click', () => setRadioChannel(b.dataset.ch)));
  $('drone-toggle').addEventListener('click', () => { G.drone = !G.drone; $('drone-toggle').textContent = G.drone ? '收回無人機' : '釋放無人機'; togglePhone(false); toast(G.drone ? '🚁 無人機已釋放 · 上帝視角俯瞰 1:1 城市' : '🚁 無人機已收回', 'good'); });
  $('ctos-green').addEventListener('click', () => activateCTOS('green'));
  $('ctos-bus').addEventListener('click', () => activateCTOS('bus'));
  $('ctos-blackout').addEventListener('click', () => activateCTOS('blackout'));
  // 世界地圖
  $('wm-close').addEventListener('click', closeWorldMap);
  $('wm-cancel').addEventListener('click', () => { selectedAirport = null; $('wm-info').classList.remove('show'); drawWorldMap(); });
  $('wm-fly').addEventListener('click', () => { if (selectedAirport) startFlight(selectedAirport); });
  $('wm-in').addEventListener('click', () => { wm.zoom = clamp(wm.zoom * 1.3, 0.8, 8); drawWorldMap(); });
  $('wm-out').addEventListener('click', () => { wm.zoom = clamp(wm.zoom / 1.3, 0.8, 8); drawWorldMap(); });
  $('wm-reset').addEventListener('click', () => { centerWorldMap(); drawWorldMap(); });
  bindWorldMap();
  // 世界地圖尺寸
  const ro = new ResizeObserver(() => { resizeWorldMap(); drawWorldMap(); });
  ro.observe($('world-map'));
  bindPhoneMapPan();
  setInterval(() => { if (currentApp === 'ctos') syncCTOS(); }, 1000);
}

// ---------------------------------------------------------------------------
// 公司管理
// ---------------------------------------------------------------------------
const HOLDINGS = [
  { n: '長江實業集團', e: 'CK Asset Holdings', p: 38.5e8, chg: '+2.4%' },
  { n: '和記黃埔港口', e: 'Hutchison Ports', p: 52e8, chg: '+1.1%' },
  { n: '香港電燈公司', e: 'HK Electric', p: 27e8, chg: '+0.6%' },
  { n: '屈臣氏集團', e: 'A.S. Watson Group', p: 44e8, chg: '+3.2%' },
  { n: '倫敦金絲雀碼頭', e: 'Canary Wharf', p: 96e8, chg: '+4.8%' },
  { n: '加拿大能源資產', e: 'Husky Energy', p: 61e8, chg: '-0.8%' },
  { n: '以色列海水淡化', e: 'IDE Technologies', p: 19e8, chg: '+2.0%' },
  { n: '全球港口聯盟', e: 'Global Ports', p: 73e8, chg: '+1.6%' }
];
function renderHoldings() {
  const el = $('holdings');
  if (!el) return;
  el.innerHTML = '';
  for (const h of HOLDINGS) {
    const d = document.createElement('div');
    d.className = 'holding';
    d.innerHTML = `<div class="hv"><b>${h.n}</b><small>${h.e} · 回報 ${h.chg}</small></div><button class="buy">收購</button>`;
    d.querySelector('.buy').addEventListener('click', () => {
      if (G.money < h.p) { toast('⚠️ 黑卡額度不足', 'warn'); return; }
      G.money -= h.p; G.deter = clamp(G.deter + 1, 0, 100); G.stats.deals++;
      toast(`<b>🏢 收購完成</b><br>${h.n} 已併入李氏集團。`, 'good');
      addSocialPost(`李氏集團完成收購「${h.n}」，財閥版圖再擴張。`, '🏢'); speakHK(`秘書報告，${h.n} 已完成收購。`);
      updateHUD(0); renderHoldings(); saveState(); audio.click();
    });
    el.appendChild(d);
  }
}
function renderFleet() {
  const el = $('fleet');
  if (!el) return;
  el.innerHTML = '';
  for (const [id, c] of Object.entries(CARS)) {
    const d = document.createElement('div');
    d.className = 'car-card';
    const color = id === 'gold' ? '#d9a520' : id === 'phantom' ? '#111' : id === 'hyper' ? '#0a3546' : '#2b3329';
    d.innerHTML = `<div class="car-thumb" style="background:#141416"><i style="background:${color}"></i></div><div class="car-info"><b>${c.name}</b><small>${c.sub}</small></div><button class="btn">${G.carId === id ? '目前座駕' : '呼叫拖車'}</button>`;
    d.querySelector('button').addEventListener('click', () => { callTowTruck(id); togglePhone(false); });
    el.appendChild(d);
  }
}

// ---------------------------------------------------------------------------
// 特權與打擊
// ---------------------------------------------------------------------------
const COUNTRIES = [
  ['US', '🇺🇸 美國'], ['CN', '🇨🇳 中國'], ['GB', '🇬🇧 英國'], ['JP', '🇯🇵 日本'],
  ['RU', '🇷🇺 俄羅斯'], ['FR', '🇫🇷 法國'], ['DE', '🇩🇪 德國'], ['AE', '🇦🇪 阿聯酋'], ['SG', '🇸🇬 新加坡']
];
let strikeCountry = 'US', strikeOp = 'orbital', strikeCooldown = 0, strikeFX = null;
function renderPrivileges() {
  const el = $('country-grid');
  if (!el) return;
  el.innerHTML = '';
  for (const [co, name] of COUNTRIES) {
    const b = document.createElement('button');
    b.dataset.co = co; b.innerHTML = `<b>${name.split(' ')[0]}</b>${name.split(' ').slice(1).join(' ')}`;
    b.classList.toggle('on', co === strikeCountry);
    b.addEventListener('click', () => { strikeCountry = co; renderPrivileges(); audio.click(); });
    el.appendChild(b);
  }
  $('pv-deter').textContent = G.deter; $('pv-fame').textContent = G.fame; $('pv-approve').textContent = G.approve;
  $('pv-bar-deter').style.width = G.deter + '%'; $('pv-bar-fame').style.width = G.fame + '%'; $('pv-bar-approve').style.width = G.approve + '%';
  $('pv-money').textContent = fmtMoney(G.money).replace('HK$ ', '');
  $('pv-bar-money').style.width = clamp(G.money / 1e12 * 100, 5, 100) + '%';
  const log = $('priv-log');
  if (log) log.innerHTML = `已執行 <b>${G.stats.strikes}</b> 次全球打擊 · 收購 <b>${G.stats.deals}</b> 家企業<br>最後指令：<b>${strikeOp.toUpperCase()}</b> · 目標 <b>${strikeCountry}</b><br>全球威懾指數 <b>${G.deter}</b> / 100`;
}
function launchStrike() {
  if (strikeCooldown > 0) { toast('⏳ 全球打擊系統冷卻中', 'warn'); return; }
  strikeCooldown = 12;
  G.stats.strikes++;
  G.deter = clamp(G.deter + 3, 0, 100); G.fame = clamp(G.fame + 1, 0, 100); G.approve = clamp(G.approve - 1, 0, 100);
  const shockMarket = ({ US: 'NASDAQ', JP: 'Nikkei', GB: 'FTSE', FR: 'FTSE', DE: 'FTSE', CN: 'HSI', SG: 'HSI' })[strikeCountry];
  const affected = shockMarket && MARKETS.find(m => m.e.includes(shockMarket));
  if (affected) { affected.p *= 0.92; affected.d -= 8; if (currentApp === 'markets') renderMarkets(); }
  audio.alarm();
  const names = { orbital: '🛰️ 衛星軌道雷射', carrier: '🚢 航母艦隊封鎖', sof: '🎖️ 特種部隊接管', hostile: '💼 惡意收購制裁' };
  const c = playerCar;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const tx = c.pos.x + fx * 70 + rand(-20, 20), tz = c.pos.z + fz * 70 + rand(-20, 20);
  buildStrikeFX(tx, tz, strikeOp);
  $('strike-flash').style.setProperty('--sx', '50%'); $('strike-flash').style.setProperty('--sy', '45%');
  $('strike-flash').style.opacity = '0.9';
  setTimeout(() => $('strike-flash').style.opacity = '0', 450);
  toast(`<b>${names[strikeOp]}</b><br>目標：${strikeCountry} · 全球直播畫面已鎖定。`, 'warn');
  addSocialPost(`全球突發：${names[strikeOp]}事件引爆熱議，目標代碼 ${strikeCountry}。`, '🛰️');
  speakHK('報告特首，衛星軌道武器已鎖定目標，隨時可以發射！');
  showSubtitle(`${names[strikeOp]} · ${strikeCountry} · 任務完成`, 4200);
  renderPrivileges(); updateHUD(0); saveState();
  togglePhone(false);
}
function buildStrikeFX(x, z, op) {
  if (strikeFX) { scene.remove(strikeFX); disposeObject(strikeFX); }
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  if (op === 'orbital') {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 3.2, 260, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.y = 130; g.add(beam);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.2, 260, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.position.y = 130; g.add(core);
  } else if (op === 'carrier') {
    const ship = new THREE.Mesh(new THREE.BoxGeometry(18, 3, 60), new THREE.MeshStandardMaterial({ color: 0x3a4048, metalness: 0.7, roughness: 0.4 }));
    ship.position.set(x, y + 30, z); g.add(ship);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(20, 0.6, 62), new THREE.MeshStandardMaterial({ color: 0x22262b }));
    deck.position.set(x, y + 31.6, z); g.add(deck);
    for (let i = 0; i < 4; i++) {
      const jet = makePlaneModel(0.22, 0x9aa0a6);
      jet.position.set(x - 5 + i * 3, y + 32.4, z - 12 + i * 6); jet.rotation.y = 0.3; g.add(jet);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(30, 40, 48), new THREE.MeshBasicMaterial({ color: 0x59a7ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.5, z); g.add(ring);
  } else if (op === 'sof') {
    for (let i = 0; i < 6; i++) {
      const heli = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(1, 3, 4, 8), new THREE.MeshStandardMaterial({ color: 0x1a1d1f, metalness: 0.5, roughness: 0.5 }));
      body.rotation.x = Math.PI / 2; heli.add(body);
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.1, 0.4), MAT_CAR.black); rotor.position.y = 1.2; heli.add(rotor);
      heli.position.set(x + rand(-14, 14), y + 25 + i * 3, z + rand(-14, 14)); g.add(heli);
    }
  } else {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshStandardMaterial({ color: 0xd9a520, metalness: 0.9, roughness: 0.2 }));
    cube.position.set(x, y + 20, z); g.add(cube);
    for (let i = 0; i < 12; i++) {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 12), MAT_CAR.goldTrim);
      coin.position.set(x + rand(-10, 10), y + 6 + rand(0, 30), z + rand(-10, 10)); g.add(coin);
    }
  }
  // 衝擊波
  const wave = new THREE.Mesh(new THREE.RingGeometry(1, 3, 48), new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  wave.rotation.x = -Math.PI / 2; wave.position.set(x, y + 0.6, z); g.add(wave);
  g.userData.wave = wave;
  strikeFX = g; scene.add(g);
}
function updateStrikeFX(dt) {
  if (strikeCooldown > 0) strikeCooldown -= dt;
  if (!strikeFX) return;
  const w = strikeFX.userData.wave;
  if (w) {
    w.scale.multiplyScalar(1 + dt * 3.2);
    w.material.opacity -= dt * 0.5;
    if (w.material.opacity <= 0) { scene.remove(strikeFX); disposeObject(strikeFX); strikeFX = null; }
  }
}
function clearRoadAhead() {
  let n = 0;
  for (let i = traffic.length - 1; i >= 0; i--) {
    const v = traffic[i];
    if (Math.hypot(v.model.position.x - playerCar.pos.x, v.model.position.z - playerCar.pos.z) < 260) {
      scene.remove(v.model); disposeObject(v.model); traffic.splice(i, 1); n++;
    }
  }
  toast(`<b>🚔 前方道路已清空</b><br>${n} 輛車輛已由警隊引導駛離。`, 'good');
  G.approve = clamp(G.approve + 1, 0, 100); audio.alarm(); updateHUD(0);
}
function summonPoliceEscort() {
  for (let i = 0; i < 2; i++) {
    const g = buildCarModel('phantom');
    g.scale.setScalar(0.9);
    scene.add(g);
    escorts.push({ model: g, side: i === 0 ? -1 : 1, life: 20, police: true });
  }
  toast('<b>🏍️ 警隊開路護航</b><br>兩輛警用重型機車已就位，紅藍警示燈全程開道。', 'good');
  G.approve = clamp(G.approve + 1, 0, 100); audio.alarm();
  togglePhone(false);
}
function fanTour() {
  G.fame = clamp(G.fame + 4, 0, 100); G.approve = clamp(G.approve + 2, 0, 100); G.stats.fans++;
  toast('<b>🎤 全城粉絲狂熱巡演</b><br>西貢、中環、尖沙咀街頭已被應援燈海淹沒。', 'good');
  addSocialPost('FLYLE 香港巡演點亮西貢、中環與尖沙咀，粉絲應援照刷屏。', '🎤');
  showSubtitle('FLYLE！FLYLE！全球巨星巡演 · 香港站', 5000);
  audio.setRadio('anthem'); G.radioCh = 'anthem'; saveState();
  updateHUD(0);
}

// ---------------------------------------------------------------------------
// 保鑣車隊
// ---------------------------------------------------------------------------
const escorts = [];
function summonEscort() {
  if (G.escort) { toast('🛡️ 保鑣車隊已在護航', 'warn'); return; }
  G.escort = true;
  for (let i = 0; i < 2; i++) {
    const g = buildCarModel('armored');
    scene.add(g);
    escorts.push({ model: g, side: i === 0 ? -1 : 1, life: 999, police: false });
  }
  toast('<b>🛡️ 私人保鑣車隊已出動</b><br>2 輛黑色防彈越野車將維持左右編隊。', 'good');
}
function updateEscorts(dt) {
  if (!playerCar) return;
  const c = playerCar;
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  for (let i = escorts.length - 1; i >= 0; i--) {
    const e = escorts[i];
    const back = e.police ? 6 : 8;
    const tx = c.pos.x - Math.sin(c.yaw) * back + rx * e.side * 4.2;
    const tz = c.pos.z - Math.cos(c.yaw) * back + rz * e.side * 4.2;
    e.model.position.lerp(new THREE.Vector3(tx, terrainHeight(tx, tz) + 0.05, tz), 1 - Math.exp(-4 * dt));
    e.model.rotation.y = c.yaw;
    e.life -= dt;
    if (e.life <= 0) { scene.remove(e.model); disposeObject(e.model); escorts.splice(i, 1); }
  }
}

// ---------------------------------------------------------------------------
// 電台 / 金融 / 無人機
// ---------------------------------------------------------------------------
function setRadioChannel(ch) {
  G.radioCh = ch; G.radio = ch;
  audio.ensure(); audio.setRadio(ch);
  document.querySelectorAll('#radio-channels button').forEach(b => b.classList.toggle('on', b.dataset.ch === ch));
  $('radio-icon').textContent = ch === 'off' ? '⏹' : ch === 'jazz' ? '🎷' : ch === 'anthem' ? '🌍' : '🌆';
  $('radio-now').textContent = ch === 'off' ? '已關閉' : ch === 'jazz' ? 'VIP 爵士 · 半山夜色' : ch === 'anthem' ? '世界巡演主題曲 · FLYLE' : 'Synthwave · 維港霓虹';
  saveState();
}
function renderRadio() { setRadioChannel(G.radioCh || 'off'); }
const MARKETS = [
  { n: '恒生指數', e: 'HSI · 香港', p: 19850, d: 0 },
  { n: '納斯達克', e: 'NASDAQ · 紐約', p: 18240, d: 0 },
  { n: '日經 225', e: 'Nikkei · 東京', p: 39120, d: 0 },
  { n: '富時 100', e: 'FTSE · 倫敦', p: 7680, d: 0 },
  { n: '黃金現貨', e: 'XAU/USD', p: 2385, d: 0 },
  { n: '比特幣', e: 'BTC/USD', p: 68200, d: 0 }
];
let marketTimer = 0;
function renderMarkets() {
  const el = $('market-list');
  if (!el) return;
  el.innerHTML = '';
  for (const m of MARKETS) {
    const d = document.createElement('div');
    d.className = 'index-row';
    const up = m.d >= 0;
    d.innerHTML = `<div class="nm">${m.n}<small>${m.e}</small></div><div class="pv">${m.p.toLocaleString('en-US', { maximumFractionDigits: 2 })}<small class="${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(m.d).toFixed(2)}%</small></div><div class="trade"><button class="buy">買入</button><button class="sell">賣出</button></div>`;
    d.querySelector('.buy').addEventListener('click', () => {
      const cost = G.money * 0.05;
      G.money -= cost; m.d += 0.4; toast(`📈 已買入 <b>${m.n}</b> · HK$ ${fmtMoney(cost).replace('HK$ ', '')}`, 'good');
      renderMarkets(); updateHUD(0); saveState(); audio.click();
    });
    d.querySelector('.sell').addEventListener('click', () => {
      const gain = G.money * 0.03;
      G.money += gain; toast(`📉 已賣出 <b>${m.n}</b> · 套現 HK$ ${fmtMoney(gain).replace('HK$ ', '')}`, 'good');
      renderMarkets(); updateHUD(0); saveState(); audio.click();
    });
    el.appendChild(d);
  }
  const mm = $('markets-money');
  if (mm) mm.textContent = fmtMoney(G.money);
}
function updateMarkets(dt) {
  if (!G.started) return;
  marketTimer -= dt;
  if (marketTimer > 0) return;
  marketTimer = 1.1;
  for (const m of MARKETS) {
    const chg = rand(-0.35, 0.35);
    m.p *= 1 + chg / 100; m.d = lerp(m.d, chg, 0.4);
  }
  if (currentApp === 'markets') renderMarkets();
}

// ---------------------------------------------------------------------------
// 相機
// ---------------------------------------------------------------------------
const camUI = { mode: 'selfie', filter: 'none', zoom: 1 };
let albumIndex = -1;
function applyFilter() {
  const f = { none: '', blackgold: 'sepia(.35) contrast(1.12) brightness(.95) saturate(1.25)', cyber: 'hue-rotate(190deg) saturate(1.7) contrast(1.15)', retro: 'sepia(.55) contrast(.95) brightness(1.05) saturate(.85)' }[camUI.filter] || '';
  canvas.style.filter = f;
  $('cam-filter-label').textContent = { none: '原色', blackgold: '黑金奢華', cyber: '賽博霓虹', retro: '復古膠片' }[camUI.filter];
}
function openCamera() {
  togglePhone(false);
  G.cameraOpen = true; camUI.mode = 'selfie'; camUI.zoom = 1; camUI.filter = 'none';
  $('camera-ui').classList.add('open'); document.body.classList.add('camera-mode');
  $('cam-mode-label').textContent = 'FLYLE 與副駕獅子自拍';
  $('cam-switch').textContent = '🤳';
  $('zoom').value = 1; $('zoom-val').textContent = '1.0×';
  document.querySelectorAll('#filter-row button').forEach(b => b.classList.toggle('on', b.dataset.f === 'none'));
  applyFilter();
  $('photo-hint').classList.remove('show');
  audio.ensure(); audio.click();
  showSubtitle('📷 對準 FLYLE 與獅子，按下白色快門', 2600);
  if (playerCar) updatePhotoCamera(1);
}
function closeCamera() {
  G.cameraOpen = false;
  $('camera-ui').classList.remove('open'); document.body.classList.remove('camera-mode');
  canvas.style.filter = '';
  audio.click();
}
function takePhoto() {
  audio.shutter();
  $('flash').classList.add('on');
  setTimeout(() => $('flash').classList.remove('on'), 90);
  if (G.cameraOpen) updatePhotoCamera(1);
  renderFrame();
  try {
    const src = renderer.domElement;
    const scale = Math.min(1, 1280 / src.width);
    const cw = Math.round(src.width * scale), chh = Math.round(src.height * scale);
    const off = document.createElement('canvas'); off.width = cw; off.height = chh;
    const octx = off.getContext('2d');
    const f = canvas.style.filter;
    if (f) octx.filter = f;
    octx.drawImage(src, 0, 0, cw, chh);
    octx.filter = 'none';
    const data = off.toDataURL('image/jpeg', 0.78);
    const { lat, lon } = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
    const place = locatePlace(lat, lon);
    const rs = nearestRoadName(playerCar.pos.x, playerCar.pos.z);
    const photo = {
      data, city: place.city, country: place.country,
      street: rs ? rs.name : '西貢海灣別墅私人車道',
      gps: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      time: new Date().toLocaleString('zh-HK', { hour12: false }),
      mode: camUI.mode, filter: camUI.filter
    };
    G.photos.unshift(photo);
    if (G.photos.length > 12) G.photos.pop();
    addSocialPost(`與獅子在${place.city}留下自拍，${photo.street}成為今日打卡熱點。`, '📷');
    renderAlbum(); saveState();
    $('photo-hint').classList.add('show');
    setTimeout(() => $('photo-hint').classList.remove('show'), 2200);
  } catch (e) { toast('⚠️ 相片擷取失敗：' + e.message, 'warn'); }
}
function renderAlbum() {
  const grid = $('album-grid');
  if (!grid) return;
  grid.innerHTML = '';
  $('album-count').textContent = `${G.photos.length} PHOTOS`;
  $('album-empty').style.display = G.photos.length ? 'none' : 'block';
  G.photos.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'album-item';
    d.innerHTML = `<img src="${p.data}" alt="FLYLE 相片">`;
    d.addEventListener('click', () => {
      albumIndex = i;
      $('album-img').src = p.data;
      $('album-meta').innerHTML = `${p.city} · ${p.street}<br>${p.gps} · 海拔 ${Math.round(terrainHeight(playerCar.pos.x, playerCar.pos.z))} m<br>${p.time} · ${p.mode === 'selfie' ? '自拍' : '街拍'} · ${p.filter}`;
      $('album-viewer').classList.add('open');
    });
    grid.appendChild(d);
  });
}

// ---------------------------------------------------------------------------
// FLY STORE
// ---------------------------------------------------------------------------
const STORE_APPS = [
  { id: 'markets', icon: '📈', name: '全球金融操盤', desc: '華爾街、倫敦、東京、香港即時聯動，買賣全球主要指數。', price: 12e8, cls: 'green' },
  { id: 'escort', icon: '🛡️', name: '私人保鑣車隊', desc: '2 輛黑色防彈越野車，自動維持左右編隊全程護航。', price: 8e8, cls: 'dark' },
  { id: 'radio', icon: '🎵', name: '巨星私人電台', desc: 'Web Audio 即時合成 Synthwave、VIP 爵士與世界巡演主題曲。', price: 5e8, cls: 'purple' },
  { id: 'drone', icon: '🚁', name: '空中支援無人機', desc: '釋放高空偵察無人機，切換自由上帝視角俯瞰 1:1 城市。', price: 15e8, cls: 'blue' },
  { id: 'ctos', icon: '📡', name: 'ctOS 城市駭客', desc: '遊戲內模擬車流優先、巴士加速測試與虛構停電效果。', price: 18e8, cls: 'red' }
];
function renderStore() {
  const el = $('store-list');
  if (!el) return;
  el.innerHTML = '';
  for (const a of STORE_APPS) {
    const owned = G.installed.includes(a.id);
    const d = document.createElement('div');
    d.className = 'store-item';
    d.innerHTML = `<div class="store-icon ${a.cls}" style="background:rgba(255,255,255,.08)">${a.icon}</div><div class="store-info"><b>${a.name}</b><small>${a.desc}</small><div class="dl"><i></i></div></div><button class="store-btn ${owned ? 'done' : ''}">${owned ? '已安裝' : 'HK$ ' + (a.price / 1e8).toFixed(0) + ' 億'}</button>`;
    const btn = d.querySelector('.store-btn');
    btn.addEventListener('click', () => {
      if (owned) { openApp(a.id); return; }
      if (G.money < a.price) { toast('⚠️ 黑卡額度不足', 'warn'); return; }
      G.money -= a.price;
      const dl = d.querySelector('.dl'); dl.style.display = 'block';
      const bar = dl.querySelector('i');
      let p = 0;
      const timer = setInterval(() => {
        p += 12; bar.style.width = p + '%';
        if (p >= 100) {
          clearInterval(timer);
          G.installed.push(a.id); if (a.id === 'ctos') G.ctos.installed = true; saveState(); renderStore(); renderHomeApps();
          toast(`<b>✅ ${a.name} 已安裝</b><br>圖示已新增至手機主畫面。`, 'good');
          audio.click();
        }
      }, 90);
      updateHUD(0); saveState();
    });
    el.appendChild(d);
  }
}
function renderHomeApps() {
  const el = $('ph-apps');
  if (!el) return;
  el.querySelectorAll('.ph-app[data-installed]').forEach(n => n.remove());
  for (const id of G.installed) {
    const a = STORE_APPS.find(x => x.id === id);
    if (!a) continue;
    const d = document.createElement('div');
    d.className = 'ph-app'; d.dataset.app = a.id; d.dataset.installed = '1';
    d.innerHTML = `<div class="ic ${a.cls}">${a.icon}</div><span>${a.name.replace('全球', '').replace('私人', '').replace('巨星', '')}</span>`;
    d.addEventListener('click', () => { audio.ensure(); openApp(a.id); });
    el.appendChild(d);
  }
}


function addSocialPost(text, icon = '✨') {
  G.socialPosts ||= [];
  G.socialPosts.unshift({ text, icon, likes: Math.floor(rand(2400, 98000)), time: new Date().toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit' }) });
  if (G.socialPosts.length > 30) G.socialPosts.length = 30;
  if (currentApp === 'flylegram') renderFlylegram();
  saveState();
}
function renderFlylegram() {
  const el = $('flylegram-feed'); if (!el) return;
  el.replaceChildren();
  if (!G.socialPosts?.length) { el.innerHTML = '<div class="card" style="font-size:10px;color:rgba(255,255,255,.5)">尚未有熱門動態；拍照、巡演、收購或體驗城市事件後，熱話會出現在這裡。</div>'; return; }
  G.socialPosts.forEach((post, i) => {
    const card = document.createElement('article'); card.className = 'feed-post';
    const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${post.icon || '✨'} FLYLE 官方 · ${post.time || '剛剛'}`;
    const text = document.createElement('div'); text.className = 'text'; text.textContent = post.text;
    const actions = document.createElement('div'); actions.className = 'actions';
    const label = document.createElement('span'); label.textContent = '全城熱話 · 遊戲內動態';
    const heart = document.createElement('button'); heart.className = 'heart'; heart.textContent = `♥ ${Number(post.likes || 0).toLocaleString()}`;
    heart.addEventListener('click', () => { G.socialPosts[i].likes = Number(G.socialPosts[i].likes || 0) + 1; renderFlylegram(); saveState(); });
    actions.append(label, heart); card.append(meta, text, actions); el.appendChild(card);
  });
}
function syncCTOS() {
  const el = $('ctos-status'); if (!el) return;
  const now = Date.now(), states = [];
  if ((G.ctos?.greenWaveUntil || 0) > now) states.push(`訊號優先剩餘 ${Math.ceil((G.ctos.greenWaveUntil-now)/1000)} 秒`);
  if ((G.ctos?.busBoostUntil || 0) > now) states.push(`巴士測試剩餘 ${Math.ceil((G.ctos.busBoostUntil-now)/1000)} 秒`);
  if (G.ctos?.blackout) states.push('虛構城市停電效果已啟用');
  el.textContent = states.length ? states.join(' · ') : '系統待命 · 僅影響遊戲內模擬場景';
  const b = $('ctos-blackout'); if (b) b.textContent = G.ctos?.blackout ? '💡 恢復虛構城市照明' : '🌑 切換虛構城市停電';
}
function activateCTOS(mode) {
  if (!G.installed.includes('ctos')) { toast('請先在 FLY STORE 安裝 ctOS。', 'warn'); return; }
  G.ctos ||= { installed: true, blackout: false, greenWaveUntil: 0, busBoostUntil: 0 };
  if (mode === 'green') { G.ctos.greenWaveUntil = Date.now() + 45000; toast('🟢 遊戲車流訊號優先已啟動 45 秒。', 'good'); }
  if (mode === 'bus') { G.ctos.busBoostUntil = Date.now() + 10000; toast('🚌 遊戲內巴士加速測試已啟動 10 秒。', 'good'); }
  if (mode === 'blackout') { G.ctos.blackout = !G.ctos.blackout; updateWeather(0); toast(G.ctos.blackout ? '🌑 虛構城市照明已切換至停電效果。' : '💡 虛構城市照明已恢復。', 'good'); }
  addSocialPost(`ctOS 城市事件：${mode === 'green' ? '訊號優先波' : mode === 'bus' ? '巴士加速測試' : G.ctos.blackout ? '虛構停電效果' : '城市照明恢復'}。`, '📡');
  syncCTOS(); audio.click();
}

// ---------------------------------------------------------------------------
// 手機地圖
// ---------------------------------------------------------------------------
const pmCtx = $('phone-map-canvas').getContext('2d');
let phoneMapPan = { x: 0, z: 0 };
function drawPhoneMap() {
  if (!G.phoneOpen || !playerCar) return;
  const cv = $('phone-map-canvas');
  const W = cv.width, H = cv.height, scale = 0.22;
  const c = playerCar, pos = G.onFoot && walker ? walker.position : playerCar.pos, yaw = G.onFoot ? walkYaw : c.yaw;
  const cx = pos.x + phoneMapPan.x, cz = pos.z + phoneMapPan.z;
  pmCtx.fillStyle = '#081014'; pmCtx.fillRect(0, 0, W, H);
  pmCtx.save(); pmCtx.translate(W / 2, H / 2);
  for (const ch of chunks.values()) {
    for (const s of ch.roads) {
      const x1 = (s.ax - cx) * scale, z1 = (s.az - cz) * scale;
      const x2 = (s.bx - cx) * scale, z2 = (s.bz - cz) * scale;
      if (Math.abs(x1) > W || Math.abs(z1) > H) continue;
      pmCtx.strokeStyle = s.major ? 'rgba(232,194,106,.6)' : 'rgba(150,175,185,.35)';
      pmCtx.lineWidth = Math.max(1, s.w * scale);
      pmCtx.beginPath(); pmCtx.moveTo(x1, z1); pmCtx.lineTo(x2, z2); pmCtx.stroke();
    }
  }
  for (const s of busStopsWorld) {
    const x = (s.x - cx) * scale, z = (s.z - cz) * scale;
    if (Math.abs(x) > W / 2 || Math.abs(z) > H / 2) continue;
    pmCtx.fillStyle = '#59a7ff'; pmCtx.beginPath(); pmCtx.arc(x, z, 3, 0, TAU); pmCtx.fill();
  }
  if (G.nearAirport) {
    const w = proj.toWorld(G.nearAirport[4], G.nearAirport[5]);
    const x = (w.x - cx) * scale, z = (w.z - cz) * scale;
    pmCtx.fillStyle = '#fff3cf'; pmCtx.font = '20px sans-serif'; pmCtx.textAlign = 'center';
    pmCtx.fillText('✈', x, z + 7);
  }
  pmCtx.save(); pmCtx.rotate(yaw);
  pmCtx.fillStyle = '#e8c26a'; pmCtx.beginPath(); pmCtx.moveTo(0, -12); pmCtx.lineTo(-8, 8); pmCtx.lineTo(0, 4); pmCtx.lineTo(8, 8); pmCtx.closePath(); pmCtx.fill();
  pmCtx.restore();
  pmCtx.restore();
  const info = $('map-gps');
  if (info) {
    const { lat, lon } = proj.toLatLon(pos.x, pos.z);
    info.textContent = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    $('map-city').textContent = `${placeCache ? placeCache.city : '香港'} · ${placeCache ? placeCache.country : '中國香港'}`;
    const rs = nearestRoadName(pos.x, pos.z);
    $('map-street').textContent = rs ? rs.name : '私人海景車道';
  }
}
function renderMaps() {
  drawPhoneMap();
  renderBusList();
  const btn = $('map-transit');
  if (btn) {
    const near = G.nearAirportDist <= 1500;
    btn.disabled = !near;
    btn.textContent = near ? '✈️ 進入機場轉機模式（已解鎖）' : `✈️ 進入機場轉機模式（需 1.5 公里內 · 目前 ${(G.nearAirportDist / 1000).toFixed(1)} km）`;
  }
}
function renderBusList() {
  const el = $('bus-list');
  if (!el) return;
  el.innerHTML = '';
  const c = playerCar;
  const list = busStopsWorld.map(s => ({ ...s, d: Math.hypot(s.x - c.pos.x, s.z - c.pos.z) })).sort((a, b) => a.d - b.d).slice(0, 7);
  if (!list.length) { el.innerHTML = '<div class="bus-item"><span>此區域尚無 OSM 巴士站資料</span></div>'; return; }
  for (const s of list) {
    const d = document.createElement('div');
    d.className = 'bus-item';
    d.innerHTML = `<span>${s.name}<span class="route-tag">${s.routes ? s.routes.split(',')[0] : '—'}</span></span><b>${Math.round(s.d)} m</b>`;
    el.appendChild(d);
  }
}
function bindPhoneMapPan() {
  const cv = $('phone-map-canvas');
  let id = null, lx = 0, ly = 0;
  cv.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; ly = e.clientY; cv.setPointerCapture(id); });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    phoneMapPan.x -= (e.clientX - lx) / 0.22; phoneMapPan.z -= (e.clientY - ly) / 0.22;
    lx = e.clientX; ly = e.clientY;
  });
  cv.addEventListener('pointerup', () => id = null);
}

// ---------------------------------------------------------------------------
// 世界機場地圖
// ---------------------------------------------------------------------------
const wm = { zoom: 1.6, panX: 0, panY: 0, w: 800, h: 600, drag: null };
let selectedAirport = null;
function resizeWorldMap() {
  const cv = $('world-map-canvas');
  const r = cv.parentElement.getBoundingClientRect();
  cv.width = Math.max(320, r.width); cv.height = Math.max(240, r.height);
  wm.w = cv.width; wm.h = cv.height;
}
function centerWorldMap() {
  const { lat, lon } = proj.toLatLon(playerCar ? playerCar.pos.x : 0, playerCar ? playerCar.pos.z : 0);
  wm.zoom = 2.2;
  const x = (lon + 180) / 360 * wm.w, y = (90 - lat) / 180 * wm.h;
  wm.panX = wm.w / 2 - x * wm.zoom; wm.panY = wm.h / 2 - y * wm.zoom;
}
function wmProject(lat, lon) {
  const base = Math.min(wm.w / 360, wm.h / 180);
  return { x: (lon + 180) * base * wm.zoom + wm.panX, y: (90 - lat) * base * wm.zoom + wm.panY };
}
function openWorldMap() {
  if (G.flight) return;
  if (G.nearAirportDist > 1500) {
    toast(`⚠️ 尚未進入機場 1.5 公里範圍<br>最近機場 ${G.nearAirport ? G.nearAirport[0] : '—'} · 距離 ${(G.nearAirportDist / 1000).toFixed(1)} km`, 'warn');
    return;
  }
  togglePhone(false);
  G.transitOpen = true;
  $('world-map').classList.add('open');
  resizeWorldMap();
  centerWorldMap();
  selectedAirport = null;
  $('wm-info').classList.remove('show');
  renderWorldChips();
  drawWorldMap();
  audio.ensure(); audio.click();
}
function closeWorldMap() {
  G.transitOpen = false;
  $('world-map').classList.remove('open');
}
function renderWorldChips() {
  const el = $('wm-chips');
  if (!el) return;
  el.innerHTML = '';
  const here = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
  const near = nearestAirport(here.lat, here.lon);
  const chips = [near.airport, AIRPORT_BY_CODE['HKG'], AIRPORT_BY_CODE['LHR'], AIRPORT_BY_CODE['JFK'], AIRPORT_BY_CODE['HND'], AIRPORT_BY_CODE['DXB']].filter(Boolean);
  const seen = new Set();
  for (const a of chips) {
    if (seen.has(a[0])) continue; seen.add(a[0]);
    const b = document.createElement('button');
    b.textContent = `${a[0]} · ${a[2] || a[1]}`;
    b.addEventListener('click', () => { selectAirport(a); });
    el.appendChild(b);
  }
}
function drawWorldMap() {
  if (!G.transitOpen) return;
  const cv = $('world-map-canvas');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.fillStyle = '#04070c'; ctx.fillRect(0, 0, W, H);
  // 海洋網格
  ctx.strokeStyle = 'rgba(80,140,190,.08)'; ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // 陸地
  ctx.fillStyle = '#14251f'; ctx.strokeStyle = 'rgba(90,200,150,.35)'; ctx.lineWidth = 1;
  for (const poly of WORLD_LAND) {
    if (!poly || poly.length < 3) continue;
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) {
      const p = wmProject(poly[i][0], poly[i][1]);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // 航線
  if (selectedAirport) {
    const a = wmProject(selectedAirport[4], selectedAirport[5]);
    const here = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
    const b = wmProject(here.lat, here.lon);
    ctx.strokeStyle = 'rgba(232,194,106,.8)'; ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#e8c26a'; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, TAU); ctx.fill();
  }
  // 機場
  for (const a of WORLD_AIRPORTS) {
    const p = wmProject(a[4], a[5]);
    if (p.x < -10 || p.y < -10 || p.x > W + 10 || p.y > H + 10) continue;
    const t = a[6];
    ctx.fillStyle = t === 3 ? '#e8c26a' : t === 2 ? '#7ec8ff' : 'rgba(180,200,210,.55)';
    const r = t === 3 ? 2.4 : t === 2 ? 1.8 : 1.1;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
  }
  // 選取
  if (selectedAirport) {
    const p = wmProject(selectedAirport[4], selectedAirport[5]);
    ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 9 + Math.sin(Date.now() / 300) * 2, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${selectedAirport[0]} · ${selectedAirport[2] || selectedAirport[1]}`, p.x + 12, p.y - 8);
  }
  // 玩家
  const here = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
  const hp = wmProject(here.lat, here.lon);
  ctx.fillStyle = '#59a7ff'; ctx.beginPath(); ctx.arc(hp.x, hp.y, 4.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#59a7ff'; ctx.beginPath(); ctx.arc(hp.x, hp.y, 9, 0, TAU); ctx.stroke();
  // 經緯標示
  ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
  ctx.fillText('90°N', 8, 12); ctx.fillText('0°', 8, H / 2); ctx.fillText('90°S', 8, H - 6);
}
function selectAirport(a) {
  selectedAirport = a;
  $('wm-info').classList.add('show');
  $('wm-name').textContent = airportLabel(a);
  const typeName = AIRPORT_TYPE_NAME[a[6]] || '機場';
  const country = COUNTRY_NAMES[a[3]] || a[3];
  const here = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
  const dist = Math.hypot((a[4] - here.lat) * 110540, (a[5] - here.lon) * 111320 * Math.cos(here.lat * DEG));
  $('wm-sub').textContent = `${a[2] || a[1]} · ${country} · ${typeName} · 距此 ${(dist / 1000).toFixed(0)} km`;
  $('wm-coords').textContent = `跑道座標 ${a[4].toFixed(4)}° ${a[4] >= 0 ? 'N' : 'S'} / ${a[5].toFixed(4)}° ${a[5] >= 0 ? 'E' : 'W'} · IATA ${a[0]}`;
  drawWorldMap();
  audio.click();
}
function bindWorldMap() {
  const cv = $('world-map-canvas');
  cv.addEventListener('pointerdown', (e) => {
    wm.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!wm.drag || wm.drag.id !== e.pointerId) return;
    wm.panX += e.clientX - wm.drag.x; wm.panY += e.clientY - wm.drag.y;
    wm.drag.x = e.clientX; wm.drag.y = e.clientY;
    drawWorldMap();
  });
  cv.addEventListener('pointerup', (e) => {
    if (!wm.drag) return;
    const moved = Math.hypot(e.clientX - wm.drag.x, e.clientY - wm.drag.y);
    wm.drag = null;
    if (moved < 5) {
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      let best = null, bd = 18;
      for (const a of WORLD_AIRPORTS) {
        const p = wmProject(a[4], a[5]);
        const d = Math.hypot(p.x - mx, p.y - my);
        if (d < bd) { bd = d; best = a; }
      }
      if (best) selectAirport(best);
    }
  });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const old = wm.zoom;
    wm.zoom = clamp(wm.zoom * (e.deltaY < 0 ? 1.15 : 0.87), 0.8, 9);
    wm.panX = mx - (mx - wm.panX) * (wm.zoom / old);
    wm.panY = my - (my - wm.panY) * (wm.zoom / old);
    drawWorldMap();
  }, { passive: false });
}

// ---------------------------------------------------------------------------
// 飛行過場與降落
// ---------------------------------------------------------------------------
function startFlight(ap) {
  if (G.flight) return;
  G.flight = true;
  $('wm-info').classList.remove('show');
  $('flight-overlay').classList.add('open');
  const here = proj.toLatLon(playerCar.pos.x, playerCar.pos.z);
  const near = nearestAirport(here.lat, here.lon).airport;
  $('fo-route').textContent = `${near[0]} → ${ap[0]}`;
  $('fo-bar').style.width = '0%';
  let p = 0;
  const statuses = ['正在滑行至跑道…', 'FLYLE 私人專機起飛 · 爬升至 12,000 公尺', '跨越國境 · 全球航線網絡已接管', '下降高度 · 對準跑道進場', '觸地 · 正在滑行至停機坪'];
  const timer = setInterval(() => {
    p += 1.2;
    $('fo-bar').style.width = Math.min(100, p) + '%';
    $('fo-status').textContent = statuses[Math.min(4, Math.floor(p / 22))];
    if (p >= 100) { clearInterval(timer); landAtAirport(ap); }
  }, 90);
}
function clearWorldObjects() {
  for (const ch of chunks.values()) { scene.remove(ch.group); disposeObject(ch.group); }
  chunks.clear();
  for (const v of traffic) { scene.remove(v.model); disposeObject(v.model); }
  traffic.length = 0;
  for (const p of pedestrians) { scene.remove(p.model); disposeObject(p.model); }
  pedestrians.length = 0;
  for (const e of escorts) { scene.remove(e.model); disposeObject(e.model); }
  escorts.length = 0;
  busStopsWorld.length = 0;
  roadSegs.length = 0;
  if (villaGroup) { scene.remove(villaGroup); disposeObject(villaGroup); villaGroup = null; }
  if (airportGroup) { scene.remove(airportGroup); disposeObject(airportGroup); airportGroup = null; }
  if (navPillar) { scene.remove(navPillar); disposeObject(navPillar); navPillar = null; }
  for (let i = staticColliders.length - 1; i >= 0; i--) staticColliders.splice(i, 1);
}
function landAtAirport(ap) {
  setOrigin(ap[4], ap[5]);
  clearWorldObjects();
  drivewayReady = false; drivewaySamples = [];
  airportFlatten = null;
  reindexWorld();
  buildAirportScene(ap);
  buildTerrain(0, 0);
  spawnPlayerCar(G.carId, 140, 330, Math.PI / 2); G.atAirport = ap;
  updateChunks(0, true);
  G.flight = false;
  G.transitOpen = false;
  G.atAirport = ap;
  G.airportGrace = performance.now() + 8000;
  airportTimer = 0;
  $('flight-overlay').classList.remove('open');
  $('world-map').classList.remove('open');
  clearNavigation();
  camera.position.set(85, 9, 350);
  toast(`<b>✈️ 已降落 ${airportLabel(ap)}</b><br>${COUNTRY_NAMES[ap[3]] || ap[3]} · 專機已停妥，拖車隨時候命。`, 'good');
  showSubtitle(`${ap[0]} · ${ap[2] || ap[1]} · 歡迎來到 ${COUNTRY_NAMES[ap[3]] || ap[3]}`, 5000);
  updateHUD(0); saveState();
}

// ===========================================================================
// Part 6 · 啟動、主迴圈、相機觀景窗、返回別墅
// ===========================================================================
const clock = new THREE.Clock();
let fpsT0 = performance.now(), fpsFrames = 0, phoneMapTimer = 0;

function renderFrame() {
  if (G.quality === 'ultra' && bloomPass.enabled && !G.cameraOpen) composer.render();
  else renderer.render(scene, camera);
}
function updatePhotoCamera(dt) {
  if (!playerCar) return;
  const c = playerCar, pos = G.onFoot && walker ? walker.position : playerCar.pos;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  let target, look, fov;
  if (camUI.mode === 'selfie') {
    const portrait = camera.aspect < 0.82;
    const d = portrait ? 6.4 : 4.8;
    target = new THREE.Vector3(pos.x + fx * d + rx * 0.12, pos.y + (portrait ? 2.15 : 1.85), pos.z + fz * d + rz * 0.12);
    look = new THREE.Vector3(pos.x - fx * 0.1, pos.y + (portrait ? 1.35 : 1.2), pos.z - fz * 0.1);
    fov = (portrait ? 60 : 58) / camUI.zoom;
  } else {
    target = new THREE.Vector3(pos.x - fx * 9 + rx * 3.4, pos.y + 4.4, pos.z - fz * 9 + rz * 3.4);
    look = new THREE.Vector3(pos.x + fx * 26, pos.y + 1.2, pos.z + fz * 26);
    fov = 60 / camUI.zoom;
  }
  camera.position.lerp(target, 1 - Math.exp(-5 * dt));
  camera.lookAt(look);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  sun.position.set(pos.x + skyUniforms.sunDir.value.x * 160, pos.y + skyUniforms.sunDir.value.y * 160, pos.z + skyUniforms.sunDir.value.z * 160);
  sun.target.position.set(pos.x, pos.y, pos.z);
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  G.frame++;
  if (G.ready) {
    if (G.started) {
      updatePlayerCar(dt);
      updateTowTruck(dt);
      updateTraffic(dt);
      updatePedestrians(dt);
      updateEscorts(dt);
      updateChunks(dt);
    }
    updateWeather(dt);
    updateRain(dt);
    updateBackfires(dt);
    updateStrikeFX(dt);
    updateMarkets(dt);
    if (G.cameraOpen) updatePhotoCamera(dt); else if (!G.freezeCam) updateCamera(dt);
    updateAudioListener();
    audio.updateRadio(dt);
    updateHUD(dt);
    if (G.transitOpen && G.frame % 4 === 0) drawWorldMap();
    if (ocean) { ocean.position.x = camera.position.x; ocean.position.z = camera.position.z; }
    sky.position.copy(camera.position);
  }
  renderFrame();
  fpsFrames++;
  const now = performance.now();
  if (now - fpsT0 >= 1000) {
    G.fps = Math.round(fpsFrames * 1000 / (now - fpsT0));
    const el = $('fps');
    if (el) el.textContent = `${G.fps} FPS · ${G.quality === 'ultra' ? 'ULTRA' : 'SMOOTH'} · ${G.touch ? 'TOUCH' : 'KEYBOARD'}`;
    fpsT0 = now; fpsFrames = 0;
  }
}
function updateClock() {
  const d = new Date();
  const t = d.toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit', hour12: false });
  if ($('phone-time')) $('phone-time').textContent = t;
  if ($('ph-clock-t')) $('ph-clock-t').textContent = t;
  if ($('ph-clock-d')) $('ph-clock-d').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()]} · 香港`;
}
function renderSettingsUI() {
  document.querySelectorAll('#seg-quality button').forEach(b => b.classList.toggle('on', b.dataset.q === G.quality));
  document.querySelectorAll('#seg-cam button').forEach(b => b.classList.toggle('on', b.dataset.c === G.camMode));
  document.querySelectorAll('#weather-grid button').forEach(b => b.classList.toggle('on', b.dataset.w === G.weather));
  $('sw-bloom').classList.toggle('on', G.bloom);
  $('sw-shadow').classList.toggle('on', G.shadows);
  $('sw-audio').classList.toggle('on', G.audioOn);
  $('sw-touch').classList.toggle('on', G.touch);
  document.body.classList.toggle('touch', G.touch);
}
function startGame() {
  if (!G.ready || G.started) return;
  G.started = true; G.startedAt = Date.now();
  audio.ensure();
  $('loading').classList.add('fade');
  setTimeout(() => $('loading').classList.add('hidden'), 1200);
  $('hud').classList.remove('hidden');
  $('intro').classList.add('show');
  document.body.classList.add('cinema');
  setTimeout(() => $('intro').classList.remove('show'), 3000);
  setTimeout(() => document.body.classList.remove('cinema'), 4200);
  showSubtitle('FLYLE 已就座 · 副駕獅子正望向西貢海灣', 4200);
  setTimeout(() => toast('<b>歡迎來到香港西貢海灣別墅</b><br>三層海景別墅、無邊際泳池與直升機坪已就緒。<br>踩下油門，沿盤山私人車道駛入西貢與全港真實路網。'), 1000);
  setTimeout(() => toast('💡 <b>F</b> 下車／上車 · <b>P</b> 黃金手機 · <b>C</b> 視角 · <b>Shift</b> 渦輪 · <b>Space</b> 甩尾 · <b>H</b> 喇叭 · <b>R</b> 返回別墅'), 6200);
  saveState();
}
async function preloadWorld(onProgress) {
  const coords = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) coords.push([dx, dz]);
  let i = 0;
  for (const [dx, dz] of coords) {
    ensureChunk(dx, dz);
    i++;
    if (onProgress) onProgress(i / coords.length);
    await new Promise(r => setTimeout(r, 0));
  }
  updateChunks(0, true);
}
function resetToVilla() {
  if (!G.started) return;
  setOrigin(VILLA.lat, VILLA.lon);
  clearWorldObjects();
  drivewayReady = false; drivewaySamples = [];
  airportFlatten = null;
  reindexWorld();
  buildVilla();
  buildTerrain(0, 0);
  spawnPlayerCar(G.carId, villaSpawn.x, villaSpawn.z, villaSpawn.yaw);
  playerCar.pos.y = villaSpawn.y;
  updateChunks(0, true);
  camera.position.set(villaSpawn.x - Math.sin(villaSpawn.yaw) * 9, villaSpawn.y + 3.6, villaSpawn.z - Math.cos(villaSpawn.yaw) * 9);
  clearNavigation();
  toast('<b>🏡 已返回香港西貢海灣別墅</b><br>山海平台、無邊際泳池與獅子副駕已就緒。', 'good');
  showSubtitle('西貢海灣別墅 · 私人海景車道', 2600);
  saveState();
}
async function boot() {
  // Report each synchronous startup stage before running it. This makes a
  // blocked operation visible instead of leaving the loading screen at 0%.
  const startupCheckpoint = async (label, pct, task) => {
    $('load-label').textContent = '啟動檢查：' + label;
    $('load-progress').style.width = pct + '%';
    $('load-pct').textContent = pct + '%';
    await new Promise(resolve => setTimeout(resolve, 0));
    task();
    await new Promise(resolve => setTimeout(resolve, 0));
  };
  await startupCheckpoint('準備裝置介面', 1, () => {
    document.body.classList.toggle('touch', G.touch);
    setupInput();
  });
  await startupCheckpoint('連接黃金手機介面', 2, () => bindPhoneUI());
  await startupCheckpoint('初始化遊戲時鐘', 3, () => {
    updateClock();
    setInterval(updateClock, 20000);
  });
  await startupCheckpoint('載入設定介面', 4, () => renderSettingsUI());
  await startupCheckpoint('設定西貢地圖原點', 5, () => setOrigin(VILLA.lat, VILLA.lon));
  await startupCheckpoint('套用畫質與音效', 6, () => {
    audio.enabled = G.audioOn;
    applyQuality();
  });
  await startupCheckpoint('建立天氣與雨景', 7, () => buildRain());
  $('load-label').textContent = '正在建造西貢海灣別墅與私人海景車道…';
  $('load-progress').style.width = '8%';
  $('load-pct').textContent = '8%';
  await new Promise(r => setTimeout(r, 30));
  buildVilla();
  spawnPlayerCar(G.carId, villaSpawn.x, villaSpawn.z, villaSpawn.yaw);
  playerCar.pos.y = villaSpawn.y;
  camera.position.set(villaSpawn.x - Math.sin(villaSpawn.yaw) * 9, villaSpawn.y + 3.6, villaSpawn.z - Math.cos(villaSpawn.yaw) * 9);
  camera.lookAt(villaSpawn.x + Math.sin(villaSpawn.yaw) * 10, villaSpawn.y + 1.2, villaSpawn.z + Math.cos(villaSpawn.yaw) * 10);
  $('load-label').textContent = '正在串流香港西貢 1:1 真實街景…';
  reindexWorld();
  buildTerrain(0, 0);
  setWeather(G.weather, true);
  await preloadWorld((p) => {
    const pct = Math.round(8 + p * 78);
    $('load-progress').style.width = pct + '%';
    $('load-pct').textContent = pct + '%';
  });
  $('load-label').textContent = '正在啟動 GTA 次世代光影與全球 4,157 個真實機場…';
  $('load-progress').style.width = '94%';
  $('load-pct').textContent = '94%';
  await new Promise(r => setTimeout(r, 350));
  $('load-progress').style.width = '100%';
  $('load-pct').textContent = '100%';
  $('load-label').textContent = '世界已就緒 · 西貢真實路網 · 全球機場資料庫已載入';
  G.ready = true;
  if (elevationRefreshPending && elevationTiles.size) refreshElevationWorld(pendingElevationNewTileCount);
  $('start-btn').classList.remove('hidden');
  $('start-btn').addEventListener('click', startGame);
  updateHUD(0);
  animate();
}
window.FLYLE_DEBUG = {
  G, THREE, terrainHeight, get playerCar() { return playerCar; }, get walker() { return walker; }, get demTileCount() { return elevationTiles.size; }, get demSource() { return elevationSource; }, get demStatus() { return getSaiKungDemStatus(); }, get villaGroup() { return villaGroup; }, get villaSpawn() { return { ...villaSpawn }; },
  get towState() { return towState; }, updateTowTruck,
  get camera() { return camera; }, get scene() { return scene; }, get renderer() { return renderer; },
  get chunks() { return chunks; }, get driveway() { return drivewaySamples; },
  get saiKungOfficialData() { return getSaiKungOfficialDataStatus(); },
  get roadSurfaceAudit() { return getSaiKungRoadSurfaceAudit(); },
  get eastKowloonFbx() { return eastKowloonFbxRegion.status; },
  get saiKungTownFbx() { return saiKungTownFbxRegion.status; },
  get terrain() { return terrainMesh; }, togglePhone, openCamera, closeCamera, setWeather,
  openWorldMap, closeWorldMap, startFlight, landAtAirport, resetToVilla, callTowTruck,
  get audio() { return audio; },
  setQuality(q, shadows = true) { G.quality = q; G.shadows = shadows; applyQuality(); },
  sim(sec, k = {}) {
    Object.assign(input, { gas: false, brake: false, steer: 0, turbo: false, hand: false }, k);
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) { updatePlayerCar(1 / 60); updateCamera(1 / 60); }
    Object.assign(input, { gas: false, brake: false, steer: 0, turbo: false, hand: false });
    return { speed: Math.round(playerCar.speed * 3.6), x: playerCar.pos.x, z: playerCar.pos.z };
  },
  setNearAirport(km) { G.nearAirportDist = km * 1000; },
  takePhoto, selectAirport, AIRPORT_BY_CODE, WORLD_AIRPORTS,
  freezeCamera(on, x, y, z, tx, ty, tz) { G.freezeCam = !!on; if (on) { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); } },
  refreshHud() { updateHUD(1); }
};
// The page loader explicitly starts the engine after the full ES-module graph
// has resolved. This avoids relying on a side-effect call during module evaluation.
let flyleStartPromise = null;
export function startFLYLE() {
  if (flyleStartPromise) return flyleStartPromise;
  flyleStartPromise = boot().catch((err) => {
    startupFailed = true;
    console.error('BOOT ERROR', err);
    const el = $('load-label');
    const pct = $('load-pct');
    if (el) el.textContent = '啟動失敗：' + (err && err.message ? err.message : err);
    if (pct) pct.textContent = '載入失敗';
    throw err;
  });
  return flyleStartPromise;
}
