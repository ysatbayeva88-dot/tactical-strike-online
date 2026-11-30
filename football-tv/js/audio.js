// Звук через WebAudio без файлов: гул трибун, свисток, удар по мячу, штанга, сетка, крик на гол.
export class Audio {
  constructor() {
    this.ctx = null; this.vol = 0.8; this.excite = 0; this.started = false;
    const start = () => this.start();
    ['pointerdown', 'keydown', 'touchstart'].forEach(e => window.addEventListener(e, start, { once: false, passive: true }));
  }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(ctx.destination);
    // шум
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; }
    }
    this.noise = buf;
    // гул трибун: два слоя шума с полосовыми фильтрами
    this.crowd = ctx.createGain(); this.crowd.gain.value = 0; this.crowd.connect(this.master);
    const mk = (f, q, g) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = g;
      s.connect(bp); bp.connect(gn); gn.connect(this.crowd); s.start();
      return { bp, gn };
    };
    this.layers = [mk(420, 0.6, 1.0), mk(950, 0.9, 0.55), mk(2200, 1.2, 0.18)];
    // «волны» скандирования
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 0.18;
    const lg = ctx.createGain(); lg.gain.value = 0.18; this.lfo.connect(lg); lg.connect(this.layers[1].gn.gain); this.lfo.start();
    this.crowd.gain.setTargetAtTime(0.5, ctx.currentTime, 1.5);
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  // уровень возбуждения трибун 0..1
  setExcite(e) {
    if (!this.ctx) return;
    this.excite = e;
    const t = this.ctx.currentTime;
    this.crowd.gain.setTargetAtTime(0.42 + e * 0.7, t, 0.4);
    this.layers[0].bp.frequency.setTargetAtTime(420 + e * 260, t, 0.4);
    this.layers[1].bp.frequency.setTargetAtTime(950 + e * 500, t, 0.4);
  }
  _noise(dur, type, f0, f1, q, gain, delay = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 1;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.05, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  _tone(type, f0, f1, dur, gain, delay = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  kick(power = 0.5) {
    this._tone('sine', 150 + power * 40, 45, 0.13 + power * 0.06, 0.5 + power * 0.4);
    this._noise(0.05, 'highpass', 1800, 900, 0.7, 0.25 + power * 0.25);
  }
  whistle(kind = 'short') {
    const ctx = this.ctx; if (!ctx) return;
    const blow = (start, dur) => {
      const t = ctx.currentTime + start;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2950;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 3900;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 34; const lg = ctx.createGain(); lg.gain.value = 170; lfo.connect(lg); lg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.setValueAtTime(0.22, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const g2 = ctx.createGain(); g2.gain.value = 0.18;
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.master);
      [o, o2, lfo].forEach(x => { x.start(t); x.stop(t + dur + 0.02); });
    };
    if (kind === 'short') blow(0, 0.28);
    else if (kind === 'long') blow(0, 0.9);
    else if (kind === 'half') { blow(0, 0.3); blow(0.42, 0.9); }
    else { blow(0, 0.3); blow(0.42, 0.3); blow(0.84, 1.1); }
  }
  post() { [880, 1320, 2470, 3910].forEach((f, i) => this._tone('sine', f, f * 0.98, 0.7 - i * 0.12, 0.12)); this.ooh(); }
  net() { this._noise(0.45, 'lowpass', 1400, 300, 0.8, 0.5); }
  thud() { this._tone('sine', 90, 40, 0.15, 0.6); this._noise(0.12, 'lowpass', 600, 200, 0.6, 0.3); }
  ooh() { this._noise(1.4, 'bandpass', 520, 320, 2.5, 0.55, 0.05); }
  goal() {
    this._noise(4.5, 'bandpass', 700, 900, 0.7, 1.2);
    this._noise(3.5, 'bandpass', 1500, 1100, 1.0, 0.6, 0.1);
    this._noise(2.5, 'lowpass', 400, 200, 0.5, 0.7);
  }
  cheer(level = 0.5) { this._noise(1.6 + level, 'bandpass', 800, 650, 0.8, 0.3 + level * 0.5); }
  click() { this._tone('square', 1200, 900, 0.04, 0.05); }
  select() { this._tone('triangle', 660, 990, 0.12, 0.12); }
}
