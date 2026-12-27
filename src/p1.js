// ===========================================================================
// FLYLE：巨星特首 — 次世代 1:1 真實世界引擎
// Part 1 · 核心、音效合成、渲染器、天空天氣、地形海洋
// ===========================================================================
import * as THREE from 'three';
import { generateProceduralBuildings, prioritizeSaiKungBuildings } from './city-generation.js';
import { projectBuildingFootprint } from './building-footprints.js';
import { buildSaiKungSidewalks, saiKungLandmarksForChunk, buildSaiKungWindowPlacements } from './saikung-streetscape.js';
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
// Keep the deployed DEM at high detail even if older map-data bundles export zoom 12.
const ACTIVE_DEM_ZOOM = Math.max(15, DEM_TERRAIN_ZOOM);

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
// 音效：全部由 Web Audio 即時合成；香港巴士原聲僅限香港雙層巴士
// ---------------------------------------------------------------------------
const audio = {
  ctx: null, master: null, busGain: null,
  engine: null, skidGain: null, turboNoise: null,
  radio: { gain: null, timer: 0, step: 0 },
  enabled: true,
  ensure() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
      this.busGain = this.ctx.createGain(); this.busGain.gain.value = 1; this.busGain.connect(this.master);
      this.buildEngine();
      this.buildSkid();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  noiseBuffer(sec = 1) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },
  buildEngine() {
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 3;
    const g = c.createGain(); g.gain.value = 0;
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    // 渦輪洩壓噪音
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(1.2); src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
    const ng = c.createGain(); ng.gain.value = 0;
    src.connect(bp); bp.connect(ng); ng.connect(this.master); src.start();
    this.engine = { o1, o2, lp, g, ng, o1f: 40, o2f: 60 };
  },
  buildSkid() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(1.5); src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.9;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(this.master); src.start();
    this.skidGain = g;
  },
  updateEngine(speed, rpm, throttle) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const e = this.engine;
    const f = 42 + rpm * 118;
    e.o1.frequency.setTargetAtTime(f, t, 0.05);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    e.lp.frequency.setTargetAtTime(420 + rpm * 2200 + throttle * 500, t, 0.08);
    e.g.gain.setTargetAtTime(0.028 + throttle * 0.05 + Math.min(speed / 90, 1) * 0.03, t, 0.1);
  },
  turbo() {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.ng.gain.cancelScheduledValues(t);
    this.engine.ng.gain.setValueAtTime(0.16, t);
    this.engine.ng.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  },
  skid(amount) {
    if (!this.ctx || !this.skidGain) return;
    this.skidGain.gain.setTargetAtTime(clamp(amount, 0, 1) * 0.09, this.ctx.currentTime, 0.08);
  },
  horn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of [392, 494]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.02);
      g.gain.setValueAtTime(0.06, t + 0.32); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.5);
    }
  },
  shutter() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer(0.12);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(hp); hp.connect(g); g.connect(this.master); src.start(t);
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1600, t + 0.05); o.frequency.exponentialRampToValueAtTime(900, t + 0.14);
    og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.035, t + 0.06); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.22);
  },
  click() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.setValueAtTime(0.04, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.1);
  },
  alarm() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t);
    for (let i = 0; i < 4; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 300 : 760, t + i * 0.32);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.05);
    g.gain.setValueAtTime(0.05, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.4);
  },
  // 香港雙層巴士原聲：僅由香港 AI 巴士到站／開關門時，依 3D 距離呼叫
  playBusWav(name, pos) {
    if (!this.enabled) return;
    try {
      const d = pos ? camera.position.distanceTo(pos) : 0;
      if (d > 130) return;
      const a = new Audio(encodeURI('./audio/' + name));
      a.volume = clamp(1 - d / 130, 0.05, 0.85);
      a.play().catch(() => {});
    } catch (e) {}
  },
  setRadio(ch) {
    if (!this.ctx) return;
    if (!this.radio.gain) {
      this.radio.gain = this.ctx.createGain(); this.radio.gain.gain.value = 0; this.radio.gain.connect(this.master);
    }
    this.radio.step = 0; this.radio.timer = 0;
    this.radio.gain.gain.setTargetAtTime(ch === 'off' ? 0 : 0.5, this.ctx.currentTime, 0.2);
  },
  updateRadio(dt) {
    if (!this.ctx || !this.radio.gain || G.radioCh === 'off') return;
    this.radio.timer -= dt;
    if (this.radio.timer > 0) return;
    this.radio.timer = 0.26;
    const step = this.radio.step++;
    const scales = {
      synthwave: [0, 3, 7, 10, 12, 10, 7, 3],
      jazz: [0, 4, 7, 11, 9, 5, 2, 7],
      anthem: [0, 7, 12, 16, 12, 7, 5, 0]
    };
    const sc = scales[G.radioCh] || scales.synthwave;
    const base = G.radioCh === 'jazz' ? 174.6 : G.radioCh === 'anthem' ? 196 : 130.8;
    const n = sc[step % sc.length];
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = G.radioCh === 'jazz' ? 'triangle' : 'sawtooth';
    o.frequency.value = base * Math.pow(2, n / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g); g.connect(this.radio.gain); o.start(t); o.stop(t + 0.26);
    if (step % 4 === 0) {
      const b = this.ctx.createOscillator(), bg = this.ctx.createGain();
      b.type = 'sine'; b.frequency.value = base / 2;
      bg.gain.setValueAtTime(0.05, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      b.connect(bg); bg.connect(this.radio.gain); b.start(t); b.stop(t + 0.42);
    }
  }
};

// ---------------------------------------------------------------------------
// 渲染器 / 場景 / 相機 / 後處理
// ---------------------------------------------------------------------------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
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
function refreshElevationWorld() {
  if (!G.ready || !elevationTiles.size) { elevationRefreshPending = true; return; }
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
  const jobs = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = t.x + dx, y = t.y + dy;
    if (x >= 0 && x < t.n && y >= 0 && y < t.n) jobs.push([x, y]);
  }
  // Core route tile first; adjacent tiles follow by distance from the origin tile.
  jobs.sort((a, b) => (Math.abs(a[0] - t.x) + Math.abs(a[1] - t.y)) - (Math.abs(b[0] - t.x) + Math.abs(b[1] - t.y)));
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
  const coreLoaded = elevationTiles.has(center);
  elevationSource = coreLoaded ? 'AWS Terrarium DEM · Sai Kung route covered' :
    loaded > 0 ? 'partial AWS DEM · Sai Kung route using fallback' : 'procedural fallback · Sai Kung route DEM unavailable';
  if (loaded > 0) {
    if ($('load-label') && !G.ready) $('load-label').textContent = coreLoaded ?
      '西貢別墅至市中心實測高程已載入' : '西貢部分高程已載入；主路線暫用備援地形';
    if (G.ready && typeof buildTerrain === 'function') {
      refreshElevationWorld();
      toast(coreLoaded ? '⛰️ 西貢別墅至市中心實測高程已套用。' :
        '⛰️ 部分 DEM 已載入；西貢主路線仍使用備援地形。', coreLoaded ? 'good' : 'warn');
    } else elevationRefreshPending = true;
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
    loadedRouteTiles: loaded,
    pendingRouteTiles: pending,
    missingRouteTiles: missing,
    failedRouteTiles: missing.filter(key => elevationTileFailures.has(key)).map(key => ({ key, error: elevationTileFailures.get(key) })),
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
