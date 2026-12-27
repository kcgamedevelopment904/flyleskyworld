
// ===========================================================================
// Part 4 · 地形網格、超跑物理、攝影機、輸入、HUD、小地圖、導航
// ===========================================================================
let terrainMesh = null;
let terrainCenter = { x: 1e9, z: 1e9 };
function buildTerrain(cx = 0, cz = 0) {
  const size = 2400;
  // Keep high detail on desktop while limiting vertex count on touch devices.
  const seg = G.touch ? (G.quality === 'ultra' ? 192 : 128) : (G.quality === 'ultra' ? 320 : 192);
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
    input.steer = Math.abs(dx) > 0.14 ? dx : 0;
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
  if (keys['KeyA'] || keys['ArrowLeft']) s = -1;
  if (keys['KeyD'] || keys['ArrowRight']) s = 1;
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
    if (Math.hypot(pos.x, pos.z) < 170) street = '西貢台灣別墅 · 私人海景車道';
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
