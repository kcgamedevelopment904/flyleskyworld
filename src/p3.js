
// ===========================================================================
// Part 3 · 西貢台灣別墅、座駕、FLYLE、獅子、拖車、機場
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
  // 三層現代台灣風格主別墅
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
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: textPlaque('西貢台灣別墅', 'FLYLE 府邸 · SAI KUNG TAIWAN VILLA') }));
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
