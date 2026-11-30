// Ввод: геймпады-телефоны (через PeerJS) + клавиатура. Для каждого слота (1, 2)
// собирается единое состояние: стик, удерживаемые кнопки, события нажатия/отпускания.
import { B, NBTN } from './config.js';

class Controller {
  constructor() {
    this.held = new Array(NBTN).fill(false);
    this.pressT = new Array(NBTN).fill(0);
    this.presses = [];     // индексы кнопок, нажатые с прошлого чтения
    this.releases = [];    // [индекс, секунды удержания]
    this.padX = 0; this.padY = 0;
    this.kbHeld = new Array(NBTN).fill(false);
    this.padHeld = new Array(NBTN).fill(false);
  }
  _sync(i) {
    const h = this.kbHeld[i] || this.padHeld[i];
    if (h && !this.held[i]) { this.held[i] = true; this.pressT[i] = performance.now(); }
    else if (!h && this.held[i]) { this.held[i] = false; }
  }
  press(i) { this.presses.push(i); }
  release(i, sec) { this.releases.push([i, sec]); }
}

const KB = {
  1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
       btn: { KeyJ: B.PASS, KeyK: B.SHOT, KeyL: B.THROUGH, KeyI: B.CROSS, KeyU: B.CROSS, ShiftLeft: B.SPRINT, Space: B.TACKLE } },
  2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
       btn: { Digit1: B.PASS, Numpad1: B.PASS, Digit2: B.SHOT, Numpad2: B.SHOT, Digit3: B.THROUGH, Numpad3: B.THROUGH,
              Digit4: B.CROSS, Numpad4: B.CROSS, Digit0: B.SPRINT, Numpad0: B.SPRINT, ShiftRight: B.SPRINT,
              Digit5: B.TACKLE, Numpad5: B.TACKLE, Period: B.TACKLE, NumpadDecimal: B.TACKLE } },
};

export class Input {
  constructor() {
    this.c = { 1: new Controller(), 2: new Controller() };
    this.keys = new Set();
    this.padConnected = { 1: false, 2: false };
    this.kbUsed = { 1: false, 2: false };
    this.menuEvents = [];   // {slot, type:'nav'|'ok'|'back'|'start', dir}
    this.lastPadNav = { 1: 0, 2: 0 };
    this.padSeen = {};
    window.addEventListener('keydown', e => this._key(e, true));
    window.addEventListener('keyup', e => this._key(e, false));
    window.addEventListener('blur', () => { for (const k of [...this.keys]) this._key({ code: k }, false); });
  }

  _key(e, down) {
    const code = e.code;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      if (down && ['Enter', 'NumpadEnter', 'Escape', 'ArrowUp', 'ArrowDown', 'Tab'].includes(code)) {
        if (code === 'Tab') return;
        this._menuKey(code);
      }
      return;
    }
    if (down && e.repeat) {
      if (/Arrow|Key[WASD]/.test(code)) this._menuKey(code);
      if (/Arrow|Space/.test(code) && e.preventDefault) e.preventDefault();
      return;
    }
    if (down) this.keys.add(code); else this.keys.delete(code);
    if (e.preventDefault && /Arrow|Space|Tab/.test(code)) e.preventDefault();
    for (const s of [1, 2]) {
      const m = KB[s], ctl = this.c[s];
      const bi = m.btn[code];
      if (bi !== undefined) {
        this.kbUsed[s] = true;
        if (down && !ctl.kbHeld[bi]) { ctl.kbHeld[bi] = true; ctl._sync(bi); ctl.press(bi); }
        else if (!down && ctl.kbHeld[bi]) {
          ctl.kbHeld[bi] = false;
          const sec = (performance.now() - ctl.pressT[bi]) / 1000; ctl._sync(bi); ctl.release(bi, sec);
        }
      }
      if ([...m.up, ...m.down, ...m.left, ...m.right].includes(code)) this.kbUsed[s] = true;
    }
    if (down) this._menuKey(code);
  }

  _menuKey(code) {
    const dirs = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
    if (dirs[code]) this.menuEvents.push({ slot: code.startsWith('Arrow') ? 2 : 1, type: 'nav', dir: dirs[code] });
    else if (['Enter', 'NumpadEnter', 'KeyJ', 'Digit1', 'Numpad1'].includes(code)) this.menuEvents.push({ slot: code === 'KeyJ' ? 1 : 2, type: 'ok' });
    else if (code === 'Space') this.menuEvents.push({ slot: 1, type: 'ok', space: true });
    else if (['Escape', 'Backspace', 'KeyK', 'Digit2', 'Numpad2'].includes(code)) this.menuEvents.push({ slot: code === 'KeyK' ? 1 : 2, type: 'back', esc: code === 'Escape' });
    else if (code === 'KeyP') this.menuEvents.push({ slot: 1, type: 'start' });
  }

  // Пакет ввода от телефона: {t:'in', x, y, h, c:[], r:[], m:[]}
  padPacket(slot, d) {
    const ctl = this.c[slot];
    const seen = this.padSeen[slot] || (this.padSeen[slot] = { c: d.c.slice(), r: d.r.slice() });
    ctl.padX = Math.max(-1, Math.min(1, d.x || 0));
    ctl.padY = Math.max(-1, Math.min(1, d.y || 0));
    for (let i = 0; i < NBTN; i++) {
      const pressed = d.c[i] - seen.c[i], released = d.r[i] - seen.r[i];
      if (pressed < 0 || released < 0 || pressed > 20) { seen.c[i] = d.c[i]; seen.r[i] = d.r[i]; continue; }
      for (let k = 0; k < pressed; k++) {
        ctl.press(i);
        this._padMenu(slot, i);
      }
      for (let k = 0; k < released; k++) ctl.release(i, (d.m[i] || 0) / 1000);
      seen.c[i] = d.c[i]; seen.r[i] = d.r[i];
      ctl.padHeld[i] = !!(d.h & (1 << i));
      ctl._sync(i);
    }
    // навигация стиком по меню
    const now = performance.now(), mag = Math.hypot(ctl.padX, ctl.padY);
    if (mag > 0.65 && now - this.lastPadNav[slot] > 260) {
      this.lastPadNav[slot] = now;
      const dir = Math.abs(ctl.padX) > Math.abs(ctl.padY) ? (ctl.padX > 0 ? 'right' : 'left') : (ctl.padY > 0 ? 'up' : 'down');
      this.menuEvents.push({ slot, type: 'nav', dir, pad: true });
    } else if (mag < 0.3) this.lastPadNav[slot] = 0;
  }
  _padMenu(slot, i) {
    if (i === B.PASS) this.menuEvents.push({ slot, type: 'ok', pad: true });
    else if (i === B.SHOT) this.menuEvents.push({ slot, type: 'back', pad: true });
    else if (i === B.START) this.menuEvents.push({ slot, type: 'start', pad: true });
    else if (i === B.CROSS) this.menuEvents.push({ slot, type: 'alt', pad: true });
  }

  padState(slot, on) {
    this.padConnected[slot] = on;
    const ctl = this.c[slot];
    if (!on) {
      ctl.padX = ctl.padY = 0;
      for (let i = 0; i < NBTN; i++) { if (ctl.padHeld[i]) { ctl.padHeld[i] = false; ctl._sync(i); } }
      delete this.padSeen[slot];
    }
  }

  // Направление стика: x вправо, y вверх (от камеры). Длина 0..1
  stick(slot) {
    const ctl = this.c[slot], m = KB[slot], k = this.keys;
    let kx = 0, ky = 0;
    if (m.left.some(c => k.has(c))) kx -= 1;
    if (m.right.some(c => k.has(c))) kx += 1;
    if (m.up.some(c => k.has(c))) ky += 1;
    if (m.down.some(c => k.has(c))) ky -= 1;
    const kl = Math.hypot(kx, ky); if (kl > 0) { kx /= kl; ky /= kl; }
    const pl = Math.hypot(ctl.padX, ctl.padY);
    if (pl > kl * 0.99 && pl > 0.12) {
      const l = Math.min(1, (pl - 0.12) / 0.8);
      return { x: ctl.padX / pl * l, y: ctl.padY / pl * l };
    }
    return { x: kx, y: ky };
  }
  held(slot, i) { return this.c[slot].held[i]; }
  holdTime(slot, i) { const c = this.c[slot]; return c.held[i] ? (performance.now() - c.pressT[i]) / 1000 : 0; }
  // Забрать накопленные события
  take(slot) {
    const c = this.c[slot]; const p = c.presses, r = c.releases;
    c.presses = []; c.releases = [];
    return { presses: p, releases: r };
  }
  flush() { for (const s of [1, 2]) this.take(s); this.menuEvents.length = 0; }
  takeMenu() { const e = this.menuEvents; this.menuEvents = []; return e; }
  active(slot) { return this.padConnected[slot] || this.kbUsed[slot]; }
}
