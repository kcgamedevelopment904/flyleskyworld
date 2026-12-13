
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
  setTimeout(() => toast('<b>歡迎來到香港西貢台灣別墅</b><br>三層海景別墅、無邊際泳池與直升機坪已就緒。<br>踩下油門，沿盤山私人車道駛入西貢與全港真實路網。'), 1000);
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
  toast('<b>🏡 已返回香港西貢台灣別墅</b><br>山海平台、無邊際泳池與獅子副駕已就緒。', 'good');
  showSubtitle('西貢台灣別墅 · 私人海景車道', 2600);
  saveState();
}
async function boot() {
  document.body.classList.toggle('touch', G.touch);
  setupInput();
  bindPhoneUI();
  updateClock();
  setInterval(updateClock, 20000);
  renderSettingsUI();
  setOrigin(VILLA.lat, VILLA.lon);
  audio.enabled = G.audioOn;
  applyQuality();
  buildRain();
  $('load-label').textContent = '正在建造西貢台灣別墅與私人海景車道…';
  $('load-progress').style.width = '6%';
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
  if (elevationRefreshPending && elevationTiles.size) refreshElevationWorld();
  $('start-btn').classList.remove('hidden');
  $('start-btn').addEventListener('click', startGame);
  updateHUD(0);
  animate();
}
window.FLYLE_DEBUG = {
  G, THREE, terrainHeight, get playerCar() { return playerCar; }, get walker() { return walker; }, get demTileCount() { return elevationTiles.size; }, get demSource() { return elevationSource; }, get villaGroup() { return villaGroup; },
  get towState() { return towState; }, updateTowTruck,
  get camera() { return camera; }, get scene() { return scene; }, get renderer() { return renderer; },
  get chunks() { return chunks; }, get driveway() { return drivewaySamples; },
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
boot().catch((err) => {
  console.error('BOOT ERROR', err);
  const el = $('load-label');
  if (el) el.textContent = '啟動失敗：' + (err && err.message ? err.message : err);
});
