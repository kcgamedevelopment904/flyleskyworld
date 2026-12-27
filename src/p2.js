
// ===========================================================================
// Part 2 · 800m 分塊串流、真實路網／建築、AI 交通、行人
// ===========================================================================
const CHUNK = 800;
const chunks = new Map();
const roadSegs = [];
const busStopsWorld = [];
let hkIndex = new Map();
let buildQueue = [];
let buildCooldown = 0;
let osmActive = 0;
let osmAttempts = new Map();
let osmSuccess = new Set();
let osmRetryTimer = 0;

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
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.5) continue;
    const steps = Math.max(1, Math.ceil(len / 120));
    for (let s = 0; s < steps; s++) {
      const t1 = s / steps, t2 = (s + 1) / steps;
      const ax = lerp(a.x, b.x, t1), az = lerp(a.z, b.z, t1);
      const bx = lerp(a.x, b.x, t2), bz = lerp(a.z, b.z, t2);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const key = chunkKey(Math.floor(mx / CHUNK), Math.floor(mz / CHUNK));
      if (affected) affected.add(key);
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.roads.push({ ax, az, bx, bz, w, name, major: r.major !== undefined ? r.major : w >= 9 });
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
      const c = p.p[0];
      const w = proj.toWorld(c[0], c[1]);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.water.push(p);
    }
    for (const p of HK_SAIKUNG.green) {
      const c = p.p[0];
      const w = proj.toWorld(c[0], c[1]);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.green.push(p);
    }
  }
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
    for (const [x, z, inwardX, inwardZ] of [[s.ax, s.az, ex, ez], [s.bx, s.bz, -ex, -ez]]) {
      const key = Math.round(x / 3) + ',' + Math.round(z / 3);
      if (!junctions.has(key)) junctions.set(key, { x, z, roads: [] });
      junctions.get(key).roads.push({ s, inwardX, inwardZ });
    }
    // Major roads: double yellow centre lines and white edge lines, sampled against DEM.
    if (s.major && len > 6) {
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
    if (links.length < 3) continue;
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
    const mesh = new THREE.Mesh(g, MAT.asphalt); mesh.receiveShadow = true; group.add(mesh);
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
  hotel: new THREE.Color(0xc9b79a), default: new THREE.Color(0xc4b9a6)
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
  // West Kowloon is a particularly dense urban core; retain more mapped footprints there.
  return westKowloon ? Math.round(base * 1.35) : base;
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
    const baseBudget = G.quality === 'ultra' ? 240 : G.quality === 'high' ? 200 : 160;
    const inWestKowloon = cla >= 22.285 && cla <= 22.345 && clo >= 114.13 && clo <= 114.205;
    const buildingBudget = inWestKowloon ? Math.round(baseBudget * 1.5) : baseBudget;
    if (count >= buildingBudget) continue;
    count++;
    const cw = proj.toWorld(cla, clo);
    const base = terrainHeight(cw.x, cw.z) - 1.2;
    let h = clamp(b.h || 6, 2.8, 150);
    if (inSaikung(cla, clo) && Math.hypot(cw.x - townCenter.x, cw.z - townCenter.z) <= 900 && windowPlacements.length < 5000) {
      const details = buildSaiKungWindowPlacements(b, (lat, lon) => proj.toWorld(lat, lon), base, { height: h, maxWindows: Math.min(96, 5000 - windowPlacements.length) });
      windowPlacements.push(...details);
    }
    // Keep actual mapped tower heights; do not flatten buildings around spawn.
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of b.p) {
      const w = proj.toWorld(p[0], p[1]);
      minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
      minZ = Math.min(minZ, w.z); maxZ = Math.max(maxZ, w.z);
    }
    const bw = Math.min(46, Math.max(3.5, maxX - minX)), bd = Math.min(46, Math.max(3.5, maxZ - minZ));
    const shape = new THREE.Shape();
    const saiKungFootprint = inSaikung(cla, clo) ? projectBuildingFootprint(b, (lat, lon) => proj.toWorld(lat, lon)) : null;
    if (saiKungFootprint) {
      shape.moveTo(saiKungFootprint.points[0].x, saiKungFootprint.points[0].y);
      for (let i = 1; i < saiKungFootprint.points.length; i++) shape.lineTo(saiKungFootprint.points[i].x, saiKungFootprint.points[i].y);
    } else {
      shape.moveTo(-bw / 2, -bd / 2); shape.lineTo(bw / 2, -bd / 2);
      shape.lineTo(bw / 2, bd / 2); shape.lineTo(-bw / 2, bd / 2);
    }
    shape.closePath();
    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, steps: 1, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      geo.translate(cw.x, base, cw.z);
      geo.computeVertexNormals();
    } catch (e) { continue; }
    if (geo.index) geo = geo.toNonIndexed();
    const col = BUILDING_COLORS[b.t] || BUILDING_COLORS.default;
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    const nrm = geo.attributes.normal;
    for (let i = 0; i < n; i++) {
      const isRoof = nrm.getY(i) > 0.6;
      const f = isRoof ? 0.52 : (0.82 + 0.18 * hash2(i, i * 0.37));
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
    const shape = new THREE.Shape();
    let first = true;
    let cw = null;
    for (const pt of p.p) {
      const w = proj.toWorld(pt[0], pt[1]);
      if (first) { cw = w; shape.moveTo(0, 0); first = false; }
      else shape.lineTo(w.x - cw.x, -(w.z - cw.z));
    }
    if (!cw) continue;
    try {
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.translate(cw.x, terrainHeight(cw.x, cw.z) + 0.05, cw.z);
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
  ch.colliders = [];
  if (buildings.length) {
    const bm = makeBuildingsMesh(buildings);
    if (bm) { group.add(bm); ch.buildingCount = buildings.length; }
    for (const b of buildings.slice(0, 110)) {
      if (!b.p || b.p.length < 3) continue;
      const c0 = b.p.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w0 = proj.toWorld(c0[0] / b.p.length, c0[1] / b.p.length);
      let r = 0;
      for (const p of b.p) { const w1 = proj.toWorld(p[0], p[1]); r = Math.max(r, Math.hypot(w1.x - w0.x, w1.z - w0.z)); }
      ch.colliders.push({ x: w0.x, z: w0.z, r: Math.max(2, Math.min(r, 22)) });
    }
  }
  if (data) {
    if (data.green.length) {
      const trees = [];
      for (const p of data.green) {
        const c = proj.toWorld(p.p[0][0], p.p[0][1]);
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
  return ch;
}
function disposeChunk(ch) {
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
// OpenStreetMap Overpass 即時街景（多鏡像 + IndexedDB 快取）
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
      const req = indexedDB.open('flyle-osm', 1);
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
function queueOSM(cx, cz, lat, lon) {
  const key = 'osm_' + cx + ',' + cz;
  const previous = osmAttempts.get(key);
  if (osmSuccess.has(key) || osmActive >= 2 || (previous && Date.now() < previous.retryAt)) return;
  const attempt = (previous?.attempt || 0) + 1;
  osmAttempts.set(key, { attempt, retryAt: Date.now() + 8000 });
  osmActive++;
  (async () => {
    let data = null, succeeded = false;
    try {
      data = await idbGet(key);
      if (!data) {
        const d = 0.0042;
        const bbox = [lat - d, lon - d, lat + d, lon + d].map(v => v.toFixed(5)).join(',');
        const q = `[out:json][timeout:20];(way["highway"](${bbox});way["building"](${bbox});way["natural"="water"](${bbox});way["landuse"~"forest|park|grass|recreation_ground"](${bbox});node["highway"="bus_stop"](${bbox}););out geom;`;
        for (const m of OSM_MIRRORS) {
          let timer = null;
          try {
            const ctl = new AbortController();
            timer = setTimeout(() => ctl.abort(), 5500);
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
        applyOSM(cx, cz, data);
      }
    } catch (e) { /* 保留離線保底路網，稍後自動重試 */ }
    finally {
      if (!succeeded) {
        const delay = Math.min(90000, 8000 * (2 ** Math.min(attempt - 1, 4)));
        osmAttempts.set(key, { attempt, retryAt: Date.now() + delay });
      }
      osmActive--;
    }
  })();
}
function applyOSM(cx, cz, data) {
  const affected = new Set();
  for (const el of data.elements) {
    if (!el.geometry || el.geometry.length < 2) continue;
    const t = el.tags || {};
    if (t.highway) {
      const pts = el.geometry.map(p => [p.lat, p.lon]);
      const w = osmRoadWidth(t);
      const r = { p: pts, w, z: t['name:zh-Hant'] || t['name:zh'] || t.name || '街道', n: t.name || 'Street', major: /^(motorway|trunk|primary|secondary|tertiary)$/.test(t.highway) };
      indexRoad(r, true, affected);
    } else if (t.building) {
      const pts = el.geometry.map(p => [p.lat, p.lon]);
      const levels = parseFloat(t['building:levels']);
      const taggedHeight = parseFloat(String(t.height || '').replace(/[^0-9.]/g, ''));
      const floors = Number.isFinite(levels) && levels > 0 ? levels : 2;
      const height = Number.isFinite(taggedHeight) && taggedHeight > 0 ? taggedHeight : floors * 3.25;
      const kind = t.building === 'commercial' || t.building === 'office' ? 'commercial' :
        t.building === 'industrial' || t.building === 'warehouse' ? 'industrial' :
        t.building === 'school' || t.amenity === 'school' || t.amenity === 'university' ? 'school' :
        t.building === 'hotel' ? 'hotel' : 'residential';
      const b = { p: pts, h: height, levels: floors, t: kind, name: t['name:zh-Hant'] || t['name:zh'] || t.name || '' };
      const c = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
      const w = proj.toWorld(c[0] / pts.length, c[1] / pts.length);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      affected.add(key);
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.buildings.push(b);
    } else if (t.natural === 'water' || t.water) {
      const pts = el.geometry.map(p => [p.lat, p.lon]);
      const w = proj.toWorld(pts[0][0], pts[0][1]);
      const key = chunkKey(Math.floor(w.x / CHUNK), Math.floor(w.z / CHUNK));
      affected.add(key);
      let ch = hkIndex.get(key);
      if (!ch) { ch = { roads: [], buildings: [], busStops: [], water: [], green: [] }; hkIndex.set(key, ch); }
      ch.water.push({ p: pts });
    }
  }
  if (data.elements.length) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) affected.add(chunkKey(cx + dx, cz + dz));
    for (const key of affected) {
      const ch = chunks.get(key);
      if (ch) disposeChunk(ch);
    }
    if (playerCar) {
      const pcx = Math.floor(playerCar.pos.x / CHUNK), pcz = Math.floor(playerCar.pos.z / CHUNK);
      for (const key of affected) {
        const [tx, tz] = key.split(',').map(Number);
        if (Math.abs(tx - pcx) <= 2 && Math.abs(tz - pcz) <= 2) ensureChunk(tx, tz);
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
