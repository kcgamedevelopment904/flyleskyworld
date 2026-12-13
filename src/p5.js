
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
      street: rs ? rs.name : '西貢台灣別墅私人車道',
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
