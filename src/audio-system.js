/*
 * FLYLE — Audio subsystem
 * OWNER: Web Audio synthesis, radio tones, horn/UI sounds, and Hong Kong bus audio playback.
 * IN: Browser Web Audio/Audio APIs; injected clamp, camera accessor, and game-state accessor.
 * OUT: A single audio controller object exposing the existing audio methods and state.
 * WIRES: Imported by hk-map-3d.js; callers keep using the audio controller interface.
 * CONTRACT: Preserve existing sound method names, defaults, timing, and volume behavior.
 */
export function createAudioSystem({ clamp: clampFn, getCamera, getGameState }) {
return {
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
    this.skidGain.gain.setTargetAtTime(clampFn(amount, 0, 1) * 0.09, this.ctx.currentTime, 0.08);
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
      const d = pos ? getCamera().position.distanceTo(pos) : 0;
      if (d > 130) return;
      const a = new Audio(encodeURI('./audio/' + name));
      a.volume = clampFn(1 - d / 130, 0.05, 0.85);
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
    const gameState = getGameState();
    if (!this.ctx || !this.radio.gain || gameState.radioCh === 'off') return;
    this.radio.timer -= dt;
    if (this.radio.timer > 0) return;
    this.radio.timer = 0.26;
    const step = this.radio.step++;
    const scales = {
      synthwave: [0, 3, 7, 10, 12, 10, 7, 3],
      jazz: [0, 4, 7, 11, 9, 5, 2, 7],
      anthem: [0, 7, 12, 16, 12, 7, 5, 0]
    };
    const sc = scales[gameState.radioCh] || scales.synthwave;
    const base = gameState.radioCh === 'jazz' ? 174.6 : gameState.radioCh === 'anthem' ? 196 : 130.8;
    const n = sc[step % sc.length];
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = gameState.radioCh === 'jazz' ? 'triangle' : 'sawtooth';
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
}
